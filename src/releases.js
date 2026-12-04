import {contentHash} from './pilot.js';

// Resume the exact release a participant started, including pre-upgrade sessions.
export async function resolveRelease(current,session,load){
 if(!session?.content_sha256||await contentHash(current)===session.content_sha256)return current;
 if(!/^[a-f0-9]{64}$/.test(session.content_sha256))throw Error('The saved study version could not be verified. Your progress is kept.');
 let archived;
 try{archived=await load(`data/releases/${session.content_sha256}.json`);}catch{throw Error('Your original study version could not be loaded. Your progress is kept; please retry later.');}
 if(await contentHash(archived)!==session.content_sha256)throw Error('The saved study version could not be verified. Your progress is kept.');
 return archived;
}
