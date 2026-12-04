import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {compileContent,parseCSV,portableImagePath} from '../scripts/content-lib.mjs';
import {assertContentOnly} from '../scripts/check-content-commit.mjs';
import {resolveRelease} from '../src/releases.js';
import {contentHash} from '../src/pilot.js';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const set=(id='ONE',pilot_approved='TRUE')=>({set_id:id,title:'Title',intro_text:'Intro',question_text:'Question?',target_option:'Yes',domain:'Science',pilot_approved});
const slides=(id='ONE')=>[{slide_id:id+'-news',set_id:id,slide_order:'1',is_market:'FALSE',body_text:'News',source_url:'https://example.org/news'}, {slide_id:id+'-market',set_id:id,slide_order:'2',is_market:'TRUE',image_url:'images/market.png',shown_probability:'50',as_of:'2026-12-04',source_url:'https://example.org/market'}];
const options={approved:true,production:true};
test('CSV preserves quoted commas, quotes, blank cells and multiline excerpts',()=>{
 assert.deepEqual(parseCSV('a,b,c\r\n"first, second","a""b\nline",\r\n'),[{a:'first, second',b:'a"b\nline',c:''}]);
});
test('fork export requires approval and respects inactive events without validating their drafts',async()=>{
 const rows=[{...set(),active:'TRUE'},{...set('DISABLED'),active:'FALSE'},{...set('DRAFT',''),active:'TRUE'},{set_id:'UNFINISHED'}];
 const {data}=await compileContent(rows,[...slides(),{set_id:'DISABLED',slide_id:'incomplete'},{set_id:'DRAFT',slide_id:'incomplete'}],options);
 assert.deepEqual(data.sets.map(s=>s.set_id),['ONE']);assert.equal(JSON.stringify(data).includes('pilot_approved'),false);
});
test('turning active off selects six approved events while preserving the source rows',async()=>{
 const rows=Array.from({length:13},(_,i)=>({...set('E'+i),active:i<6?'TRUE':'FALSE'}));
 const original=structuredClone(rows),allSlides=rows.flatMap(r=>slides(r.set_id));
 const {data}=await compileContent(rows,allSlides,options);
 assert.deepEqual(data.sets.map(s=>s.set_id),rows.slice(0,6).map(r=>r.set_id));
 assert.deepEqual(rows,original);
 const legacy=await compileContent([set()],slides(),options);
 assert.equal(legacy.data.sets.length,1); // Older source files without active retain their meaning.
});
test('missing approvals and too many approved events fail before publication',async()=>{
 await assert.rejects(compileContent([{...set(),pilot_approved:undefined}],slides(),options),/Approve 1–24/);
 await assert.rejects(compileContent([{set_id:'ONE'}],slides(),options),/pilot_approved column/);
 await assert.rejects(compileContent(Array.from({length:25},(_,i)=>set('E'+i)),[],options),/at most 24/);
});
test('bad approved content is rejected, including missing images and duplicates',async()=>{
 await assert.rejects(compileContent([set(),set()],slides(),options),/duplicate set_id/);
 await assert.rejects(compileContent([set()],[...slides(),slides()[0]],options),/duplicate slide_id/);
 await assert.rejects(compileContent([set()],slides(),{...options,image:async()=>{throw Error('image not found');}}),/image not found/);
 const sample=slides();sample[0].is_synthetic='TRUE';await assert.rejects(compileContent([set()],sample,options),/sample content/);
});
test('approved export is deterministic and strips analysis-only outcomes',async()=>{
 const a=await compileContent([{...set(),true_outcome:'secret'}],slides(),options);
 const b=await compileContent([set()],slides(),options);
 assert.equal(await contentHash(a.data),await contentHash(b.data));assert.equal(JSON.stringify(a.data).includes('secret'),false);
});
test('existing participant resumes the original release after publication',async()=>{
 const old=(await compileContent([set()],slides(),options)).data;
 const current=(await compileContent([set('TWO')],slides('TWO'),options)).data;
 const hash=await contentHash(old),session={content_sha256:hash,pending:{submission_id:'unchanged'},index:1};
 let requested;
 const selected=await resolveRelease(current,session,async path=>{requested=path;return old;});
 assert.equal(selected,old);assert.equal(requested,`data/releases/${hash}.json`);assert.equal(session.pending.submission_id,'unchanged');
 assert.equal(await resolveRelease(current,null,()=>assert.fail()),current);
 await assert.rejects(resolveRelease(current,session,async()=>current),/could not be verified/);
 await assert.rejects(resolveRelease(current,session,async()=>{throw Error('offline');}),/progress is kept/);
});

test('publication accepts only content and newly added immutable assets',()=>{
 const hash='a'.repeat(64);
 assert.doesNotThrow(()=>assertContentOnly(['M\tpublic/data/stories-v1.json',`A\tpublic/data/releases/${hash}.json`,`A\tpublic/images/releases/${hash}.svg`]));
 for(const change of ['M\tsrc/pilot.js','M\tpublic/pilot-config.json','D\tpublic/data/stories-v1.json',`M\tpublic/data/releases/${hash}.json`,'A\tpublic/images/mutable.png'])assert.throws(()=>assertContentOnly([change]),/content snapshot/);
});

test('shared immutable image URLs resolve locally without permitting arbitrary remote images',()=>{
 const relative='images/releases/'+'a'.repeat(64)+'.svg';
 assert.equal(portableImagePath('https://ak1016-stack.github.io/BeHC/'+relative),relative);
 for(const url of ['https://example.org/'+relative,'https://ak1016-stack.github.io/BeHC/images/mutable.svg','https://ak1016-stack.github.io/BeHC/'+relative+'?changed=1'])assert.equal(portableImagePath(url),url);
});

test('team testing labels incomplete citations while a normal release still refuses them',async()=>{
 const rows=slides();rows[0].source_url='';
 await assert.rejects(compileContent([set()],rows,options),/source_url/);
 const {data,warnings}=await compileContent([set()],rows,{...options,teamTest:true});
 assert.equal(data.team_test,true);assert.match(data.version,/^behc-team-test-/);assert.equal(warnings.length,1);
});
