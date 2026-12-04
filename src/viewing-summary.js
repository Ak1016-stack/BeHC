// Shared with the collector (generated block in apps-script/Code.gs).
export function summarizeViewing(events,slides){
 const rows=slides.map(s=>({slide_id:s.slide_id,slide_kind:s.kind||'unknown',time_ms:null,foreground_ms:0,legacy_ms:0,visits:0}));
 const byId=new Map(rows.map(r=>[r.slide_id,r])),segments=new Map(),visits=new Map();
 let foreground=false,legacy=false,partial=events.some(e=>e.type==='viewing_history_truncated');
 for(const e of events){
  if(e.type!=='slide_time'||e.timing_version!=='foreground-v1'||!byId.has(e.slide_id)||!Number.isInteger(e.dwell_ms)||e.dwell_ms<0)continue;
  const old=segments.get(e.segment_id);
  if(!old||e.dwell_ms>old.dwell_ms||(e.dwell_ms===old.dwell_ms&&e.closed))segments.set(e.segment_id,e);
 }
 for(const e of segments.values()){
  const row=byId.get(e.slide_id);row.foreground_ms+=e.dwell_ms;row.time_ms=(row.time_ms||0)+e.dwell_ms;row.slide_kind=e.slide_kind||row.slide_kind;
  if(!visits.has(e.slide_id))visits.set(e.slide_id,new Set());visits.get(e.slide_id).add(e.visit_id||e.segment_id);
  foreground=true;if(!e.closed)partial=true;
 }
 for(const e of events){
  if(e.type!=='slide_leave'||e.timing_version==='foreground-v1'||!byId.has(e.slide_id)||!Number.isInteger(e.dwell_ms)||e.dwell_ms<0)continue;
  const row=byId.get(e.slide_id);row.legacy_ms+=e.dwell_ms;row.time_ms=(row.time_ms||0)+e.dwell_ms;row.slide_kind=e.slide_kind||row.slide_kind;row.visits++;legacy=true;
 }
 for(const row of rows)row.visits+=(visits.has(row.slide_id)?visits.get(row.slide_id).size:0);
 const measured=foreground||legacy;
 return {version:'viewing-v1',method:foreground?(legacy?'mixed':'foreground-v1'):(legacy?'legacy-elapsed-v1':'unavailable'),status:!measured?'unavailable':!foreground?'legacy':partial||rows.some(r=>r.time_ms===null)||!events.some(e=>e.type==='carousel_finished')?'partial':'complete',total_ms:measured?rows.reduce((n,r)=>n+(r.time_ms||0),0):null,news_ms:measured?rows.filter(r=>r.slide_kind==='post').reduce((n,r)=>n+(r.time_ms||0),0):null,market_ms:measured?rows.filter(r=>r.slide_kind==='market').reduce((n,r)=>n+(r.time_ms||0),0):null,intro_ms:measured?rows.filter(r=>r.slide_kind==='intro').reduce((n,r)=>n+(r.time_ms||0),0):null,visits:rows.reduce((n,r)=>n+r.visits,0),slides:rows};
}
export function validateViewingSummary(summary,ids){
 const bad=()=>{throw Error('Invalid viewing-time summary.');};
 if(!summary||summary.version!=='viewing-v1'||!['foreground-v1','legacy-elapsed-v1','mixed','unavailable'].includes(summary.method)||!['complete','partial','legacy','unavailable'].includes(summary.status)||!Array.isArray(summary.slides)||summary.slides.length!==ids.length)bad();
 let total=0,news=0,market=0,intro=0,visits=0,measured=false;
 summary.slides.forEach((r,i)=>{
  if(r.slide_id!==ids[i]||!['intro','post','market','unknown'].includes(r.slide_kind))bad();
  for(const key of ['foreground_ms','legacy_ms','visits'])if(!Number.isInteger(r[key])||r[key]<0||r[key]>86400000)bad();
  if(r.time_ms!==null){if(!Number.isInteger(r.time_ms)||r.time_ms<0||r.time_ms>86400000||r.time_ms!==r.foreground_ms+r.legacy_ms)bad();measured=true;}
  else if(r.foreground_ms||r.legacy_ms||r.visits)bad();
  total+=r.time_ms||0;visits+=r.visits;
  if(r.slide_kind==='post')news+=r.time_ms||0;if(r.slide_kind==='market')market+=r.time_ms||0;if(r.slide_kind==='intro')intro+=r.time_ms||0;
 });
 if(total>86400000||summary.total_ms!==(measured?total:null)||summary.news_ms!==(measured?news:null)||summary.market_ms!==(measured?market:null)||summary.intro_ms!==(measured?intro:null)||summary.visits!==visits)bad();
 return summary;
}
export function viewingFromEvents(events,ids){
 const summaries=events.filter(e=>e.type==='viewing_summary');
 const summary=summaries.length?summaries[summaries.length-1].summary:null;
 return summary?validateViewingSummary(summary,ids):summarizeViewing(events,ids.map(id=>({slide_id:id,kind:id.endsWith('-intro')?'intro':'unknown'})));
}
