import {assign,buildSlides} from './data.js';

const KEY='behc-pilot-v1';
export async function contentHash(data){
 const bytes=new TextEncoder().encode(JSON.stringify({version:data.version,sets:data.sets}));
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export function savedSession(){
 try{return JSON.parse(localStorage.getItem(KEY)||'null');}catch{return null;}
}
export function persist(session){localStorage.setItem(KEY,JSON.stringify(session));return session;}
export function newSession(data,hash,invite){
 const seed=crypto.getRandomValues(new Uint32Array(1))[0];
 const plan=assign(data.sets,seed).map(t=>({...t,slide_ids:buildSlides(data.sets.find(s=>s.set_id===t.set_id),t.condition,t.order).map(s=>s.slide_id)}));
 return persist({participant_id:crypto.randomUUID(),content_sha256:hash,data_version:data.version,consent_version:'pilot-consent-v1',consented_at:new Date().toISOString(),seed,plan,index:0,phase:'carousel',invite_key:invite,pending:null,complete:false});
}
export function envelope(session,config,patch){
 return {participant_id:session.participant_id,data_version:session.data_version,content_sha256:session.content_sha256,consent_version:session.consent_version,consented_at:session.consented_at,client_build:import.meta.env?.VITE_BUILD_SHA||config.client_build||'pilot-v1',plan:session.plan,invite_key:session.invite_key,submission_id:crypto.randomUUID(),...patch};
}
export async function send(endpoint,payload){
 if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint))throw new Error('The study collector has not been configured.');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
 try{
  // text/plain avoids an unsupported CORS preflight. Never use no-cors: an
  // opaque response cannot prove that Google actually saved the answer.
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(payload),redirect:'follow',credentials:'omit',signal:controller.signal});
  if(!response.ok)throw new Error('The response service could not be reached.');
  const ack=await response.json();
  if(!ack.ok||ack.submission_id!==payload.submission_id)throw new Error(ack.error||'The service did not confirm this answer.');
  return ack;
 }catch(e){if(e.name==='AbortError')throw new Error('Saving timed out. Your answer is kept on this device; please retry.');throw e;}
 finally{clearTimeout(timer);}
}
