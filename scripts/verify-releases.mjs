import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {contentDigest} from './content-lib.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../public');
const current=JSON.parse(await readFile(path.join(root,'data/stories-v1.json'),'utf8'));
const files=await readdir(path.join(root,'data/releases'));
if(!files.includes(contentDigest(current)+'.json'))throw Error('The current release must also be archived.');
for(const file of files){
 if(!/^[a-f0-9]{64}\.json$/.test(file))throw Error('Invalid release filename: '+file);
 const data=JSON.parse(await readFile(path.join(root,'data/releases',file),'utf8'));
 if(contentDigest(data)+'.json'!==file)throw Error('Archived release was changed: '+file);
 if(!data.production||!data.sets.length||data.sets.length>24)throw Error('Release is incompatible with the pilot collector: '+file);
 for(const set of data.sets)for(const slide of set.slides){
  const url=slide.image_url;if(!url||/^https?:\/\//.test(url))continue;
  const [clean,query]=url.split('?'),local=path.resolve(root,clean.replace(/^\//,''));
  if(!local.startsWith(root+path.sep))throw Error('Invalid image path');
  const hash=createHash('sha256').update(await readFile(local)).digest('hex');
  const version=new URLSearchParams(query).get('v');
  if(version&&version!==hash.slice(0,8))throw Error('A published image was changed: '+clean);
  if(clean.startsWith('images/releases/')&&path.basename(clean).split('.')[0]!==hash)throw Error('An immutable image was changed: '+clean);
 }
}
console.log(`Verified ${files.length} immutable releases and their local images.`);
