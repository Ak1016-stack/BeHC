import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';

function collector({legacy=false}={}){
 const tabs=new Map(),properties={SHEET_ID:'private',INVITE_KEY:'test-invitation',ACCEPTING:'true',MAX_ROWS:'10000',...(!legacy?{STORAGE_REVISION:'2',NEXT_Responses:'2',NEXT_Survey:'2',LEDGER_COUNT:'0'}:{})};
 const control={locked:false,busy:false,beforeWrite:null,failFlush:false};
 const unlocked=()=>assert.equal(control.locked,false,'normal Sheets I/O must never hold the global lock');
 class Tab{
  constructor(headers){this.rows=[headers];this.capacity=1000;}
  getLastRow(){return this.rows.length;}
  getMaxRows(){return this.capacity;}
  insertRowsAfter(_,n){this.capacity+=n;}
  getRange(row,col,count,width){return {getValues:()=>this.rows.slice(row-1,row-1+count).map(r=>r.slice(col-1,col-1+width)),setValues:rows=>{
   unlocked();if(control.beforeWrite){const hook=control.beforeWrite;control.beforeWrite=null;hook();}
   rows.forEach((r,i)=>this.rows[row-1+i]=r);
  }};}
  getDataRange(){return {getValues:()=>this.rows};}
 }
 const props={getProperty:k=>properties[k],setProperty:(k,v)=>properties[k]=v,setProperties:updates=>Object.assign(properties,updates)};
 const ctx=vm.createContext({console,PropertiesService:{getScriptProperties:()=>props},SpreadsheetApp:{openById:id=>{if(properties.STORAGE_REVISION==='2')unlocked();assert.equal(id,'private');return {getSheetByName:n=>tabs.get(n)};},flush(){if(properties.STORAGE_REVISION==='2')unlocked();if(control.failFlush){control.failFlush=false;throw new Error('simulated slow write');}}},LockService:{getScriptLock:()=>({tryLock(){if(control.locked||control.busy)return false;control.locked=true;return true;},waitLock(){assert.equal(control.locked,false);control.locked=true;},releaseLock(){control.locked=false;}})},Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(_,v)=>[...createHash('sha256').update(v).digest()]},ContentService:{MimeType:{JSON:'json'},createTextOutput:v=>({v,setMimeType(){return this;}})}});
 vm.runInContext(fs.readFileSync(new URL('../apps-script/Code.gs',import.meta.url),'utf8'),ctx);
 tabs.set('Responses',new Tab(Array.from(ctx.ANSWER_COLUMNS)));tabs.set('Survey',new Tab(Array.from(ctx.SURVEY_COLUMNS)));
 return {post:x=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(x)}}).v),health:()=>JSON.parse(ctx.doGet().v),prepare:()=>ctx.preparePilotV2(),tabs,properties,control};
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

test('all thirteen team event answers save and unlock the final survey',()=>{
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
