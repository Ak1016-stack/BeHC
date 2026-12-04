import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {CONDITIONS,assign,buildSlides} from '../src/data.js';
import {newSession,savedSession} from '../src/pilot.js';

if(!globalThis.crypto)globalThis.crypto=webcrypto;
const events=Array.from({length:13},(_,i)=>({set_id:'E'+i,intro_text:'Background',slides:[
 {slide_id:'N'+i,slide_order:1,is_market:false,body_text:'News'},
 {slide_id:'M'+i,slide_order:2,is_market:true,image_url:'images/chart.jpg'}
]}));

test('new assignments use two conditions and every event includes news',()=>{
 assert.deepEqual(CONDITIONS,['full','news_only']);
 for(const count of [1,6,13])for(let seed=0;seed<100;seed++){
  const plan=assign(events.slice(0,count),seed);
  assert.equal(plan.length,count);
  assert.equal(new Set(plan.map(t=>t.set_id)).size,count);
  assert.deepEqual(plan,assign(events.slice(0,count),seed));
  const full=plan.filter(t=>t.condition==='full').length;
  assert.ok(Math.abs(full-(count-full))<=1);
  for(const trial of plan){
   assert.ok(CONDITIONS.includes(trial.condition));
   const slides=buildSlides(events.find(e=>e.set_id===trial.set_id),trial.condition,trial.order);
   assert.equal(slides[0].kind,'intro');
   assert.ok(slides.some(s=>s.kind==='post'));
   assert.equal(slides.some(s=>s.kind==='market'),trial.condition==='full');
  }
 }
 assert.notDeepEqual(assign(events,1).map(t=>t.set_id),assign(events,2).map(t=>t.set_id));
});

test('six selected events give three of each condition with either starting group',()=>{
 for(const participantIndex of [0,1,2,3]){
  const plan=assign(events.slice(0,6),42,participantIndex);
  assert.equal(plan[0].condition,CONDITIONS[participantIndex%2]);
  assert.equal(plan.filter(t=>t.condition==='full').length,3);
  assert.equal(plan.filter(t=>t.condition==='news_only').length,3);
 }
});

test('new sessions persist two-condition exposure while saved legacy plans and retries remain exact',()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),storage=new Map();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}});
 try{
  const current=newSession({version:'test',sets:events},'a'.repeat(64),'test-invitation');
  assert.deepEqual(savedSession(),current);
  for(const trial of current.plan){
   assert.ok(CONDITIONS.includes(trial.condition));
   assert.deepEqual(trial.slide_ids,buildSlides(events.find(e=>e.set_id===trial.set_id),trial.condition,trial.order).map(s=>s.slide_id));
  }
  const oldSlides=buildSlides(events[0],'market_only','news_first');
  assert.deepEqual(oldSlides.map(s=>s.kind),['intro','market']);
  const legacy={...current,plan:[{set_id:'E0',condition:'market_only',order:'news_first',slide_ids:oldSlides.map(s=>s.slide_id)}],pending:{submission_id:'unchanged',condition:'market_only',plan:[{condition:'market_only'}]},index:0};
  storage.set('behc-pilot-v1',JSON.stringify(legacy));
  assert.deepEqual(savedSession(),legacy);
  assert.equal(JSON.stringify(savedSession().pending),JSON.stringify(legacy.pending));
 }finally{
  if(original)Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;
 }
});
