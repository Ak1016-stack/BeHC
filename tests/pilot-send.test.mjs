import {test} from 'node:test';
import assert from 'node:assert/strict';
import {send} from '../src/pilot.js';
const endpoint='https://script.google.com/macros/s/test/exec';
const payload={submission_id:'unchanged',answer:{probability:40}};
const response=ack=>({ok:true,json:async()=>ack});
test('busy, network and server failures retry the exact same request',async()=>{
 const requests=[];let attempt=0;
 const ack=await send(endpoint,payload,{sleep:async()=>{},fetchImpl:async(_,req)=>{
  requests.push(req.body);attempt++;
  if(attempt===1)return response({ok:false,retryable:true,code:'BUSY'});
  if(attempt===2)throw new TypeError('Network interrupted');
  if(attempt===3)return {ok:false,status:503};
  return response({ok:true,submission_id:payload.submission_id});
 }});
 assert.equal(ack.ok,true);assert.equal(requests.length,4);assert.equal(new Set(requests).size,1);
});
test('permanent validation failures are not retried',async()=>{
 let count=0;await assert.rejects(send(endpoint,payload,{sleep:async()=>{},fetchImpl:async()=>{count++;return response({ok:false,error:'Invalid study link.',retryable:false});}}),/Invalid study link/);assert.equal(count,1);
});
test('mismatched acknowledgement never advances the session',async()=>{
 await assert.rejects(send(endpoint,payload,{fetchImpl:async()=>response({ok:true,submission_id:'different'})}),/did not confirm/);
});
test('retry exhaustion preserves a clear unconfirmed-save message',async()=>{
 let count=0;await assert.rejects(send(endpoint,payload,{sleep:async()=>{},fetchImpl:async()=>{count++;throw new TypeError('offline');}}),/answer is kept on this device/);assert.equal(count,5);
});

test('test-run links isolate fresh group tests without clearing the original session',async()=>{
 const {sessionKey}=await import('../src/pilot.js');
 assert.equal(sessionKey(''),'behc-pilot-v1');
 assert.equal(sessionKey('?test_run=group-20261204'),'behc-pilot-v1:test:group-20261204');
 assert.equal(sessionKey('?test_run=bad%20value'),'behc-pilot-v1');
});
