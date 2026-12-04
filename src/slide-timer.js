import {summarizeViewing} from './viewing-summary.js';

// A visit may contain several visible segments if the participant leaves the tab.
export function createSlideTimer({slides,logger,now=()=>performance.now(),uuid=()=>crypto.randomUUID()}){
 let index=0,visit=null,segment=null,active=false,finished=false;
 const meta=()=>({slide_id:slides[index].slide_id,slide_index:index,slide_kind:slides[index].kind,visit_id:visit,timing_version:'foreground-v1'});
 function checkpoint(closed=false,reason='checkpoint'){
  if(!segment)return;
  const event={...meta(),segment_id:segment.id,dwell_ms:Math.max(0,Math.round(now()-segment.start)),closed,reason};
  logger?.upsert('slide_time',event,'segment_id');
  if(closed){logger?.log('slide_leave',event);segment=null;}
 }
 function begin(reason){
  if(!active||finished||segment)return;
  segment={id:uuid(),start:now()};logger?.log('slide_enter',{...meta(),reason});checkpoint();
 }
 return {
  start(isActive=true){visit=uuid();active=isActive;logger?.log('carousel_started',{timing_version:'foreground-v1'});begin('start');},
  moveTo(next){
   if(finished||next===index||next<0||next>=slides.length)return;
   checkpoint(true,'navigation');if(next<index)logger?.log('swipe_back',{from_index:index,to_index:next});index=next;visit=uuid();begin('navigation');
  },
  setActive(value,reason){if(finished||value===active)return;active=value;if(value)begin(reason);else checkpoint(true,reason);},
  checkpoint(){checkpoint();},
  finish(){if(finished)return;checkpoint(true,'finish');finished=true;logger?.log('carousel_finished',{last_slide_id:slides[index].slide_id,last_slide_kind:slides[index].kind,timing_version:'foreground-v1'});},
  dispose(){checkpoint(true,'unmount');finished=true;}
 };
}
export function viewingSubmission(events,slides){
 const summary=summarizeViewing(events,slides);
 const marker={type:'viewing_summary',summary,raw_events_truncated:false};
 const raw=events.filter(e=>e.type!=='viewing_summary');let tail=raw.slice(-499);
 while(tail.length&&JSON.stringify([...tail,marker]).length>40000)tail.shift();
 marker.raw_events_truncated=tail.length<raw.length;
 return [...tail,marker];
}
