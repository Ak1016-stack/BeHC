import React,{useEffect,useMemo,useRef,useState} from 'react';
import Carousel from './Carousel.jsx';
import {AnswerScreen} from './Screens.jsx';
import {buildSlides} from '../data.js';
import {viewingSubmission} from '../slide-timer.js';
import {createLogger} from '../events.js';
import {contentHash,envelope,newSession,persist,savedSession,send} from '../pilot.js';

const FIELDS=[
 ['age_band','Age group',['18–20','21–24','25–34','35–44','45–54','55+']],
 ['gender','Gender',['Woman','Man','Non-binary','Another description']],
 ['nationality','Nationality or nationalities (optional)'],
 ['residence_country','Country where you currently live (optional)'],
 ['education','Highest education completed',['Secondary school or below','Some university or college','Undergraduate degree','Postgraduate degree','Another qualification']],
 ['field','Broad field of study or work',['Arts or humanities','Business, economics or finance','Computing, engineering or mathematics','Natural or health sciences','Social sciences or law','Another area','Not studying or working']],
 ['english_comfort','Comfort reading news in English',['Not at all','Slightly','Moderately','Very','Extremely']],
 ['news_frequency','Days you follow news in a typical week',['0 days','1–2 days','3–4 days','5–7 days']],
 ['market_experience','Prediction-market experience before today',['Had not heard of them','Had heard of them, never looked','Had looked, never traded','Had traded at least once']],
 ['numerical_comfort','Comfort interpreting percentages',['Not at all','Slightly','Moderately','Very','Extremely']]
];

