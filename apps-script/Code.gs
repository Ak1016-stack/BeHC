// BeHC small-pilot collector. New install: setupPilot(), then preparePilotV2().
// Deploy as Web app: execute as yourself, access Anyone. Keep the Sheet private.
// INVITE_KEY lives only in Script Properties and in the shared study-link fragment.
var ANSWER_COLUMNS = ['record_key','submission_id','received_at','participant_id','data_version','content_sha256','client_build','set_id','condition','block_order','position','assigned_slide_ids','seen_slide_ids','probability','familiarity','time_to_first_touch_ms','time_to_submit_ms','slider_changes','slider_path','slider_reversals','events_json','plan_json','consent_version','consented_at','payload_sha256'];
var SURVEY_COLUMNS = ['record_key','submission_id','received_at','participant_id','data_version','content_sha256','client_build','survey_version','survey_status','age_band','gender','nationality','residence_country','education','field','english_comfort','news_frequency','market_experience','numerical_comfort','consent_version','consented_at','payload_sha256'];
var SURVEY_OPTIONS = {
 age_band:['18–20','21–24','25–34','35–44','45–54','55+'],
 gender:['Woman','Man','Non-binary','Another description'],
 education:['Secondary school or below','Some university or college','Undergraduate degree','Postgraduate degree','Another qualification'],
 field:['Arts or humanities','Business, economics or finance','Computing, engineering or mathematics','Natural or health sciences','Social sciences or law','Another area','Not studying or working'],
 english_comfort:['Not at all','Slightly','Moderately','Very','Extremely'],
 news_frequency:['0 days','1–2 days','3–4 days','5–7 days'],
 market_experience:['Had not heard of them','Had heard of them, never looked','Had looked, never traded','Had traded at least once'],
 numerical_comfort:['Not at all','Slightly','Moderately','Very','Extremely']
};

function setupPilot() {
 var props=PropertiesService.getScriptProperties();
 if(props.getProperty('SHEET_ID')) throw new Error('Already configured. Existing responses were not changed.');
 var sheet=SpreadsheetApp.create('BeHC — private pilot responses');
 var responses=sheet.getSheets()[0];responses.setName('Responses');
 var survey=sheet.insertSheet('Survey');
 [[responses,ANSWER_COLUMNS],[survey,SURVEY_COLUMNS]].forEach(function(pair){
  pair[0].getRange(1,1,1,pair[1].length).setValues([pair[1]]).setFontWeight('bold');pair[0].setFrozenRows(1);
 });
 props.setProperties({SHEET_ID:sheet.getId(),INVITE_KEY:Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,''),ACCEPTING:'true',CLOSES_AT:'2026-12-09T00:00:00Z',MAX_ROWS:'10000'});
 console.log('Private response Sheet: '+sheet.getUrl());
 console.log('Setup complete. Keep INVITE_KEY private; retrieve it from Project Settings → Script Properties.');
}

// Run only after updating the existing deployment to v2 and letting v1 executions
// finish. The readiness marker is written last; failures can safely be retried.
function preparePilotV2(){
 var props=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock();
 lock.waitLock(1000);
 try{
  if(props.getProperty('STORAGE_REVISION')==='2'){console.log('Storage v2 is already ready.');return;}
  var book=SpreadsheetApp.openById(props.getProperty('SHEET_ID')),updates={},total=0;
  [['Responses',ANSWER_COLUMNS],['Survey',SURVEY_COLUMNS]].forEach(function(pair){
   var tab=book.getSheetByName(pair[0]),rows=tab.getDataRange().getValues();
   if(JSON.stringify(rows[0])!==JSON.stringify(pair[1]))throw new Error('Unexpected headers; migration stopped.');
   var seen={};
   rows.slice(1).forEach(function(row,i){
    if(!row[0])return;
    if(seen[row[0]])throw new Error('Duplicate legacy record; migration stopped.');
    seen[row[0]]=true;
    if(!row[1]||!row[row.length-1])throw new Error('Incomplete legacy record; migration stopped.');
    updates[receiptKey_(pair[0],row[0])]=JSON.stringify({r:i+2,s:row[1],f:row[row.length-1],t:row[2] instanceof Date?row[2].toISOString():row[2],h:row[5],done:true});
    total++;
   });
   updates['NEXT_'+pair[0]]=String(rows.length+1);
   var capacity=Number(props.getProperty('MAX_ROWS')||10000);
   if(tab.getMaxRows()<capacity)tab.insertRowsAfter(tab.getMaxRows(),capacity-tab.getMaxRows());
  });
  if(total>1000)throw new Error('Pilot receipt limit exceeded; migration stopped.');
  updates.LEDGER_COUNT=String(total);
  props.setProperties(updates);
  SpreadsheetApp.flush();
  props.setProperty('STORAGE_REVISION','2');
  console.log('Storage v2 ready. Indexed '+total+' existing records; all responses preserved.');
 }finally{lock.releaseLock();}
}

