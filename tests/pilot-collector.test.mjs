import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';

function collector(){
 const tabs=new Map(),properties={SHEET_ID:'private',INVITE_KEY:'test-invitation',ACCEPTING:'true',MAX_ROWS:'10000'};
 class Tab{
  constructor(headers){this.rows=[headers];}
  getLastRow(){return this.rows.length;}
  getRange(row,col,count,width){return {getValues:()=>this.rows.slice(row-1,row-1+count).map(r=>r.slice(col-1,col-1+width)),setValues:rows=>rows.forEach((r,i)=>this.rows[row-1+i]=r)};}
  getDataRange(){return {getValues:()=>this.rows};}
 }
 const ctx=vm.createContext({console,PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties[k]})},SpreadsheetApp:{openById:id=>{assert.equal(id,'private');return {getSheetByName:n=>tabs.get(n)};},flush(){}},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(_,v)=>[...createHash('sha256').update(v).digest()]},ContentService:{MimeType:{JSON:'json'},createTextOutput:v=>({v,setMimeType(){return this;}})}});
 vm.runInContext(fs.readFileSync(new URL('../apps-script/Code.gs',import.meta.url),'utf8'),ctx);
 tabs.set('Responses',new Tab(Array.from(ctx.ANSWER_COLUMNS)));tabs.set('Survey',new Tab(Array.from(ctx.SURVEY_COLUMNS)));
 return {post:x=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(x)}}).v),health:()=>JSON.parse(ctx.doGet().v),tabs,properties};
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
