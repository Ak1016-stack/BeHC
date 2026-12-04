import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createSlideTimer,viewingSubmission} from '../src/slide-timer.js';
import {summarizeViewing,validateViewingSummary,viewingFromEvents} from '../src/viewing-summary.js';
import {createLogger} from '../src/events.js';
const slides=[{slide_id:'SET-intro',kind:'intro'},{slide_id:'news',kind:'post'},{slide_id:'market',kind:'market'}];
function fixture(){let time=0,id=0;const logger=createLogger();const timer=createSlideTimer({slides,logger,now:()=>time,uuid:()=>String(++id)});return {timer,logger,advance:ms=>time+=ms,summary:()=>summarizeViewing(logger.events(),slides)};}
test('times slide changes, repeat visits and the final slide, pausing while away',()=>{
 const c=fixture();c.timer.start();c.advance(1000);c.timer.moveTo(1);c.advance(2000);c.timer.setActive(false,'hidden');c.advance(90000);c.timer.setActive(true,'visible');c.advance(3000);c.timer.moveTo(2);c.advance(4000);c.timer.moveTo(1);c.advance(500);c.timer.finish();c.timer.dispose();
 const s=c.summary();assert.equal(s.total_ms,10500);assert.equal(s.intro_ms,1000);assert.equal(s.news_ms,5500);assert.equal(s.market_ms,4000);assert.equal(s.slides[1].visits,2);assert.equal(s.status,'complete');assert.equal(s.method,'foreground-v1');validateViewingSummary(s,slides.map(s=>s.slide_id));
});
test('checkpoints replace one segment instead of double-counting and survive reload',()=>{
 const c=fixture();c.timer.start();c.advance(2000);c.timer.checkpoint();c.advance(1000);c.timer.checkpoint();
 assert.equal(c.logger.events().filter(e=>e.type==='slide_time').length,1);assert.equal(c.summary().total_ms,3000);assert.equal(c.summary().status,'partial');
 const next=createLogger({initialEvents:structuredClone(c.logger.events())});let now=0;const timer=createSlideTimer({slides,logger:next,now:()=>now,uuid:(()=>{let n=100;return ()=>String(++n);})()});timer.start();now=1000;timer.finish();
 assert.equal(summarizeViewing(next.events(),slides).total_ms,4000);
});
test('initially hidden time is excluded; a pause is not another visit',()=>{
 const c=fixture();c.timer.start(false);c.advance(100000);c.timer.setActive(true,'focus');c.advance(1000);c.timer.setActive(false,'blur');c.advance(80000);c.timer.setActive(true,'focus');c.advance(1000);c.timer.finish();
 assert.equal(c.summary().total_ms,2000);assert.equal(c.summary().slides[0].visits,1);
});
test('legacy timing is labeled honestly and unavailable values stay blank',()=>{
 const legacy=[{type:'slide_leave',slide_id:'news',slide_kind:'post',dwell_ms:4500}];const s=viewingFromEvents(legacy,slides.map(s=>s.slide_id));assert.equal(s.method,'legacy-elapsed-v1');assert.equal(s.news_ms,4500);assert.equal(s.status,'legacy');assert.equal(viewingFromEvents([],['a']).total_ms,null);
});
test('compact summary preserves totals when raw events exceed the upload budget',()=>{
 const c=fixture();c.timer.start();c.advance(1234);c.timer.finish();const raw=[...c.logger.events(),...Array.from({length:600},()=>({type:'extra',body:'x'.repeat(400)}))];const packed=viewingSubmission(raw,slides);
 assert.ok(packed.length<=500);assert.ok(JSON.stringify(packed).length<42000);assert.equal(packed.at(-1).raw_events_truncated,true);assert.equal(viewingFromEvents(packed,slides.map(s=>s.slide_id)).total_ms,1234);
});
test('summary rejects unassigned slides, impossible totals and negative durations',()=>{
 const c=fixture();c.timer.start();c.advance(100);c.timer.finish();const s=c.summary();
 for(const change of [x=>x.total_ms++,x=>x.slides[0].slide_id='other',x=>x.slides[0].foreground_ms=-1]){const altered=structuredClone(s);change(altered);assert.throws(()=>validateViewingSummary(altered,slides.map(s=>s.slide_id)));}
});
test('scoped timer events keep their original event assignment during parent updates',()=>{
 const logger=createLogger();logger.setContext({set_id:'A'});const scoped=logger.scope();logger.setContext({set_id:'B'});scoped.log('slide_leave',{dwell_ms:1});assert.equal(logger.events()[0].set_id,'A');
});
test('collector uses the exact same timing arithmetic as the browser',()=>{
 const shared=fs.readFileSync(new URL('../src/viewing-summary.js',import.meta.url),'utf8').replace(/^export /gm,'');const code=fs.readFileSync(new URL('../apps-script/Code.gs',import.meta.url),'utf8');assert.ok(code.includes('// BEGIN SHARED VIEWING SUMMARY\n'+shared+'// END SHARED VIEWING SUMMARY'));
});
