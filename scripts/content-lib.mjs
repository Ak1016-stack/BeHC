import {createHash} from 'node:crypto';
export const SET_FIELDS=['set_id','title','intro_text','question_text','target_option','domain'];
export const SLIDE_FIELDS=['slide_id','set_id','slide_order','is_market','author_name','handle','outlet','body_text','image_url','source_url','shown_probability','as_of','is_synthetic'];
export const bool=v=>/^(true|yes|1)$/i.test(String(v??'').trim());
export const contentDigest=data=>createHash('sha256').update(JSON.stringify({version:data.version,sets:data.sets})).digest('hex');
// Shared Sheet URLs can serve the same immutable asset in Armaan's app. This
// fork resolves only its own content-addressed URLs back to verified local files.
export function portableImagePath(url){
 const match=String(url).match(/^https:\/\/ak1016-stack\.github\.io\/BeHC\/(images\/releases\/[a-f0-9]{64}\.[a-z0-9]+)$/);
 return match?match[1]:url;
}
export function parseCSV(text){
 const rows=[];let row=[],field='',quoted=false;
 text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){
   if(c==='"'&&text[i+1]==='"'){field+='"';i++;}
   else if(c==='"')quoted=false;
   else field+=c;
  }else if(c==='"')quoted=true;
  else if(c===','){row.push(field);field='';}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);rows.push(row);row=[];field='';}
  else field+=c;
 }
 if(quoted)throw Error('A content tab contains an unclosed quoted field.');
 if(field||row.length){row.push(field);rows.push(row);}
 const [headers,...body]=rows.filter(r=>r.some(v=>v.trim()));
 if(!headers)throw Error('The content tab is empty.');
 return body.map(r=>Object.fromEntries(headers.map((h,i)=>[h.trim(),(r[i]??'').trim()])));
}
export async function compileContent(setRows,slideRows,{approved=false,production=false,teamTest=false,image=async x=>x}={}){
 const errors=[],warnings=[],sets=new Map(),seenSets=new Set(),seenSlides=new Set();
 if(approved&&!setRows.some(s=>Object.hasOwn(s,'pilot_approved')))throw Error('Sets needs a pilot_approved column. Only explicit TRUE values are published.');
 const active=r=>r.active===''||r.active===undefined||bool(r.active);
 const enabled=r=>active(r)&&(!approved||bool(r.pilot_approved));
 const selectedIds=new Set(setRows.filter(enabled).map(s=>s.set_id));
 for(const [i,r] of setRows.entries()){
  if(!selectedIds.has(r.set_id))continue;
  const where=`Sets row ${i+2} (${r.set_id||'missing ID'})`;
  if(seenSets.has(r.set_id))errors.push(`${where}: duplicate set_id`);seenSets.add(r.set_id);
  if(!enabled(r))continue;
  for(const f of SET_FIELDS.filter(f=>f!=='domain'))if(!r[f])errors.push(`${where}: missing ${f}`);
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(r.set_id||''))errors.push(`${where}: invalid set_id`);
  sets.set(r.set_id,{...Object.fromEntries(SET_FIELDS.map(k=>[k,r[k]??''])),slides:[]});
 }
 if(approved&&(sets.size<1||sets.size>24))errors.push('Approve 1–24 events. The response collector accepts at most 24 per session.');
 for(const [i,r] of slideRows.entries()){
  if(!sets.has(r.set_id))continue; // Incomplete, unapproved team drafts do not block publication.
  const where=`Slides row ${i+2} (${r.slide_id||'missing ID'})`;
  for(const f of ['slide_id','set_id','slide_order','is_market'])if(!r[f])errors.push(`${where}: missing ${f}`);
  if(typeof r.slide_id!=='string'||r.slide_id.length>120)errors.push(`${where}: slide_id must be at most 120 characters`);
  if(seenSlides.has(r.slide_id))errors.push(`${where}: duplicate slide_id`);seenSlides.add(r.slide_id);
  const slide=Object.fromEntries(SLIDE_FIELDS.map(k=>[k,r[k]??'']));
  slide.slide_order=Number(r.slide_order);slide.is_market=bool(r.is_market);slide.is_synthetic=bool(r.is_synthetic);
  if(!Number.isInteger(slide.slide_order)||slide.slide_order<1)errors.push(`${where}: slide_order must be a positive integer`);
  slide.shown_probability=r.shown_probability===''||r.shown_probability===undefined?null:Number(r.shown_probability);
  if(slide.shown_probability!==null&&(!Number.isFinite(slide.shown_probability)||slide.shown_probability<0||slide.shown_probability>100))errors.push(`${where}: shown_probability must be 0–100`);
  if(slide.is_market&&!slide.image_url)errors.push(`${where}: market slide needs image_url`);
  if(!slide.is_market&&!slide.body_text&&!slide.image_url)errors.push(`${where}: news slide needs body_text or image_url`);
  if(!slide.is_synthetic&&!/^https?:\/\//.test(slide.source_url)){
   (approved&&!teamTest?errors:warnings).push(`${where}: real content needs a source_url`);
  }
  if(production&&slide.is_synthetic)errors.push(`${where}: sample content cannot be published`);
  try{slide.image_url=await image(slide.image_url);}catch(e){errors.push(`${where}: ${e.message}`);}
  sets.get(r.set_id).slides.push(slide);
 }
 for(const set of sets.values()){
  set.slides.sort((a,b)=>a.slide_order-b.slide_order);
  const markets=set.slides.filter(s=>s.is_market);
  if(!markets.length)errors.push(`${set.set_id}: needs a market slide`);
  else if(markets[0].shown_probability===null)errors.push(`${set.set_id}: first market needs shown_probability`);
  if(!set.slides.some(s=>!s.is_market))errors.push(`${set.set_id}: needs a news slide`);
  if(set.slides.length>29)errors.push(`${set.set_id}: at most 29 content slides plus the introduction`);
  if(new Set(set.slides.map(s=>s.slide_order)).size!==set.slides.length)errors.push(`${set.set_id}: duplicate slide_order`);
 }
 if(errors.length)throw Error(errors.join('\n'));
 const list=[...sets.values()];
 const version=approved?(teamTest?'behc-team-test-':'behc-approved-')+createHash('sha256').update(JSON.stringify(list)).digest('hex').slice(0,12):process.env.DATA_VERSION||'v1';
 return {data:{version,generated_at:new Date().toISOString(),production,team_test:teamTest,sets:list},warnings};
}
