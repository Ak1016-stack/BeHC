#!/usr/bin/env node
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {compileContent,parseCSV,contentDigest,portableImagePath} from './content-lib.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),publicRoot=path.join(root,'public');
const teamTest=process.argv.includes('--team-test')||process.env.TEAM_TEST==='true';
const approved=process.argv.includes('--approved'),production=approved||process.argv.includes('--production');
const output=path.join(publicRoot,'data/stories-v1.json');
async function load(src){
 if(/^https?:\/\//.test(src)){const response=await fetch(src,{signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error(`Could not read content tab (${response.status}).`);return parseCSV(await response.text());}
 return parseCSV(await readFile(path.resolve(root,src),'utf8'));
}
async function archive(data){
 const file=path.join(publicRoot,'data/releases',contentDigest(data)+'.json');await mkdir(path.dirname(file),{recursive:true});
 try{const old=JSON.parse(await readFile(file,'utf8'));if(contentDigest(old)!==contentDigest(data))throw Error('Archived content was modified.');}
 catch(e){if(e.code!=='ENOENT')throw e;await writeFile(file,JSON.stringify(data,null,2)+'\n');}
}
async function image(url){
 url=portableImagePath(url);
 if(!url)return url;
 if(/^https?:\/\//.test(url)){
  if(approved)throw Error('Save approved images in public/images/ so the release can retain an immutable copy.');
  return url;
 }
 const clean=url.split('?')[0],src=path.resolve(publicRoot,clean.replace(/^\//,''));
 if(!src.startsWith(publicRoot+path.sep))throw Error('Image path must stay inside public/.');
 let bytes;try{bytes=await readFile(src);}catch{throw Error(`image not found: ${clean}`);}
 const digest=createHash('sha256').update(bytes).digest('hex');
 if(clean.startsWith('images/releases/')&&path.basename(clean).split('.')[0]!==digest)throw Error('Immutable image does not match its filename.');
 if(!approved)return `${clean}?v=${digest.slice(0,8)}`;
 const target=`images/releases/${digest}${path.extname(clean).toLowerCase()}`;
 await mkdir(path.join(publicRoot,'images/releases'),{recursive:true});if(src!==path.join(publicRoot,target))await copyFile(src,path.join(publicRoot,target));
 return target;
}
try{
 const [sets,slides]=await Promise.all([load(process.env.SETS_CSV||'templates/Sets.csv'),load(process.env.SLIDES_CSV||'templates/Slides.csv')]);
 const {data,warnings}=await compileContent(sets,slides,{approved,production,teamTest,image});
 for(const warning of warnings)console.warn('warning '+warning);
 // Validation completes before replacing the live snapshot. Always preserve the old release.
 try{await archive(JSON.parse(await readFile(output,'utf8')));}catch(e){if(e.code!=='ENOENT')throw e;}
 await archive(data);await writeFile(output,JSON.stringify(data,null,2)+'\n');
 console.log(`Exported ${data.sets.length} events as ${data.version}. Content SHA-256: ${contentDigest(data)}`);
}catch(error){console.error(`Content export failed. The live snapshot was not replaced.\n${error.message}`);process.exitCode=1;}
