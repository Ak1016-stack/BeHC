// BeHC small-pilot response collector. Run setupPilot once as the owner.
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

// Health only: GET never returns spreadsheet content or credentials.
function doGet(){return output_({ok:true,service:'BeHC pilot collector',schema:'pilot-v1'});}
function doPost(e){
 try {
  if(!e||!e.postData||e.postData.contents.length>65000)throw new Error('Invalid request size.');
  var input=JSON.parse(e.postData.contents),props=PropertiesService.getScriptProperties();
  var key=props.getProperty('INVITE_KEY');
  if(!key||input.invite_key!==key)throw new Error('Invalid study link.');
  if(props.getProperty('ACCEPTING')!=='true')throw new Error('This study is closed.');
  delete input.invite_key;
  var record=validate_(input);
  var fingerprint=digest_(JSON.stringify(input));
  var lock=LockService.getScriptLock();lock.waitLock(15000);
  try {
   var book=SpreadsheetApp.openById(props.getProperty('SHEET_ID'));
   var tab=book.getSheetByName(record.tab), count=tab.getLastRow();
   var existing=count>1?tab.getRange(2,1,count-1,record.columns.length).getValues():[];
   var previous=existing.find(function(row){return row[0]===record.key;});
   if(previous){
    if(previous[1]!==input.submission_id||previous[previous.length-1]!==fingerprint)throw new Error('An answer already exists for this event.');
    return output_({ok:true,submission_id:input.submission_id,duplicate:true});
   }
   var closes=props.getProperty('CLOSES_AT');
   if(input.kind==='answer'&&closes&&Date.now()>=Date.parse(closes))throw new Error('This study release has closed.');
   if(count>=Number(props.getProperty('MAX_ROWS')||10000))throw new Error('Response limit reached.');
   if(input.kind==='survey'){
    var rows=book.getSheetByName('Responses').getDataRange().getValues();
    var trials=rows.slice(1).filter(function(r){return r[3]===input.participant_id&&r[5]===input.content_sha256;});
    if(trials.length!==input.plan.length||!input.plan.every(function(t){return trials.some(function(r){return r[7]===t.set_id;});}))throw new Error('Save every event answer before the survey.');
   }
   var values=record.values;values.push(input.consent_version,input.consented_at,fingerprint);
   // Text escaping prevents spreadsheet formulas supplied in optional text fields.
   tab.getRange(count+1,1,1,values.length).setValues([values.map(cell_)]);
   SpreadsheetApp.flush();
   return output_({ok:true,submission_id:input.submission_id});
  } finally {lock.releaseLock();}
 } catch(error){return output_({ok:false,error:String(error.message||'Unable to save.').slice(0,180)});}
}

function validate_(x){
 if(!x||typeof x!=='object'||Array.isArray(x))throw new Error('Invalid payload.');
 ['participant_id','submission_id'].forEach(function(k){if(!/^[0-9a-f-]{36}$/i.test(x[k]||''))throw new Error('Invalid '+k);});
 text_(x.data_version,100);text_(x.client_build,100);
 if(x.consent_version!=='pilot-consent-v1'||typeof x.consented_at!=='string'||!Number.isFinite(Date.parse(x.consented_at)))throw new Error('Consent is required.');
 if(!/^[0-9a-f]{64}$/.test(x.content_sha256||''))throw new Error('Invalid content version.');
 if(!Array.isArray(x.plan)||x.plan.length<1||x.plan.length>8)throw new Error('Invalid assignment.');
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
