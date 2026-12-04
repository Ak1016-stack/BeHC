import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {assign,buildSlides} from '../src/data.js';

function collector({legacy=false}={}){
 const tabs=new Map(),properties={SHEET_ID:'private',INVITE_KEY:'test-invitation',ACCEPTING:'true',MAX_ROWS:'10000',...(!legacy?{STORAGE_REVISION:'2',NEXT_Responses:'2',NEXT_Survey:'2',LEDGER_COUNT:'0'}:{})};
 const control={locked:false,busy:false,beforeWrite:null,failFlush:false};
 const unlocked=()=>assert.equal(control.locked,false,'normal Sheets I/O must never hold the global lock');
 class Tab{
  constructor(headers){this.rows=[headers];this.capacity=1000;this.columns=headers.length;}
  getName(){return this.rows[0][7]==='set_id'?'Responses':'Survey';}
  getMaxColumns(){return this.columns;}
  insertColumnsAfter(_,n){this.columns+=n;}
  getLastRow(){return this.rows.length;}
  getMaxRows(){return this.capacity;}
  insertRowsAfter(_,n){this.capacity+=n;}
  getRange(row,col,count,width){const range={getValues:()=>Array.from({length:count},(_,i)=>Array.from({length:width},(_,j)=>this.rows[row-1+i]?.[col-1+j]??'')),setValues:rows=>{
   unlocked();if(control.beforeWrite){const hook=control.beforeWrite;control.beforeWrite=null;hook();}
   rows.forEach((r,i)=>{this.rows[row-1+i]??=[];r.forEach((v,j)=>this.rows[row-1+i][col-1+j]=v);});return range;
  },setFontWeight:()=>range};return range;}

  getDataRange(){return {getValues:()=>this.rows};}
 }
 const props={getProperty:k=>properties[k],setProperty:(k,v)=>properties[k]=v,setProperties:updates=>Object.assign(properties,updates)};
 const ctx=vm.createContext({console,PropertiesService:{getScriptProperties:()=>props},SpreadsheetApp:{openById:id=>{if(properties.STORAGE_REVISION==='2')unlocked();assert.equal(id,'private');return {getSheetByName:n=>tabs.get(n)};},flush(){if(properties.STORAGE_REVISION==='2')unlocked();if(control.failFlush){control.failFlush=false;throw new Error('simulated slow write');}}},LockService:{getScriptLock:()=>({tryLock(){if(control.locked||control.busy)return false;control.locked=true;return true;},waitLock(){assert.equal(control.locked,false);control.locked=true;},releaseLock(){control.locked=false;}})},Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(_,v)=>[...createHash('sha256').update(v).digest()]},ContentService:{MimeType:{JSON:'json'},createTextOutput:v=>({v,setMimeType(){return this;}})}});
 vm.runInContext(fs.readFileSync(new URL('../apps-script/Code.gs',import.meta.url),'utf8'),ctx);
 tabs.set('Responses',new Tab(Array.from(ctx.ANSWER_COLUMNS)));tabs.set('Survey',new Tab(Array.from(ctx.SURVEY_COLUMNS)));
 return {post:x=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(x)}}).v),health:()=>JSON.parse(ctx.doGet().v),prepare:()=>ctx.preparePilotV2(),prepareMetrics:()=>ctx.prepareViewingMetrics(),backfill:()=>ctx.backfillViewingMetrics(),tabs,properties,control};
}
function answer(){return {kind:'answer',participant_id:randomUUID(),submission_id:randomUUID(),invite_key:'test-invitation',data_version:'current-r1',client_build:'abc123',content_sha256:'a'.repeat(64),consent_version:'pilot-consent-v1',consented_at:new Date().toISOString(),set_id:'OSCAR27',position:1,condition:'full',order:'news_first',plan:[{set_id:'OSCAR27',condition:'full',order:'news_first',slide_ids:['intro','news','market']}],seen_slide_ids:['intro','news','market'],events:[{type:'slide_enter',slide_id:'intro'}],answer:{probability:50,familiarity:3,time_to_first_touch_ms:100,time_to_submit_ms:1000,slider_changes:0,slider_path:0,slider_reversals:0}};}
test('saves once, acknowledges exact retries, refuses conflicting repeats',()=>{
 const c=collector(),x=answer();assert.equal(c.post(x).ok,true);assert.equal(c.post(x).duplicate,true);assert.equal(c.tabs.get('Responses').rows.length,2);
 assert.equal(c.post({...x,submission_id:randomUUID(),answer:{...x.answer,probability:75}}).ok,false);assert.equal(c.tabs.get('Responses').rows.length,2);
 assert.equal(c.tabs.get('Responses').rows[1].length,c.tabs.get('Responses').rows[0].length);
});
test('rejects invalid invitation and malformed answers without writing',()=>{
 const c=collector();assert.equal(c.post({...answer(),invite_key:'wrong'}).ok,false);
 const x=answer();x.answer.probability=101;assert.equal(c.post(x).ok,false);
 const y=answer();y.seen_slide_ids=['not-assigned'];assert.equal(c.post(y).ok,false);
 assert.equal(c.tabs.get('Responses').rows.length,1);assert.equal(JSON.stringify(c.health()).includes('private'),false);
});
test('survey requires saved trials and escapes formula-like free text',()=>{
 const c=collector(),a=answer(),s={...a,kind:'survey',submission_id:randomUUID(),survey_version:'pilot-survey-v1',survey_status:'submitted',survey:{nationality:'=IMPORTXML("https://example.test")'}};
 assert.equal(c.post(s).ok,false);assert.equal(c.post(a).ok,true);assert.equal(c.post(s).ok,true);assert.equal(c.post(s).duplicate,true);
 const t=c.tabs.get('Survey');assert.equal(t.rows[1][t.rows[0].indexOf('nationality')].startsWith("'="),true);assert.equal(t.rows[1].length,t.rows[0].length);
});
test('closed study rejects writes',()=>{const c=collector();c.properties.ACCEPTING='false';assert.equal(c.post(answer()).ok,false);});
test('deadline stops new forecasts but still acknowledges an already saved retry',()=>{
 const c=collector(),a=answer();assert.equal(c.post(a).ok,true);c.properties.CLOSES_AT='2000-01-01T00:00:00Z';
 assert.equal(c.post(a).duplicate,true);assert.equal(c.post(answer()).ok,false);
});

