import {assign,buildSlides} from './data.js';

const KEY='behc-pilot-v1';
export function sessionKey(search=globalThis.location?.search||'',namespace=KEY){
 const run=new URLSearchParams(search).get('test_run');
 return run&&/^[A-Za-z0-9_-]{1,60}$/.test(run)?namespace+':test:'+run:namespace;
}
export function retiredPilotLink(config,search=globalThis.location?.search||''){
 return config.collection_mode==='production'&&new URLSearchParams(search).has('test_run');
}
export function assertCollectionRelease(data,hash,config){
 if(config.collection_mode==='production'&&(data.team_test||!data.production||hash!==config.content_sha256))throw Error('The final study is being prepared. Please use the final invitation once setup is complete.');
}
export async function contentHash(data){
 const bytes=new TextEncoder().encode(JSON.stringify({version:data.version,sets:data.sets}));
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export function savedSession(config={}){
 try{return JSON.parse(localStorage.getItem(sessionKey(undefined,config.session_namespace))||'null');}catch{return null;}
}
export function persist(session,config={}){localStorage.setItem(sessionKey(undefined,config.session_namespace),JSON.stringify(session));return session;}
export function newSession(data,hash,invite,config={}){
 assertCollectionRelease(data,hash,config);
 const seed=crypto.getRandomValues(new Uint32Array(1))[0];
 const plan=assign(data.sets,seed).map(t=>({...t,slide_ids:buildSlides(data.sets.find(s=>s.set_id===t.set_id),t.condition,t.order).map(s=>s.slide_id)}));
 return persist({participant_id:crypto.randomUUID(),content_sha256:hash,data_version:data.version,consent_version:'pilot-consent-v1',consented_at:new Date().toISOString(),seed,plan,index:0,phase:'carousel',invite_key:invite,pending:null,complete:false},config);
}
export function envelope(session,config,patch){
 return {participant_id:session.participant_id,data_version:session.data_version,content_sha256:session.content_sha256,consent_version:session.consent_version,consented_at:session.consented_at,client_build:import.meta.env?.VITE_BUILD_SHA||config.client_build||'pilot-v1',plan:session.plan,invite_key:session.invite_key,submission_id:crypto.randomUUID(),...patch};
}
export async function send(endpoint,payload,options={}){
 if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint))throw new Error('The study collector has not been configured.');
 const fetchImpl=options.fetchImpl||fetch,sleep=options.sleep||(ms=>new Promise(resolve=>setTimeout(resolve,ms)));
 const body=JSON.stringify(payload); // Freeze the exact request across retries.
 const started=Date.now(),budget=90000,maxAttempts=5;
 for(let attempt=0;attempt<maxAttempts;attempt++){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.min(45000,budget-(Date.now()-started)));
  let retryAfter=0;
  try{
   // text/plain avoids an unsupported CORS preflight. Only an explicit,
   // matching acknowledgement may advance the participant to the next event.
   const response=await fetchImpl(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body,redirect:'follow',credentials:'omit',signal:controller.signal});
   if(!response.ok){
    const error=new Error('The response service could not be reached.');
    error.permanent=![408,429].includes(response.status)&&response.status<500;throw error;
   }
   const ack=await response.json();
   if(!ack.ok){const error=new Error(ack.error||'The service did not confirm this answer.');error.permanent=!ack.retryable;retryAfter=Number(ack.retry_after_ms)||0;throw error;}
   if(ack.submission_id!==payload.submission_id){const error=new Error('The service did not confirm this answer. Please retry.');error.permanent=true;throw error;}
   return ack;
  }catch(error){
   if(error.permanent)throw error;
   const delay=Math.min(8000,Math.max(retryAfter,750*2**attempt))+Math.floor(Math.random()*250);
   if(attempt===maxAttempts-1||Date.now()-started+delay>=budget)throw new Error('Saving has not been confirmed yet. Your answer is kept on this device; please retry.');
   options.onRetry?.(attempt+1);
   await sleep(delay);
  }finally{clearTimeout(timer);}
 }
}