export default function PilotSession({data,config}){
 const [session,setSession]=useState(()=>savedSession(config));
 const [hash,setHash]=useState(''),[error,setError]=useState(''),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false);
 const [survey,setSurvey]=useState(()=>savedSession(config)?.surveyDraft||{});
 const logger=useMemo(()=>{
  const key='behc-pilot-events:'+session?.participant_id;let previous=[];
  try{previous=JSON.parse(localStorage.getItem(key)||'[]');}catch{}
  return createLogger({initialEvents:previous,onEvent:events=>{try{const tail=events.slice(-2000);const dropped=new Set(events.slice(0,-2000).map(e=>e.set_id));for(const id of dropped)if(id&&tail.some(e=>e.set_id===id))tail.push({type:'viewing_history_truncated',set_id:id});localStorage.setItem(key,JSON.stringify(tail));}catch{}}});
 },[session?.participant_id]),busyRef=useRef(false);
 useEffect(()=>{contentHash(data).then(setHash).catch(()=>setError('Unable to verify study content.'));},[data]);
 const trial=session?.plan[session.index];
 const set=data.sets.find(s=>s.set_id===trial?.set_id);
 const slides=useMemo(()=>set&&trial?buildSlides(set,trial.condition,trial.order):[],[set,trial]);
 logger.setContext({set_id:trial?.set_id,condition:trial?.condition,order:trial?.order,position:session?.index+1});
 const update=next=>{persist(next,config);setSession(next);};
 function start(){
  try{
   if(config.closes_at&&Date.now()>=Date.parse(config.closes_at))throw new Error('This study release is closed. Please contact the person who shared the link.');
   const invite=new URLSearchParams(location.hash.slice(1)).get('study');
   if(!invite)throw new Error('Please open the complete study link shared with you.');
   const next=newSession(data,hash,invite,config);setSession(next);setError('');
  }catch(e){setError(e.message||'This browser cannot save your progress.');}
 }
 async function save(patch){
  if(busyRef.current)return;
  busyRef.current=true;setBusy(true);setError('');
  try{
   // A retry always sends the exact same submission, including its UUID and events.
   const pending=session.pending||envelope(session,config,patch);
   const snapshot={...session,pending,answerDraft:pending.kind==='answer'?pending.answer:session.answerDraft};persist(snapshot,config);setSession(snapshot);
   await send(config.endpoint,pending);
   if(pending.kind==='survey')update({...snapshot,pending:null,complete:true,surveyDraft:{}});
   else update({...snapshot,pending:null,index:session.index+1,phase:'carousel',answerDraft:null});
  }catch(e){setError(e.message);throw e;}
  finally{busyRef.current=false;setBusy(false);}
 }
 async function saveAnswer(answer){
  const allEvents=logger.events().filter(e=>e.set_id===trial.set_id);
  const seen=[...new Set(allEvents.filter(e=>e.type==='slide_enter').map(e=>e.slide_id))];
  const events=viewingSubmission(allEvents,slides);
  const patch={kind:'answer',set_id:trial.set_id,position:session.index+1,condition:trial.condition,order:trial.order,answer,seen_slide_ids:seen,events};
  await save(patch);
 }
 function changeSurvey(k,v){const next={...survey,[k]:v};setSurvey(next);update({...session,surveyDraft:next});}
 if(!hash)return <p>{error||'Preparing study…'}</p>;
 if(session&&session.content_sha256!==hash)return <div className="card"><h2>Study version changed</h2><p>Your earlier progress is kept on this device. Please contact the person who shared the link before continuing.</p></div>;
 if(session?.complete)return <div className="card"><h2>Thank you</h2><p>Your answers have been saved. You have completed this study.</p><p className="meta">Participant reference: {session.participant_id.slice(0,8)}</p></div>;
 if(!session)return <div className="card pilot-intro"><h1>Market Cards Study</h1>{data.team_test&&<p className="answer-note">Team test: answers are saved under a test content version.</p>}<p>You’ll view {data.sets.length} events, estimate their chances, then see an optional short survey.</p><p>Your answers and slide interactions will be saved in a private response spreadsheet for this class research project. We do not ask for your name or email. Participation is voluntary; you can stop at any time. Answers already submitted may remain saved.</p><label className="consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I agree to participate.</label><button className="primary" disabled={!consent} onClick={start}>Start study</button>{error&&<p className="error" role="alert">{error}</p>}</div>;
 if(!trial)return <section className="answer"><div className="card"><h2>Optional questions</h2><p>Skip any question or choose “Prefer not to answer.” Please avoid identifying details in text fields.</p><form onSubmit={e=>{e.preventDefault();save({kind:'survey',survey_version:'pilot-survey-v1',survey_status:'submitted',survey}).catch(()=>{});}}>
 <fieldset disabled={busy||Boolean(session.pending)} className="survey-fields">{FIELDS.map(([id,label,options])=><label className="survey-field" key={id}>{label}{options?<select value={survey[id]||''} onChange={e=>changeSurvey(id,e.target.value)}><option value="">Skip this question</option>{options.concat(['Prefer not to answer']).map(v=><option key={v}>{v}</option>)}</select>:<input value={survey[id]||''} maxLength={160} placeholder="Leave blank to skip" onChange={e=>changeSurvey(id,e.target.value)}/>}</label>)}</fieldset>
 {session.pending&&<p>Retrying confirms the same submission. Your submitted answers are kept.</p>}
 <button className="primary" disabled={busy}>{busy?'Saving…':session.pending?'Retry submission':'Submit and finish'}</button></form><button className="skip-button" disabled={busy||Boolean(session.pending)} onClick={()=>save({kind:'survey',survey_version:'pilot-survey-v1',survey_status:'declined',survey:{}}).catch(()=>{})}>Skip these questions and finish</button>{error&&<p className="error" role="alert">{error}</p>}</div></section>;
 return <><nav className="toolbar"><span>Event {session.index+1} of {session.plan.length}</span><span className="meta">Progress kept on this device</span></nav>{session.phase==='carousel'?<Carousel key={'c'+session.index} slides={slides} title={set.title} logger={logger} onFinish={()=>update({...session,phase:'question'})}/>:<AnswerScreen key={'q'+session.index} set={set} logger={logger} initialAnswer={session.answerDraft} locked={Boolean(session.pending)} onNext={saveAnswer}/>}</>;
}