test('slow independent writes overlap without blocking or overwriting rows',()=>{
 const c=collector(),a=answer(),b=answer();let second;
 c.control.beforeWrite=()=>{second=c.post(b);};
 assert.equal(c.post(a).ok,true);assert.equal(second.ok,true);
 assert.equal(c.tabs.get('Responses').rows.length,3);
 assert.deepEqual(c.tabs.get('Responses').rows.slice(1).map(r=>r[0]),[a.participant_id+':OSCAR27',b.participant_id+':OSCAR27']);
});
test('overlapping identical retries share a fixed row and timestamp',()=>{
 const c=collector(),a=answer();let retry;
 c.control.beforeWrite=()=>{retry=c.post(a);};
 assert.equal(c.post(a).ok,true);assert.equal(retry.ok,true);
 assert.equal(c.tabs.get('Responses').rows.length,2);assert.equal(c.post(a).duplicate,true);
});
test('a write with lost acknowledgement is retried in the same row',()=>{
 const c=collector(),a=answer();c.control.failFlush=true;
 const failed=c.post(a);assert.equal(failed.retryable,true);
 const saved=JSON.stringify(c.tabs.get('Responses').rows);
 assert.equal(c.post(a).ok,true);assert.equal(JSON.stringify(c.tabs.get('Responses').rows),saved);
});
test('short lock contention is retryable and never writes',()=>{
 const c=collector(),a=answer();c.control.busy=true;
 assert.equal(c.post(a).code,'BUSY');assert.equal(c.post(a).retryable,true);assert.equal(c.tabs.get('Responses').rows.length,1);
 c.control.busy=false;assert.equal(c.post(a).ok,true);
});
test('migration preserves legacy rows and recognizes their exact retries',()=>{
 const original=collector(),a=answer();original.post(a);
 const c=collector({legacy:true});c.tabs.get('Responses').rows=structuredClone(original.tabs.get('Responses').rows);
 assert.equal(c.post(answer()).code,'MAINTENANCE');c.prepare();
 assert.equal(c.health().storage_ready,true);assert.equal(c.post(a).duplicate,true);
 assert.equal(c.post(answer()).ok,true);assert.equal(c.tabs.get('Responses').rows.length,3);
 c.prepare();assert.equal(c.tabs.get('Responses').rows.length,3);
});

