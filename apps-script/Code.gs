// BeHC small-pilot collector. New install: setupPilot(), then preparePilotV2().
// Deploy as Web app: execute as yourself, access Anyone. Keep the Sheet private.
// INVITE_KEY lives only in Script Properties and in the shared study-link fragment.
var ANSWER_COLUMNS = ['record_key','submission_id','received_at','participant_id','data_version','content_sha256','client_build','set_id','condition','block_order','position','assigned_slide_ids','seen_slide_ids','probability','familiarity','time_to_first_touch_ms','time_to_submit_ms','slider_changes','slider_path','slider_reversals','events_json','plan_json','consent_version','consented_at','payload_sha256'];
var TIMING_COLUMNS = ['viewing_timing_version','viewing_timing_method','total_slide_view_ms','news_slide_view_ms','market_slide_view_ms','intro_slide_view_ms','per_slide_view_json','slide_view_visits','viewing_timing_status'];
ANSWER_COLUMNS=ANSWER_COLUMNS.concat(TIMING_COLUMNS);
var SURVEY_COLUMNS = ['record_key','submission_id','received_at','participant_id','data_version','content_sha256','client_build','survey_version','survey_status','age_band','gender','nationality','residence_country','education','field','english_comfort','news_frequency','market_experience','numerical_comfort','consent_version','consented_at','payload_sha256'];
var SURVEY_TIMING_COLUMNS = ['viewing_timing_version','viewing_timing_method','total_slide_view_ms','news_slide_view_ms','market_slide_view_ms','intro_slide_view_ms','timed_event_count','viewing_timing_status'];
SURVEY_COLUMNS=SURVEY_COLUMNS.concat(SURVEY_TIMING_COLUMNS);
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
  if(pair[0].getMaxColumns()<pair[1].length)pair[0].insertColumnsAfter(pair[0].getMaxColumns(),pair[1].length-pair[0].getMaxColumns());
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
   if(JSON.stringify(rows[0].slice(0,pair[1].length))!==JSON.stringify(pair[1]))throw new Error('Unexpected headers; migration stopped.');
   var seen={};
   rows.slice(1).forEach(function(row,i){
    if(!row[0])return;
    if(seen[row[0]])throw new Error('Duplicate legacy record; migration stopped.');
    seen[row[0]]=true;
    if(!row[1]||!row[pair[1].indexOf('payload_sha256')])throw new Error('Incomplete legacy record; migration stopped.');
    updates[receiptKey_(pair[0],row[0])]=JSON.stringify({r:i+2,s:row[1],f:row[pair[1].indexOf('payload_sha256')],t:row[2] instanceof Date?row[2].toISOString():row[2],h:row[5],done:true});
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
function doGet(){var props=PropertiesService.getScriptProperties();return output_({ok:true,service:'BeHC response collector',schema:'collector-v5',max_events:24,timing:'viewing-v1',storage_ready:props.getProperty('STORAGE_REVISION')==='2',accepting:props.getProperty('ACCEPTING')==='true',collection_mode:props.getProperty('COLLECTION_MODE')||'pilot',content_sha256:props.getProperty('COLLECTION_CONTENT_SHA256')||null});}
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
  validateCollectionRelease_(props,input);
  storage=true;
  if(props.getProperty('STORAGE_REVISION')!=='2')fail_('The collector is being updated. Please retry shortly.','MAINTENANCE',true);
  var answerRows=[];
  if(input.kind==='survey')input.plan.forEach(function(trial){
   var raw=props.getProperty(receiptKey_('Responses',input.participant_id+':'+trial.set_id)),prior=raw&&JSON.parse(raw);
   if(!prior||!prior.done||prior.h!==input.content_sha256)fail_('Save every event answer before the survey.','MISSING_ANSWER',false);
   answerRows.push(prior.r);
  });
  var propertyKey=receiptKey_(record.tab,record.key),receipt=reserve_(props,propertyKey,record,input,fingerprint);
  if(receipt.done)return output_({ok:true,submission_id:input.submission_id,duplicate:true});
  // Each submission owns a stable row. All Sheets I/O is OUTSIDE the lock.
  // Overlapping retries write identical values to the same row, never append.
  record.values[2]=receipt.t;
  var values=record.values.concat([input.consent_version,input.consented_at,fingerprint]);
  if(input.kind==='answer')values=values.concat(timingValues_(viewingFromEvents(input.events,input.plan[input.position-1].slide_ids)));
  var book=SpreadsheetApp.openById(props.getProperty('SHEET_ID'));
  if(input.kind==='survey'){
   var first=Math.min.apply(null,answerRows),last=Math.max.apply(null,answerRows);
   var timedRows=book.getSheetByName('Responses').getRange(first,27,last-first+1,5).getValues();
   var quality=book.getSheetByName('Responses').getRange(first,34,last-first+1,1).getValues();
   values=values.concat(aggregateViewingRows_(answerRows.map(function(r){return timedRows[r-first].concat([quality[r-first][0]]);})));
  }
  var tab=book.getSheetByName(record.tab);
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
function validateCollectionRelease_(props,input){
 var hash=props.getProperty('COLLECTION_CONTENT_SHA256');
 if(!hash)return; // Existing pilot installation until owner switches the cohort.
 if(input.content_sha256!==hash||input.data_version!==props.getProperty('COLLECTION_DATA_VERSION'))fail_('This pilot release has been retired. Please use the final participant invitation.','RETIRED_RELEASE',false);
 var ids=JSON.parse(props.getProperty('COLLECTION_EVENT_IDS')||'[]'),counts={full:0,news_only:0};
 if(ids.length!==6||input.plan.length!==6||input.plan.some(function(t){if(ids.indexOf(t.set_id)<0||!Object.prototype.hasOwnProperty.call(counts,t.condition))return true;counts[t.condition]++;return false;})||counts.full!==3||counts.news_only!==3)fail_('This assignment does not match the final six-event study.','INVALID_ASSIGNMENT',false);
}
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
  viewingFromEvents(x.events,t.slide_ids);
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

// Owner-only maintenance entry point; not reachable through doGet/doPost.
function pauseFinalCollection(){
 var props=PropertiesService.getScriptProperties();
 if(props.getProperty('FINAL_COLLECTION_READY'))throw new Error('Final collection is already prepared. Existing responses were preserved.');
 props.setProperties({ACCEPTING:'false',FINAL_PAUSED_AT:new Date().toISOString()});
 console.log('Collection paused. Response rows and reservations are unchanged.');
}

var FINAL_COLLECTION_SPEC={content_sha256:'0e51f809734a40d871563f8f24b155140bebfa5ddd0b72288a6ecc10f4674f38',data_version:'behc-approved-0cac6b71f096',event_ids:['CNAI27','SPACEX30','OAIPRICE','OSCAR27','FEDDEC26','DEM28GN']};
function finalRows_(book){
 return [['Responses',ANSWER_COLUMNS],['Survey',SURVEY_COLUMNS]].map(function(pair){
  var tab=book.getSheetByName(pair[0]);if(!tab)throw new Error('Missing '+pair[0]+' tab.');
  var rows=tab.getRange(1,1,Math.max(1,tab.getLastRow()),pair[1].length).getValues();
  if(JSON.stringify(rows[0])!==JSON.stringify(pair[1]))throw new Error('Unexpected '+pair[0]+' headers. Nothing cleared.');
  return {name:pair[0],tab:tab,columns:pair[1],rows:rows};
 });
}
function finalLedgerDigest_(values){
 return digest_(JSON.stringify(Object.keys(values).filter(function(k){return k.indexOf('row2_')===0||['NEXT_Responses','NEXT_Survey','LEDGER_COUNT','STORAGE_REVISION'].indexOf(k)>=0;}).sort().map(function(k){return [k,values[k]];})));
}
function requireFinalPause_(props){
 if(props.getProperty('ACCEPTING')!=='false')throw new Error('Pause collection before maintenance. Nothing cleared.');
 var paused=Date.parse(props.getProperty('FINAL_PAUSED_AT')||'');
 if(!Number.isFinite(paused)||Date.now()-paused<7*60*1000)throw new Error('Wait seven minutes after pausing for earlier executions to finish. Nothing cleared.');
}
function configureFinalVerification(){
 var props=PropertiesService.getScriptProperties();
 if(props.getProperty('FINAL_COLLECTION_READY'))throw new Error('Final collection is already prepared.');
 if(props.getProperty('ACCEPTING')!=='false')throw new Error('Pause collection before verification.');
 props.setProperties({COLLECTION_CONTENT_SHA256:FINAL_COLLECTION_SPEC.content_sha256,COLLECTION_DATA_VERSION:FINAL_COLLECTION_SPEC.data_version,COLLECTION_EVENT_IDS:JSON.stringify(FINAL_COLLECTION_SPEC.event_ids),COLLECTION_MODE:'verification',ACCEPTING:'true'});
 console.log('Final-release verification enabled. Test rows will be archived before collection opens.');
}
function backupPilotForFinalCollection(){
 var props=PropertiesService.getScriptProperties();
 if(props.getProperty('FINAL_COLLECTION_READY'))throw new Error('Final collection is already prepared. Existing responses preserved.');
 requireFinalPause_(props);
 var book=SpreadsheetApp.openById(props.getProperty('SHEET_ID')),items=finalRows_(book),values=props.getProperties();
 var archive=SpreadsheetApp.create('BeHC — private pilot archive — '+new Date().toISOString());
 var info=archive.getSheets()[0];info.setName('ArchiveInfo');
 info.getRange(1,1,5,2).setValues([['Archived at',new Date().toISOString()],['Source spreadsheet',book.getId()],['Purpose','Pilot and prelaunch records; excluded from participant collection'],['Response rows',items[0].rows.length-1],['Survey rows',items[1].rows.length-1]]);
 items.forEach(function(item){var copy=item.tab.copyTo(archive);copy.setName(item.name);if(JSON.stringify(copy.getRange(1,1,item.rows.length,item.columns.length).getValues())!==JSON.stringify(item.rows))throw new Error('Archive verification failed. Original rows unchanged.');});
 var state=archive.insertSheet('CollectorState'),entries=Object.keys(values).sort().map(function(k){return [k,cell_(values[k])];});
 state.getRange(1,1,1,2).setValues([['Property','Value (private)']]);if(entries.length)state.getRange(2,1,entries.length,2).setValues(entries);
 SpreadsheetApp.flush();
 props.setProperties({FINAL_BACKUP_ID:archive.getId(),FINAL_BACKUP_DATA_SHA256:digest_(JSON.stringify(items.map(function(item){return [item.name,item.rows];}))),FINAL_BACKUP_LEDGER_SHA256:finalLedgerDigest_(values)});
 console.log(JSON.stringify({backup_url:archive.getUrl(),responses:items[0].rows.length-1,surveys:items[1].rows.length-1,verified:true}));
}
function resetForFinalCollection(){
 var props=PropertiesService.getScriptProperties();
 if(props.getProperty('FINAL_COLLECTION_READY')===FINAL_COLLECTION_SPEC.content_sha256){finalCollectionStatus();return;}
 requireFinalPause_(props);
 var backupId=props.getProperty('FINAL_BACKUP_ID');if(!backupId)throw new Error('A verified private backup is required. Nothing cleared.');
 var book=SpreadsheetApp.openById(props.getProperty('SHEET_ID')),items=finalRows_(book);
 var archived=finalRows_(SpreadsheetApp.openById(backupId));
 if(digest_(JSON.stringify(archived.map(function(item){return [item.name,item.rows];})))!==props.getProperty('FINAL_BACKUP_DATA_SHA256'))throw new Error('Backup changed; reset stopped.');
 if(!props.getProperty('FINAL_RESET_IN_PROGRESS')){
  if(digest_(JSON.stringify(items.map(function(item){return [item.name,item.rows];})))!==props.getProperty('FINAL_BACKUP_DATA_SHA256')||finalLedgerDigest_(props.getProperties())!==props.getProperty('FINAL_BACKUP_LEDGER_SHA256'))throw new Error('Pilot records changed after backup. Make a new backup before clearing.');
  props.setProperty('FINAL_RESET_IN_PROGRESS',FINAL_COLLECTION_SPEC.content_sha256);
 }
 items.forEach(function(item){var filter=item.tab.getFilter();if(filter)filter.remove();if(item.tab.getLastRow()>1)item.tab.getRange(2,1,item.tab.getLastRow()-1,item.columns.length).clearContent();});
 SpreadsheetApp.flush();
 if(finalRows_(book).some(function(item){return item.rows.length!==1;}))throw new Error('Rows remain. Collection stays paused.');
 var clean=props.getProperties();Object.keys(clean).forEach(function(k){if(k.indexOf('row2_')===0)delete clean[k];});
 Object.assign(clean,{NEXT_Responses:'2',NEXT_Survey:'2',LEDGER_COUNT:'0',STORAGE_REVISION:'2',COLLECTION_CONTENT_SHA256:FINAL_COLLECTION_SPEC.content_sha256,COLLECTION_DATA_VERSION:FINAL_COLLECTION_SPEC.data_version,COLLECTION_EVENT_IDS:JSON.stringify(FINAL_COLLECTION_SPEC.event_ids),COLLECTION_MODE:'production',FINAL_COLLECTION_READY:FINAL_COLLECTION_SPEC.content_sha256,FINAL_CLEANED_AT:new Date().toISOString(),ACCEPTING:'false'});
 delete clean.FINAL_RESET_IN_PROGRESS;props.setProperties(clean,true);
 props.setProperty('ACCEPTING','true');finalCollectionStatus();
}
function finalCollectionStatus(){
 var props=PropertiesService.getScriptProperties(),items=finalRows_(SpreadsheetApp.openById(props.getProperty('SHEET_ID'))),values=props.getProperties();
 console.log(JSON.stringify({mode:props.getProperty('COLLECTION_MODE')||'pilot',accepting:props.getProperty('ACCEPTING')==='true',content_sha256:props.getProperty('COLLECTION_CONTENT_SHA256')||null,responses:items[0].rows.length-1,surveys:items[1].rows.length-1,reservations:Object.keys(values).filter(function(k){return k.indexOf('row2_')===0;}).length,next_response:Number(values.NEXT_Responses),next_survey:Number(values.NEXT_Survey),backup_id:values.FINAL_BACKUP_ID||null}));
}

// Run once as the owner BEFORE publishing v4. Existing v3 writers still write
// their original first 25 columns; no response values or receipt keys are moved.
function prepareViewingMetrics(){
 var props=PropertiesService.getScriptProperties(),book=SpreadsheetApp.openById(props.getProperty('SHEET_ID'));
 [[book.getSheetByName('Responses'),ANSWER_COLUMNS,25,TIMING_COLUMNS],[book.getSheetByName('Survey'),SURVEY_COLUMNS,22,SURVEY_TIMING_COLUMNS]].forEach(function(item){
  var tab=item[0],headers=item[1],base=item[2],added=item[3];
  if(JSON.stringify(tab.getRange(1,1,1,base).getValues()[0])!==JSON.stringify(headers.slice(0,base)))throw new Error('Unexpected '+tab.getName()+' headers. Existing data preserved.');
  if(tab.getMaxColumns()<headers.length)tab.insertColumnsAfter(tab.getMaxColumns(),headers.length-tab.getMaxColumns());
  var existing=tab.getRange(1,base+1,1,added.length).getValues()[0];
  if(existing.some(function(v,i){return v&&v!==added[i];}))throw new Error('Target columns contain other data. Existing data preserved.');
  if(existing.every(function(v){return !v;})&&tab.getLastRow()>1){
   var occupied=tab.getRange(2,base+1,tab.getLastRow()-1,added.length).getValues().some(function(row){return row.some(function(v){return v!==''&&v!==null;});});
   if(occupied)throw new Error('Target columns already contain data. Existing data preserved.');
  }
  tab.getRange(1,base+1,1,added.length).setValues([added]).setFontWeight('bold');
 });
 SpreadsheetApp.flush();console.log('Viewing-time columns are ready. Original answer and survey columns preserved.');
}
function timingValues_(summary){
 return [summary.version,summary.method,summary.total_ms===null?'':summary.total_ms,summary.news_ms===null?'':summary.news_ms,summary.market_ms===null?'':summary.market_ms,summary.intro_ms===null?'':summary.intro_ms,JSON.stringify(summary.slides),summary.visits,summary.status];
}
function aggregateViewingRows_(rows){
 var totals=[0,0,0,0],methods=[],count=0,partial=false;
 rows.forEach(function(row){
  if(!row||!row[0]||row[0]==='unavailable'||row.slice(1,5).some(function(v){return !Number.isInteger(v)||v<0;}))return;
  count++;if(row[5]==='partial')partial=true;if(methods.indexOf(row[0])<0)methods.push(row[0]);for(var j=0;j<4;j++)totals[j]+=row[j+1];
 });
 var method=methods.length===1?methods[0]:methods.length?'mixed':'unavailable';
 var status=!count?'unavailable':count!==rows.length||partial?'partial':method==='legacy-elapsed-v1'?'legacy':'complete';
 return ['viewing-v1',method].concat(count?totals:['','','','']).concat([count,status]);
}
// Backfill only empty metric cells. This never overwrites an answer, fingerprint,
// existing metric summary or a row that was blank while a concurrent save ran.
function backfillViewingMetrics(){
 var props=PropertiesService.getScriptProperties(),tab=SpreadsheetApp.openById(props.getProperty('SHEET_ID')).getSheetByName('Responses');
 var last=tab.getLastRow(),filled=0,unavailable=0,groups={};
 if(last<2){console.log('No saved answers to summarize.');return;}
 var rows=tab.getRange(2,1,last-1,ANSWER_COLUMNS.length).getValues();
 rows.forEach(function(row,i){
  if(!row[0])return;
  if(row[25]){addToGroup(row);return;}
  var summary;
  try{summary=viewingFromEvents(JSON.parse(row[20]||'[]'),JSON.parse(row[11]||'[]'));}
  catch(error){summary=summarizeViewing([],[]);}
  tab.getRange(i+2,26,1,TIMING_COLUMNS.length).setValues([timingValues_(summary)]);
  filled++;if(summary.status==='unavailable')unavailable++;
  addToGroup(row.slice(0,25).concat(timingValues_(summary)));
 });
 function addToGroup(row){var key=row[3]+'|'+row[5];if(!groups[key])groups[key]=[];groups[key].push(row.slice(26,31).concat([row[33]]));}
 var survey=SpreadsheetApp.openById(props.getProperty('SHEET_ID')).getSheetByName('Survey'),surveyCount=0;
 if(survey.getLastRow()>1)survey.getRange(2,1,survey.getLastRow()-1,SURVEY_COLUMNS.length).getValues().forEach(function(row,i){
  if(row[0]&&!row[22]){survey.getRange(i+2,23,1,SURVEY_TIMING_COLUMNS.length).setValues([aggregateViewingRows_(groups[row[3]+'|'+row[5]]||[])]);surveyCount++;}
 });
 SpreadsheetApp.flush();console.log('Summarized '+surveyCount+' survey totals.');
 console.log('Summarized '+filled+' saved answers; '+unavailable+' had no usable timing data. Existing responses unchanged.');
}

// BEGIN SHARED VIEWING SUMMARY
// Shared with the collector (generated block in apps-script/Code.gs).
function summarizeViewing(events,slides){
 const rows=slides.map(s=>({slide_id:s.slide_id,slide_kind:s.kind||'unknown',time_ms:null,foreground_ms:0,legacy_ms:0,visits:0}));
 const byId=new Map(rows.map(r=>[r.slide_id,r])),segments=new Map(),visits=new Map();
 let foreground=false,legacy=false,partial=events.some(e=>e.type==='viewing_history_truncated');
 for(const e of events){
  if(e.type!=='slide_time'||e.timing_version!=='foreground-v1'||!byId.has(e.slide_id)||!Number.isInteger(e.dwell_ms)||e.dwell_ms<0)continue;
  const old=segments.get(e.segment_id);
  if(!old||e.dwell_ms>old.dwell_ms||(e.dwell_ms===old.dwell_ms&&e.closed))segments.set(e.segment_id,e);
 }
 for(const e of segments.values()){
  const row=byId.get(e.slide_id);row.foreground_ms+=e.dwell_ms;row.time_ms=(row.time_ms||0)+e.dwell_ms;row.slide_kind=e.slide_kind||row.slide_kind;
  if(!visits.has(e.slide_id))visits.set(e.slide_id,new Set());visits.get(e.slide_id).add(e.visit_id||e.segment_id);
  foreground=true;if(!e.closed)partial=true;
 }
 for(const e of events){
  if(e.type!=='slide_leave'||e.timing_version==='foreground-v1'||!byId.has(e.slide_id)||!Number.isInteger(e.dwell_ms)||e.dwell_ms<0)continue;
  const row=byId.get(e.slide_id);row.legacy_ms+=e.dwell_ms;row.time_ms=(row.time_ms||0)+e.dwell_ms;row.slide_kind=e.slide_kind||row.slide_kind;row.visits++;legacy=true;
 }
 for(const row of rows)row.visits+=(visits.has(row.slide_id)?visits.get(row.slide_id).size:0);
 const measured=foreground||legacy;
 return {version:'viewing-v1',method:foreground?(legacy?'mixed':'foreground-v1'):(legacy?'legacy-elapsed-v1':'unavailable'),status:!measured?'unavailable':!foreground?'legacy':partial||rows.some(r=>r.time_ms===null)||!events.some(e=>e.type==='carousel_finished')?'partial':'complete',total_ms:measured?rows.reduce((n,r)=>n+(r.time_ms||0),0):null,news_ms:measured?rows.filter(r=>r.slide_kind==='post').reduce((n,r)=>n+(r.time_ms||0),0):null,market_ms:measured?rows.filter(r=>r.slide_kind==='market').reduce((n,r)=>n+(r.time_ms||0),0):null,intro_ms:measured?rows.filter(r=>r.slide_kind==='intro').reduce((n,r)=>n+(r.time_ms||0),0):null,visits:rows.reduce((n,r)=>n+r.visits,0),slides:rows};
}
function validateViewingSummary(summary,ids){
 const bad=()=>{throw Error('Invalid viewing-time summary.');};
 if(!summary||summary.version!=='viewing-v1'||!['foreground-v1','legacy-elapsed-v1','mixed','unavailable'].includes(summary.method)||!['complete','partial','legacy','unavailable'].includes(summary.status)||!Array.isArray(summary.slides)||summary.slides.length!==ids.length)bad();
 let total=0,news=0,market=0,intro=0,visits=0,measured=false;
 summary.slides.forEach((r,i)=>{
  if(r.slide_id!==ids[i]||!['intro','post','market','unknown'].includes(r.slide_kind))bad();
  for(const key of ['foreground_ms','legacy_ms','visits'])if(!Number.isInteger(r[key])||r[key]<0||r[key]>86400000)bad();
  if(r.time_ms!==null){if(!Number.isInteger(r.time_ms)||r.time_ms<0||r.time_ms>86400000||r.time_ms!==r.foreground_ms+r.legacy_ms)bad();measured=true;}
  else if(r.foreground_ms||r.legacy_ms||r.visits)bad();
  total+=r.time_ms||0;visits+=r.visits;
  if(r.slide_kind==='post')news+=r.time_ms||0;if(r.slide_kind==='market')market+=r.time_ms||0;if(r.slide_kind==='intro')intro+=r.time_ms||0;
 });
 if(total>86400000||summary.total_ms!==(measured?total:null)||summary.news_ms!==(measured?news:null)||summary.market_ms!==(measured?market:null)||summary.intro_ms!==(measured?intro:null)||summary.visits!==visits)bad();
 return summary;
}
function viewingFromEvents(events,ids){
 const summaries=events.filter(e=>e.type==='viewing_summary');
 const summary=summaries.length?summaries[summaries.length-1].summary:null;
 return summary?validateViewingSummary(summary,ids):summarizeViewing(events,ids.map(id=>({slide_id:id,kind:id.endsWith('-intro')?'intro':'unknown'})));
}
// END SHARED VIEWING SUMMARY