// Health only: GET never returns spreadsheet content or credentials.
function doGet(){return output_({ok:true,service:'BeHC pilot collector',schema:'pilot-v3',max_events:24,storage_ready:PropertiesService.getScriptProperties().getProperty('STORAGE_REVISION')==='2'});}
function doPost(e){
 var storage=false;
 try {
  if(!e||!e.postData||e.postData.contents.length>65000)throw new Error('Invalid request size.');
  var input=JSON.parse(e.postData.contents),props=PropertiesService.getScriptProperties();
  var key=props.getProperty('INVITE_KEY');
  if(!key||input.invite_key!==key)throw new Error('Invalid study link.');
  if(props.getProperty('ACCEPTING')!=='true')throw new Error('This study is closed.');
  delete input.invite_key;
  var record=validate_(input),fingerprint=digest_(JSON.stringify(input));
  storage=true;
  if(props.getProperty('STORAGE_REVISION')!=='2')fail_('The collector is being updated. Please retry shortly.','MAINTENANCE',true);
  if(input.kind==='survey')input.plan.forEach(function(trial){
   var raw=props.getProperty(receiptKey_('Responses',input.participant_id+':'+trial.set_id)),prior=raw&&JSON.parse(raw);
   if(!prior||!prior.done||prior.h!==input.content_sha256)fail_('Save every event answer before the survey.','MISSING_ANSWER',false);
  });
  var propertyKey=receiptKey_(record.tab,record.key),receipt=reserve_(props,propertyKey,record,input,fingerprint);
  if(receipt.done)return output_({ok:true,submission_id:input.submission_id,duplicate:true});
  // Each submission owns a stable row. All Sheets I/O is OUTSIDE the lock.
  // Overlapping retries write identical values to the same row, never append.
  record.values[2]=receipt.t;
  var values=record.values.concat([input.consent_version,input.consented_at,fingerprint]);
  var tab=SpreadsheetApp.openById(props.getProperty('SHEET_ID')).getSheetByName(record.tab);
  tab.getRange(receipt.r,1,1,values.length).setValues([values.map(cell_)]);
  SpreadsheetApp.flush();
  receipt.done=true;props.setProperty(propertyKey,JSON.stringify(receipt));
  return output_({ok:true,submission_id:input.submission_id});
 }catch(error){
  if(storage&&!error.code){console.error('Collector storage operation failed: '+String(error.message).slice(0,180));return output_({ok:false,code:'STORAGE_BUSY',retryable:true,retry_after_ms:2000,error:'Saving is taking longer than usual. Your answer is kept; please retry.'});}
  return output_({ok:false,code:error.code||'INVALID_REQUEST',retryable:!!error.retryable,retry_after_ms:error.retryable?1500:undefined,error:String(error.message||'Unable to save.').slice(0,180)});
 }
}
function receiptKey_(tab,key){return 'row2_'+digest_(tab+':'+key);}
function reserve_(props,propertyKey,record,input,fingerprint){
 var lock=LockService.getScriptLock();
 if(!lock.tryLock(1000))fail_('The collector is busy. Retrying is safe.','BUSY',true);
 try{
  var raw=props.getProperty(propertyKey),prior=raw&&JSON.parse(raw);
  if(prior){
   if(prior.s!==input.submission_id||prior.f!==fingerprint)fail_('An answer already exists for this event.','CONFLICT',false);
   return prior;
  }
  var closes=props.getProperty('CLOSES_AT');
  if(input.kind==='answer'&&closes&&Date.now()>=Date.parse(closes))fail_('This study release has closed.','CLOSED',false);
  var next=Number(props.getProperty('NEXT_'+record.tab)),total=Number(props.getProperty('LEDGER_COUNT')||0);
  if(!Number.isInteger(next)||next<2)fail_('The collector needs maintenance.','MAINTENANCE',true);
  // Receipts stay below Script Properties' storage quota for this small pilot.
  if(next>Number(props.getProperty('MAX_ROWS')||10000)||total>=1000)fail_('Response limit reached.','CAPACITY',false);
  var receipt={r:next,s:input.submission_id,f:fingerprint,t:record.values[2],h:input.content_sha256,done:false};
  // Advance counters first. A failed property write may leave a gap, never a
  // reused row. Do not touch Sheets unless the reservation is persisted.
  props.setProperties((function(){var update={LEDGER_COUNT:String(total+1)};update['NEXT_'+record.tab]=String(next+1);return update;})());
  props.setProperty(propertyKey,JSON.stringify(receipt));
  return receipt;
 }finally{lock.releaseLock();}
}
function fail_(message,code,retryable){var error=new Error(message);error.code=code;error.retryable=retryable;throw error;}

