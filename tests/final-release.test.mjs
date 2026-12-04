import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {sessionKey,savedSession,newSession,contentHash,retiredPilotLink,assertCollectionRelease} from '../src/pilot.js';
if(!globalThis.crypto)globalThis.crypto=webcrypto;

test('final collection isolates pilot progress and rejects pilot links and content',async()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),storage=new Map();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}});
 try{
  const pilot={participant_id:'old-pilot',complete:true,pending:{submission_id:'keep'}};
  storage.set('behc-pilot-v1',JSON.stringify(pilot));
  const data={version:'behc-approved-final',production:true,team_test:false,sets:[{set_id:'ONE',slides:[{slide_id:'NEWS',is_market:false,slide_order:1},{slide_id:'MARKET',is_market:true,slide_order:2}]}]};
  const hash=await contentHash(data),config={collection_mode:'production',content_sha256:hash,session_namespace:'behc-study-2026-12-06'};
  assert.equal(sessionKey('',config.session_namespace),'behc-study-2026-12-06');
  assert.equal(savedSession(config),null);
  const fresh=newSession(data,hash,'invitation',config);
  assert.equal(fresh.complete,false);assert.notEqual(fresh.participant_id,pilot.participant_id);
  assert.deepEqual(savedSession(config),fresh);assert.deepEqual(savedSession(),pilot);
  assert.equal(retiredPilotLink(config,'?test_run=selected-six-dec4'),true);
  assert.equal(retiredPilotLink(config,''),false);
  assert.equal(retiredPilotLink({},'?test_run=old-team-test'),false);
  assert.throws(()=>assertCollectionRelease({...data,team_test:true},hash,config),/final study is being prepared/);
  assert.throws(()=>newSession(data,'0'.repeat(64),'invitation',config),/final study is being prepared/);
 }finally{if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else delete globalThis.localStorage;}
});
