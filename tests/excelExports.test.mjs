import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import ExcelJS from 'exceljs';
import {summarizeAttendanceCycle,bangkokInstant} from '../src/domain/attendanceRules.ts';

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
  const records=['2026-12-05','2026-12-06','2026-12-07','2026-12-08','2026-12-09'].map(date=>({id:date,date,employeeId:employee.id,...(date==='2026-12-07'?{manualIn:true,manualOut:true,hrReviewed:false}:{}),checkIn:new Date(bangkokInstant(date,date>='2026-12-08'?'08:10':'07:00')).toISOString(),checkOut:new Date(bangkokInstant(date,date==='2026-12-07'?'19:45':date==='2026-12-08'?'17:00':date==='2026-12-09'?'19:15':'23:30')).toISOString()}));
  const withOT=summarizeAttendanceCycle(employee,2026,12,records,leaves,new Set(),new Set([2026]),'2026-12-22');
  const second={...employee,id:'qa2',code:'QA002',firstName:'Second'};
  const third={...employee,id:'qa3',code:'QA003',firstName:'Third',startDate:''};
  const zero=summarizeAttendanceCycle(second,2026,12,[],[],new Set(),new Set([2026]),'2026-12-22');
  const unknown=summarizeAttendanceCycle(third,2026,12,[],[],new Set(),new Set(),'2026-12-22');
  await mod.exports.exportCompanyReport('2026-12','2026-11-25','2026-12-24',[{employee,summary:withOT},{employee:second,summary:zero},{employee:third,summary:unknown}],true,true);
  let book=await read();
  assert.equal(book.worksheets.length,4);
  assert.equal(book.worksheets[0].name,'สรุปรวม');
  assert.equal(book.worksheets[0].views[0].showGridLines,false);
  const all=book.worksheets[0];
  assert.equal(all.getCell('A3').value,'รหัสพนักงาน');
  assert.deepEqual(all.getRow(3).values.slice(1),['รหัสพนักงาน','ชื่อ-นามสกุล','เข้างาน (วัน)','ขาด (วัน)','มาสาย (วัน)','OT วันธรรมดา','OT วันหยุด','OT รวม','การลา (วัน)','เวลาไม่ครบ (รายการ)']);
  assert.equal(all.getCell('A4').value,'QA001');assert.equal(all.getCell('A5').value,'QA002');assert.equal(all.getCell('A6').value,'QA003');
  assert.equal(withOT.ot,1560);
  // ExcelJS decodes the elapsed-hour format as an Excel date on reload.
  // Recover the underlying Excel serial for validation (Excel still stores
  // and sums a numeric fraction of a day).
  const asMinutes=value=>(value instanceof Date?value.getTime()/86400000+25569:value)*1440;
  assert.equal(withOT.otWork,60);assert.equal(withOT.otHoliday,1500);
  for(const [col,expected] of [['F',60],['G',1500],['H',1560]]){
   assert(Math.abs(asMinutes(all.getCell(col+'4').value)-expected)<0.001);
   assert.equal(all.getCell(col+'4').numFmt,'[h]" ชม. "mm" นาที"');
   assert.equal(asMinutes(all.getCell(col+'5').value),0);
   assert.equal(all.getCell(col+'6').value,'—');
  }
  assert.equal(all.getCell('F4').font.color.argb,'FF432600');
  assert.equal(all.getCell('G4').font.color.argb,'FFFFFFFF');
  assert.equal(all.getCell('F3').fill.fgColor.argb,'FFFFC107');
  assert.equal(all.getCell('F4').fill.fgColor.argb,'FFFFC107');
  assert.equal(all.getCell('F3').font.color.argb,'FF432600');
  assert.equal(all.getCell('G3').fill.fgColor.argb,'FF087F45');
  assert.equal(all.getCell('G4').fill.fgColor.argb,'FF087F45');
  assert.equal(all.getCell('G3').font.color.argb,'FFFFFFFF');
  assert.equal(all.getCell('E3').fill.fgColor.argb,'FFC62828');
  assert.equal(all.getCell('E4').value,2);
  assert.equal(all.getCell('E4').fill.fgColor.argb,'FFC62828');
  assert.equal(all.getCell('E4').font.color.argb,'FFFFFFFF');
  assert.deepEqual([all.getCell('C4').value,all.getCell('D4').value,all.getCell('E4').value,all.getCell('I4').value,all.getCell('J4').value],[withOT.worked,withOT.absent,withOT.late,withOT.leave,withOT.incomplete]);
  assert.equal(all.getCell('C6').value,'—');
  assert(all.autoFilter);assert.equal(all.pageSetup.orientation,'landscape');assert.equal(all.pageSetup.fitToWidth,1);
  assert.equal(book.worksheets[1].getCell('A8').value,'วันที่');
  assert.equal(book.worksheets[1].pageSetup.paperSize,9);
  const detail=book.worksheets[1],totalRow=withOT.rows.length+11;
  for(const [offset,label,value,color] of [[4,'OT วันธรรมดา','1 ชม.','FF432600'],[5,'OT วันหยุด','25 ชม.','FFFFFFFF'],[6,'OT รวม','26 ชม.','FF0F172A']]){
   assert.equal(detail.getCell(totalRow+offset,6).value,label);
   assert.equal(detail.getCell(totalRow+offset,7).value,value);
   assert.equal(detail.getCell(totalRow+offset,7).font.color.argb,color);
  }
  for(const [date,color,bg] of [['2026-12-05','FFFFFFFF','FF087F45'],['2026-12-06','FFFFFFFF','FF087F45'],['2026-12-07','FF432600','FFFFC107']]){
   const n=withOT.rows.findIndex(r=>r.date===date)+9;
   assert.equal(detail.getCell(n,7).font.color.argb,color);
   assert.equal(detail.getCell(n,2).font.color.argb,color);
   assert.equal(detail.getCell(n,2).fill.fgColor.argb,bg);
   assert.equal(detail.getCell(n,7).fill.fgColor.argb,bg);
  }
  for(const [date,label] of [['2026-12-08','สาย'],['2026-12-09','สาย + OT']]){
   const n=withOT.rows.findIndex(r=>r.date===date)+9;
   assert.equal(detail.getCell(n,2).value,label);
   assert.equal(detail.getCell(n,2).fill.fgColor.argb,'FFC62828');
   assert.equal(detail.getCell(n,2).font.color.argb,'FFFFFFFF');
   if(label==='สาย + OT')assert.equal(detail.getCell(n,7).fill.fgColor.argb,'FFFFC107');
  }
  assert.equal(detail.getCell(totalRow+3,7).fill.fgColor.argb,'FFC62828');
  assert.equal(detail.getCell(totalRow+4,7).fill.fgColor.argb,'FFFFC107');
  assert.equal(detail.getCell(totalRow+5,7).fill.fgColor.argb,'FF087F45');
  assert.equal(detail.getCell(9,7).value,'—');
  assert.equal(detail.getCell(9,7).font.color.argb,'FF0F172A');
  assert(filename.endsWith('.xlsx'));
  await mod.exports.exportAttendanceReport(employee,'2026-12',withOT.rows,leaves,true);
  book=await read();
  assert.equal(book.worksheets.length,3);
  assert.equal(book.worksheets[0].views[0].showGridLines,false);
  assert.equal(book.getWorksheet('สรุป').getCell('A3').value,'ช่วง');
  assert.deepEqual([book.getWorksheet('สรุป').getCell('G5').value,book.getWorksheet('สรุป').getCell('H5').value,book.getWorksheet('สรุป').getCell('I5').value],[60,1500,1560]);
  assert.equal(book.getWorksheet('สรุป').getCell('G5').font.color.argb,'FF432600');
  assert.equal(book.getWorksheet('สรุป').getCell('H5').font.color.argb,'FFFFFFFF');
  for(const [col,bg] of [['E','FFC62828'],['F','FFC62828'],['G','FFFFC107'],['H','FF087F45']]){
   assert.equal(book.getWorksheet('สรุป').getCell(col+'3').fill.fgColor.argb,bg);
   assert.equal(book.getWorksheet('สรุป').getCell(col+'5').fill.fgColor.argb,bg);
  }
  assert.equal(book.worksheets[0].getCell(totalRow+4,7).value,'1 ชม.');
  assert.equal(book.worksheets[0].getCell(totalRow+5,7).value,'25 ชม.');
  assert.equal(book.worksheets[0].getCell(totalRow+6,7).value,'26 ชม.');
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