function validate_(x){
 if(!x||typeof x!=='object'||Array.isArray(x))throw new Error('Invalid payload.');
 ['participant_id','submission_id'].forEach(function(k){if(!/^[0-9a-f-]{36}$/i.test(x[k]||''))throw new Error('Invalid '+k);});
 text_(x.data_version,100);text_(x.client_build,100);
 if(x.consent_version!=='pilot-consent-v1'||typeof x.consented_at!=='string'||!Number.isFinite(Date.parse(x.consented_at)))throw new Error('Consent is required.');
 if(!/^[0-9a-f]{64}$/.test(x.content_sha256||''))throw new Error('Invalid content version.');
 if(!Array.isArray(x.plan)||x.plan.length<1||x.plan.length>24)throw new Error('Invalid assignment.');
 var ids=[];x.plan.forEach(function(t,i){
  text_(t.set_id,100);if(ids.indexOf(t.set_id)>=0)throw new Error('Duplicate event.');ids.push(t.set_id);
  if(['full','news_only','market_only'].indexOf(t.condition)<0||['news_first','market_first'].indexOf(t.order)<0)throw new Error('Invalid condition.');
  if(!Array.isArray(t.slide_ids)||t.slide_ids.length<2||t.slide_ids.length>30)throw new Error('Invalid slide list.');
  t.slide_ids.forEach(function(s){text_(s,120);});
 });
 var common=[null,x.submission_id,new Date().toISOString(),x.participant_id,x.data_version,x.content_sha256,x.client_build];
 if(x.kind==='answer'){
  integer_(x.position,1,x.plan.length);
  var t=x.plan[x.position-1];
  if(!t||t.set_id!==x.set_id||t.condition!==x.condition||t.order!==x.order)throw new Error('Assignment mismatch.');
  integer_(x.answer.probability,0,100);integer_(x.answer.familiarity,1,5);
  ['time_to_first_touch_ms','time_to_submit_ms','slider_changes','slider_path','slider_reversals'].forEach(function(k){integer_(x.answer[k],0,86400000);});
  if(!Array.isArray(x.seen_slide_ids)||x.seen_slide_ids.some(function(s){return t.slide_ids.indexOf(s)<0;}))throw new Error('Invalid exposure.');
  if(!Array.isArray(x.events)||x.events.length>500||JSON.stringify(x.events).length>42000)throw new Error('Too many events.');
  x.events.forEach(function(v){if(!v||typeof v.type!=='string'||v.type.length>60)throw new Error('Invalid event.');});
  var key=x.participant_id+':'+x.set_id;common[0]=key;
  return {tab:'Responses',columns:ANSWER_COLUMNS,key:key,values:common.concat([x.set_id,x.condition,x.condition==='full'?x.order:'',x.position,JSON.stringify(t.slide_ids),JSON.stringify(x.seen_slide_ids),x.answer.probability,x.answer.familiarity,x.answer.time_to_first_touch_ms,x.answer.time_to_submit_ms,x.answer.slider_changes,x.answer.slider_path,x.answer.slider_reversals,JSON.stringify(x.events),JSON.stringify(x.plan)])};
 }
 if(x.kind==='survey'){
  if(x.survey_version!=='pilot-survey-v1'||['submitted','declined'].indexOf(x.survey_status)<0)throw new Error('Invalid survey.');
  var answers=x.survey||{},allowed=Object.keys(SURVEY_OPTIONS).concat(['nationality','residence_country']);
  if(Object.keys(answers).some(function(k){return allowed.indexOf(k)<0;}))throw new Error('Unknown survey field.');
  Object.keys(answers).forEach(function(k){text_(answers[k],160,true);if(SURVEY_OPTIONS[k]&&answers[k]&&answers[k]!=='Prefer not to answer'&&SURVEY_OPTIONS[k].indexOf(answers[k])<0)throw new Error('Invalid survey option.');});
  var key=x.participant_id+':survey';common[0]=key;
  return {tab:'Survey',columns:SURVEY_COLUMNS,key:key,values:common.concat([x.survey_version,x.survey_status].concat(['age_band','gender','nationality','residence_country','education','field','english_comfort','news_frequency','market_experience','numerical_comfort'].map(function(k){return answers[k]||'';})))};
 }
 throw new Error('Unknown request type.');
}
function integer_(v,min,max){if(!Number.isInteger(v)||v<min||v>max)throw new Error('Invalid answer value.');}
function text_(v,max,empty){if(typeof v!=='string'||v.length>max||(!empty&&!v))throw new Error('Invalid text field.');}
function cell_(v){return typeof v==='string'&&/^[\s]*[=+@-]/.test(v)?"'"+v:v;}
function digest_(v){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,v,Utilities.Charset.UTF_8).map(function(b){return ('0'+(b&255).toString(16)).slice(-2);}).join('');}
function output_(v){return ContentService.createTextOutput(JSON.stringify(v)).setMimeType(ContentService.MimeType.JSON);}
