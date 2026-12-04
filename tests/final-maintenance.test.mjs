import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {createHash} from 'node:crypto';

function environment(){
 const books=new Map(),values={SHEET_ID:'live',INVITE_KEY:'private-test-key',ACCEPTING:'true',CLOSES_AT:'2026-12-09T00:00:00Z',STORAGE_REVISION:'2',MAX_ROWS:'10000',NEXT_Responses:'3',NEXT_Survey:'3',LEDGER_COUNT:'2',row2_answer:'receipt-a',row2_survey:'receipt-b'},logs=[];
 let failClear=false;
 const props={getProperty:k=>values[k],getProperties:()=>({...values}),setProperty:(k,v)=>values[k]=v,setProperties:(updates,replace=false)=>{if(replace)for(const k of Object.keys(values))delete values[k];Object.assign(values,updates);}};
 class Tab{
  constructor(book,name,rows=[[]]){this.book=book;this.name=name;this.rows=structuredClone(rows);this.filtered=true;}
  setName(name){this.name=name;return this;}
  getLastRow(){for(let i=this.rows.length-1;i>=0;i--)if(this.rows[i].some(v=>v!==''&&v!==null&&v!==undefined))return i+1;return 0;}
  getFilter(){return this.filtered?{remove:()=>{this.filtered=false;}}:null;}
  getRange(r,c,n,w){return {getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:w},(_,j)=>this.rows[r-1+i]?.[c-1+j]??'')),setValues:rows=>{rows.forEach((row,i)=>{this.rows[r-1+i]??=[];row.forEach((v,j)=>this.rows[r-1+i][c-1+j]=v);});},clearContent:()=>{if(failClear){failClear=false;throw Error('simulated clear failure');}for(let i=0;i<n;i++)for(let j=0;j<w;j++)if(this.rows[r-1+i])this.rows[r-1+i][c-1+j]='';}};}
  copyTo(book){const copy=new Tab(book,'Copy of '+this.name,this.rows);book.tabs.push(copy);return copy;}
 }
 function book(id){const b={id,tabs:[],getId:()=>id,getUrl:()=>`https://docs.google.com/spreadsheets/d/${id}/edit`,getSheets:()=>b.tabs,getSheetByName:name=>b.tabs.find(t=>t.name===name),insertSheet:name=>{const t=new Tab(b,name);b.tabs.push(t);return t;}};books.set(id,b);return b;}
 const live=book('live');
 const ctx=vm.createContext({console:{log:s=>logs.push(s)},PropertiesService:{getScriptProperties:()=>props},SpreadsheetApp:{openById:id=>books.get(id),create:()=>{const b=book('backup-'+books.size);b.insertSheet('Sheet1');return b;},flush(){}},Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()]}});
 vm.runInContext(fs.readFileSync(new URL('../apps-script/Code.gs',import.meta.url),'utf8'),ctx);
 live.tabs.push(new Tab(live,'Responses',[Array.from(ctx.ANSWER_COLUMNS),Array.from(ctx.ANSWER_COLUMNS,(_,i)=>i===0?'answer':i===3?'pilot-person':i===13?50:'')]));
 live.tabs.push(new Tab(live,'Survey',[Array.from(ctx.SURVEY_COLUMNS),Array.from(ctx.SURVEY_COLUMNS,(_,i)=>i===0?'survey':'')]));
 const quiet=()=>{ctx.pauseFinalCollection();values.FINAL_PAUSED_AT=new Date(Date.now()-8*60*1000).toISOString();};
 return {ctx,live,books,values,logs,quiet,failNextClear:()=>{failClear=true;}};
}

test('final reset requires a pause, quiet period, verified backup and unchanged data',()=>{
 const e=environment(),before=JSON.stringify(e.live.tabs.map(t=>t.rows));
 assert.throws(()=>e.ctx.resetForFinalCollection(),/Pause collection/);
 e.ctx.pauseFinalCollection();assert.throws(()=>e.ctx.backupPilotForFinalCollection(),/Wait seven minutes/);
 e.quiet();assert.throws(()=>e.ctx.resetForFinalCollection(),/backup is required/);
 assert.equal(JSON.stringify(e.live.tabs.map(t=>t.rows)),before);
 e.ctx.backupPilotForFinalCollection();
 const archive=e.books.get(e.values.FINAL_BACKUP_ID);
 assert.deepEqual(archive.getSheetByName('Responses').rows,e.live.getSheetByName('Responses').rows);
 assert.ok(archive.getSheetByName('CollectorState').rows.some(r=>r[0]==='INVITE_KEY'&&r[1]==='private-test-key'));
 e.live.getSheetByName('Responses').rows[1][13]=75;
 assert.throws(()=>e.ctx.resetForFinalCollection(),/changed after backup/);
 assert.equal(e.live.getSheetByName('Responses').rows[1][13],75);
});

test('reset preserves headers and configuration, removes receipts, resumes safely and cannot wipe twice',()=>{
 const e=environment();e.quiet();e.ctx.backupPilotForFinalCollection();
 const original=structuredClone(e.live.tabs.map(t=>t.rows[0]));
 e.failNextClear();assert.throws(()=>e.ctx.resetForFinalCollection(),/simulated clear failure/);
 assert.equal(e.values.ACCEPTING,'false');
 e.ctx.resetForFinalCollection();
 assert.deepEqual(e.live.tabs.map(t=>t.rows[0]),original);
 assert.ok(e.live.tabs.every(t=>t.getLastRow()===1&&!t.filtered));
 assert.equal(e.values.INVITE_KEY,'private-test-key');assert.equal(e.values.SHEET_ID,'live');
 assert.equal(e.values.CLOSES_AT,'2026-12-09T00:00:00Z');
 assert.equal(e.values.NEXT_Responses,'2');assert.equal(e.values.NEXT_Survey,'2');assert.equal(e.values.LEDGER_COUNT,'0');
 assert.equal(Object.keys(e.values).some(k=>k.startsWith('row2_')),false);
 assert.equal(e.values.COLLECTION_MODE,'production');assert.equal(e.values.ACCEPTING,'true');
 e.live.getSheetByName('Responses').rows[1]=['real-participant-answer'];
 e.ctx.resetForFinalCollection();assert.equal(e.live.getSheetByName('Responses').getLastRow(),2);
 assert.throws(()=>e.ctx.pauseFinalCollection(),/already prepared/);
});

test('bad headers stop backup and cleanup before changing response data',()=>{
 const e=environment();e.quiet();e.live.getSheetByName('Responses').rows[0][0]='unexpected';
 assert.throws(()=>e.ctx.backupPilotForFinalCollection(),/Unexpected Responses headers/);
 assert.equal(e.live.getSheetByName('Responses').getLastRow(),2);assert.equal(e.books.size,1);
});

test('frontend and collector pin the same approved production release',()=>{
 const e=environment(),config=JSON.parse(fs.readFileSync(new URL('../public/pilot-config.json',import.meta.url),'utf8'));
 assert.equal(config.collection_mode,'production');
 assert.equal(config.content_sha256,e.ctx.FINAL_COLLECTION_SPEC.content_sha256);
 assert.match(e.ctx.FINAL_COLLECTION_SPEC.data_version,/^behc-approved-/);
 assert.equal(e.ctx.FINAL_COLLECTION_SPEC.event_ids.length,6);
});