test('legacy three-condition team sessions still save all thirteen answers and the survey',()=>{
 const c=collector(),base=answer();
 const plan=Array.from({length:13},(_,i)=>({set_id:'TEAM'+i,condition:['full','news_only','market_only'][i%3],order:'news_first',slide_ids:['intro'+i,'slide'+i]}));
 for(let i=0;i<plan.length;i++){
  const trial=plan[i],payload={...base,submission_id:randomUUID(),plan,set_id:trial.set_id,position:i+1,condition:trial.condition,order:trial.order,seen_slide_ids:trial.slide_ids};
  assert.equal(c.post(payload).ok,true);
 }
 const survey={...base,kind:'survey',submission_id:randomUUID(),plan,survey_version:'pilot-survey-v1',survey_status:'submitted',survey:{gender:'Prefer not to answer'}};
 assert.equal(c.post(survey).ok,true);assert.equal(c.tabs.get('Responses').rows.length,14);assert.equal(c.tabs.get('Survey').rows.length,2);
 assert.equal(c.post({...base,plan:Array.from({length:25},(_,i)=>({...plan[0],set_id:'TOO'+i}))}).ok,false);
});

test('six-event two-condition assignments save their exposures and unlock the survey',()=>{
 const c=collector(),base=answer();
 const sets=Array.from({length:6},(_,i)=>({set_id:'SELECTED'+i,slides:[{slide_id:'NEWS'+i,slide_order:1,is_market:false},{slide_id:'MARKET'+i,slide_order:2,is_market:true}]}));
 const plan=assign(sets,42).map(t=>({...t,slide_ids:buildSlides(sets.find(s=>s.set_id===t.set_id),t.condition,t.order).map(s=>s.slide_id)}));
 for(let i=0;i<plan.length;i++){
  const trial=plan[i],payload={...base,submission_id:randomUUID(),plan,set_id:trial.set_id,position:i+1,condition:trial.condition,order:trial.order,seen_slide_ids:trial.slide_ids};
  assert.equal(c.post(payload).ok,true);
  const row=c.tabs.get('Responses').rows[i+1];
  assert.equal(row[8],trial.condition);assert.deepEqual(JSON.parse(row[11]),trial.slide_ids);
  assert.equal(trial.slide_ids.some(id=>id.startsWith('MARKET')),trial.condition==='full');
 }
 assert.equal(plan.filter(t=>t.condition==='news_only').length,3);
 const survey={...base,kind:'survey',submission_id:randomUUID(),plan,survey_version:'pilot-survey-v1',survey_status:'declined',survey:{}};
 assert.equal(c.post(survey).ok,true);assert.equal(c.tabs.get('Responses').rows.length,7);assert.equal(c.tabs.get('Survey').rows.length,2);
});

