// Keep browser and Apps Script timing arithmetic identical.
import {readFile,writeFile} from 'node:fs/promises';
const path=new URL('../apps-script/Code.gs',import.meta.url);
let code=await readFile(path,'utf8');
const start='// BEGIN SHARED VIEWING SUMMARY',end='// END SHARED VIEWING SUMMARY';
if(code.includes(start))code=code.slice(0,code.indexOf(start))+code.slice(code.indexOf(end)+end.length).trimStart();
const shared=(await readFile(new URL('../src/viewing-summary.js',import.meta.url),'utf8')).replace(/^export /gm,'');
await writeFile(path,code.trimEnd()+'\n\n'+start+'\n'+shared+end+'\n');
