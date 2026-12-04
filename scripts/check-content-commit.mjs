import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
export function assertContentOnly(lines){
if(!lines.length||lines.some(line=>{
 const [status,file]=line.split('\t');
 return !((status==='M'&&file==='public/data/stories-v1.json')||(status==='A'&&/^public\/data\/releases\/[a-f0-9]{64}\.json$/.test(file))||(status==='A'&&/^public\/images\/releases\/[a-f0-9]{64}\.[a-z0-9]+$/.test(file)));
}))throw Error('The reviewed commit must contain only a content snapshot and new immutable release/image files.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const sha=process.env.REVIEWED_SHA;
 if(!/^[a-f0-9]{40}$/.test(sha||''))throw Error('Invalid reviewed commit.');
 const lines=execFileSync('git',['diff-tree','--no-commit-id','--name-status','--no-renames','-r',sha],{encoding:'utf8'}).trim().split('\n');
 assertContentOnly(lines);
 console.log('Verified content-only publication commit.');
}
