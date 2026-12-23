import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import ExcelJS from 'exceljs';
import {summarizeAttendanceCycle} from '../src/domain/attendanceRules.ts';

// Bundle the real exporters for a headless, in-memory workbook round trip.
// Substitute only Firestore access: the fixture must never contact production.
test('all Excel report worksheets scroll normally; existing print layout and tables remain',async()=>{
 const result=await build({
  stdin:{contents:`export {exportAttendanceReport} from './src/exportAttendanceReport';
  export {exportCompanyReport} from './src/exportCompanyReport';
  export {exportLeaveA5} from './src/exportLeaveExcel';`,resolveDir:process.cwd()},
  bundle:true,platform:'node',format:'cjs',packages:'external',write:false,
  plugins:[{name:'offline-firestore',setup(b){
   b.onResolve({filter:/^firebase\/firestore$/},()=>({path:'firestore',namespace:'offline'}));
   // Match Vite's CommonJS named-export interop using the real ExcelJS library.
   b.onResolve({filter:/^exceljs$/},()=>({path:'exceljs',namespace:'offline'}));
   b.onResolve({filter:/^\.\/liveAccount$/},()=>({path:'account',namespace:'offline'}));
   b.onLoad({filter:/.*/,namespace:'offline'},({path})=>({resolveDir:process.cwd(),contents:path==='account'?'export const db={};':path==='exceljs'?"export const Workbook=require('exceljs/excel.js').Workbook;":`
     export const collection=()=>({});
     export const getDocsFromServer=async()=>({docs:[]});
     export const doc=()=>{throw Error('Unexpected Firestore call')};
     export const getDocFromServer=doc,onSnapshot=doc,documentId=doc,GeoPoint=doc,getDocFromCache=doc,query=doc,runTransaction=doc,serverTimestamp=doc,Timestamp=doc,where=doc;
   `}));
  }}],
 });
 const mod={exports:{}};
 new Function('require','module','exports',result.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
 let bytes,filename;const before={document:globalThis.document,window:globalThis.window,createObjectURL:URL.createObjectURL};
 globalThis.document={body:{append(){},appendChild(){}},createElement:()=>({click(){filename=this.download;},remove(){}})};
 globalThis.window={setTimeout(){}};
 URL.createObjectURL=blob=>{bytes=blob;return 'blob:offline-test';};
 const read=async()=>{assert(bytes);const wb=new ExcelJS.Workbook();await wb.xlsx.load(await bytes.arrayBuffer());for(const ws of wb.worksheets)assert((ws.views??[]).every(v=>v.state==='normal'||v.state===undefined),ws.name+' must not freeze or split panes');return wb;};
 const employee={id:'qa',code:'QA001',firstName:'Test',lastName:'Employee',department:'Office',position:'Test',startDate:'2026-01-01',workPattern:'office',active:true};
 const leaves=[{id:'qa-leave',employeeId:'qa',type:'ลาป่วย',startDate:'2026-12-02',endDate:'2026-12-02',portion:'full',status:'approved',reason:'Test'}];
 const summary=summarizeAttendanceCycle(employee,2026,12,[],leaves,new Set(),new Set([2026]),'2026-12-22');
 try{
  await mod.exports.exportCompanyReport('2026-12','2026-11-25','2026-12-24',[{employee,summary}],false,true);
  let book=await read();
  assert.equal(book.worksheets.length,2);
  assert.equal(book.worksheets[0].views[0].showGridLines,false);
  assert.equal(book.worksheets[0].getCell('A8').value,'วันที่');
  assert.equal(book.worksheets[0].pageSetup.paperSize,9);
  assert.equal(book.worksheets[1].name,'สรุปรอบเดือน');
  assert(book.worksheets[1].autoFilter);
  assert(filename.endsWith('.xlsx'));
  await mod.exports.exportAttendanceReport(employee,'2026-12',summary.rows,leaves,true);
  book=await read();
  assert.equal(book.worksheets.length,3);
  assert.equal(book.worksheets[0].views[0].showGridLines,false);
  assert.equal(book.getWorksheet('สรุป').getCell('A3').value,'ช่วง');
  assert.equal(book.getWorksheet('รายการลา').getCell('A4').value,'ลาป่วย');
  assert(book.getWorksheet('สรุป').autoFilter);
  assert(book.getWorksheet('รายการลา').autoFilter);
  await mod.exports.exportLeaveA5(leaves[0],'Test Employee','QA001',1,true);
  book=await read();
  assert.equal(book.worksheets[0].pageSetup.paperSize,11);
  const cancelled={...leaves[0],status:'cancelled'};
  await mod.exports.exportLeaveA5(cancelled,'Test Employee','QA001',1,true);
  book=await read();
  assert.equal(book.worksheets[0].getCell('C10').value,'ยกเลิกแล้ว');
  assert.match(book.worksheets[0].getCell('C9').value,/ไม่นับวันลา/);
  await mod.exports.exportAttendanceReport(employee,'2026-12',summary.rows,[cancelled],true);
  book=await read();
  assert.equal(book.getWorksheet('รายการลา').getCell('E4').value,'ยกเลิกแล้ว');
 }finally{
  URL.createObjectURL=before.createObjectURL;
  if(before.document===undefined)delete globalThis.document;else globalThis.document=before.document;
  if(before.window===undefined)delete globalThis.window;else globalThis.window=before.window;
 }
});