test('production gate rejects pilot versions and wrong assignments before reserving rows',()=>{
 const c=collector(),base=answer();
 c.properties.COLLECTION_CONTENT_SHA256=base.content_sha256;c.properties.COLLECTION_DATA_VERSION=base.data_version;
 const ids=Array.from({length:6},(_,i)=>'FINAL'+i);c.properties.COLLECTION_EVENT_IDS=JSON.stringify(ids);
 const plan=ids.map((id,i)=>({set_id:id,condition:i%2?'news_only':'full',order:'news_first',slide_ids:[id+'-intro',id+'-news',...(i%2?[]:[id+'-market'])]}));
 const request=(i)=>({...base,submission_id:randomUUID(),set_id:ids[i],position:i+1,condition:plan[i].condition,order:plan[i].order,plan,seen_slide_ids:plan[i].slide_ids});
 assert.equal(c.post({...request(0),content_sha256:'b'.repeat(64)}).code,'RETIRED_RELEASE');
 assert.equal(c.post({...request(0),data_version:'behc-team-test-old'}).code,'RETIRED_RELEASE');
 assert.equal(c.post(base).code,'INVALID_ASSIGNMENT');
 const invalid=structuredClone(request(0));invalid.plan[0].condition='market_only';invalid.condition='market_only';assert.equal(c.post(invalid).code,'INVALID_ASSIGNMENT');
 assert.equal(c.properties.LEDGER_COUNT,'0');assert.equal(c.tabs.get('Responses').rows.length,1);
 for(let i=0;i<6;i++)assert.equal(c.post(request(i)).ok,true);
 const survey={...base,plan,kind:'survey',submission_id:randomUUID(),survey_version:'pilot-survey-v1',survey_status:'declined',survey:{}};
 assert.equal(c.post(survey).ok,true);assert.equal(c.properties.LEDGER_COUNT,'7');
});

test('new timing summaries are persisted with numeric totals and rejected if inconsistent',()=>{
 const c=collector(),a=answer();
 const per=[{slide_id:'intro',slide_kind:'intro',time_ms:100,foreground_ms:100,legacy_ms:0,visits:1},{slide_id:'news',slide_kind:'post',time_ms:200,foreground_ms:200,legacy_ms:0,visits:1},{slide_id:'market',slide_kind:'market',time_ms:300,foreground_ms:300,legacy_ms:0,visits:1}];
 const summary={version:'viewing-v1',method:'foreground-v1',status:'complete',total_ms:600,news_ms:200,market_ms:300,intro_ms:100,visits:3,slides:per};
 a.events=[{type:'viewing_summary',summary}];assert.equal(c.post(a).ok,true);
 const row=c.tabs.get('Responses').rows[1];assert.equal(row[27],600);assert.equal(row[28],200);assert.equal(row[29],300);assert.equal(row[33],'complete');assert.equal(JSON.parse(row[31]).length,3);
 const survey={...a,kind:'survey',submission_id:randomUUID(),survey_version:'pilot-survey-v1',survey_status:'declined',survey:{}};assert.equal(c.post(survey).ok,true);const surveyRow=c.tabs.get('Survey').rows[1];assert.equal(surveyRow[24],600);assert.equal(surveyRow[28],1);
 const bad=answer();bad.events=[{type:'viewing_summary',summary:{...summary,total_ms:999}}];assert.equal(c.post(bad).ok,false);
});
test('preparation and backfill preserve original answer columns and saved exact retries',()=>{
 const c=collector(),a=answer();a.events=[{type:'slide_leave',slide_id:'news',slide_kind:'post',dwell_ms:4500}];c.post(a);
 const tab=c.tabs.get('Responses');tab.rows=tab.rows.map(r=>r.slice(0,25));tab.columns=26;
 const original=structuredClone(tab.rows);c.tabs.get('Survey').rows[0]=c.tabs.get('Survey').rows[0].slice(0,22);c.prepareMetrics();c.backfill();
 assert.deepEqual(tab.rows.map(r=>r.slice(0,25)),original);assert.equal(tab.rows[1][26],'legacy-elapsed-v1');assert.equal(tab.rows[1][27],4500);assert.equal(c.post(a).duplicate,true);
 const snapshot=JSON.stringify(tab.rows);c.backfill();assert.equal(JSON.stringify(tab.rows),snapshot);
});
