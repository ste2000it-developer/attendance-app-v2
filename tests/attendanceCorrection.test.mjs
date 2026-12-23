import test from 'node:test';import assert from 'node:assert/strict';
import {prepareAttendanceCorrection,bangkokInstant,overtimeMinutes,latenessMinutes,effectiveShift} from '../src/domain/attendanceRules.ts';
const d='2026-12-16',now=bangkokInstant('2026-12-17','14:00');
const old={checkIn:'2026-12-16T02:00:21.123Z',checkOut:'2026-12-16T14:30:48.456Z'};
test('correct only the changed time and preserve the other exact instant',()=>{const c=prepareAttendanceCorrection(d,old,'08:00',d,'21:30','ตรวจแล้ว',now);assert.equal(c.checkIn,'2026-12-16T01:00:00.000Z');assert.equal(c.checkOut,old.checkOut);assert.equal(c.changedIn,true);assert.equal(c.changedOut,false);assert.equal(latenessMinutes(c.checkIn,effectiveShift(d,'office',new Set())),0);});
test('correct missing time and preserve cross-midnight OT',()=>{const c=prepareAttendanceCorrection(d,{checkIn:old.checkIn,checkOut:null},'09:00','2026-12-17','02:00','ลืมตอกออก',now);assert.equal(c.changedOut,true);assert.equal(overtimeMinutes({date:d,checkIn:c.checkIn,checkOut:c.checkOut,manualIn:true,hrReviewed:true},false),420);});
test('reject future time, reversed pairs, unchanged timestamps and missing reasons',()=>{assert.throws(()=>prepareAttendanceCorrection(d,old,'09:00',d,'08:00','x',now));assert.throws(()=>prepareAttendanceCorrection(d,old,'09:00','2026-12-18','08:00','x',now));assert.throws(()=>prepareAttendanceCorrection(d,old,'09:00',d,'21:30','x',now));assert.throws(()=>prepareAttendanceCorrection(d,old,'08:00',d,'21:30','  ',now));});
test('can create a complete historical correction',()=>{const c=prepareAttendanceCorrection(d,null,'08:00',d,'17:00','ลืมตอกทั้งคู่',now);assert.equal(c.changedIn,true);assert.equal(c.changedOut,true);});

import {prepareAttendanceAddition,hrAttendanceStateAction} from '../src/domain/attendanceRules.ts';
import {prepareAttendanceRemoval,reportMonth,reportTotals,dailyAttendanceStatus} from '../src/domain/attendanceRules.ts';
test('HR adds only check-in for today and opens a shift for normal employee checkout',()=>{
 const today='2026-12-17';
 const a=prepareAttendanceAddition(today,null,'08:00',today,'','ลืมตอกเข้า',now);
 assert.equal(a.checkIn,'2026-12-17T01:00:00.000Z');assert.equal(a.checkOut,null);
 assert.equal(a.changedIn,true);assert.equal(a.changedOut,false);
 assert.equal(hrAttendanceStateAction(today,today,undefined,a),'open');
 assert.equal(hrAttendanceStateAction(today,today,{date:d,open:false},a),'open');
 assert.throws(()=>hrAttendanceStateAction(today,today,{date:d,open:true},a));
});
test('HR adds missing checkout without changing GPS time, closes that shift, calculates OT',()=>{
 const a=prepareAttendanceAddition(d,{checkIn:old.checkIn,checkOut:null},'01:00',d,'21:30','ลืมตอกออก',now);
 assert.equal(a.checkIn,old.checkIn);assert.equal(a.changedIn,false);assert.equal(a.changedOut,true);
 assert.equal(hrAttendanceStateAction(d,'2026-12-17',{date:d,open:true},a),'close');
 assert.equal(overtimeMinutes({date:d,checkIn:a.checkIn,checkOut:a.checkOut,hrReviewed:true},false),150);
 assert.equal(hrAttendanceStateAction(d,'2026-12-17',{date:'2026-12-17',open:true},a),'none');
});
test('HR can add historical time independently, including an overnight checkout',()=>{
 const a=prepareAttendanceAddition(d,null,'','2026-12-17','00:00','ลืมตอกออก',now);
 assert.equal(a.checkIn,null);assert.equal(a.checkOut,'2026-12-16T17:00:00.000Z');
 assert.equal(hrAttendanceStateAction(d,'2026-12-17',undefined,a),'none');
 const b=prepareAttendanceAddition(d,a,'08:00',d,'02:00','เติมเวลาเข้า',now);
 assert.equal(b.checkOut,a.checkOut);assert.equal(b.changedOut,false);
 assert.equal(b.checkIn,'2026-12-16T01:00:00.000Z');
});
test('HR adds both times today without creating an open shift',()=>{
 const a=prepareAttendanceAddition('2026-12-17',null,'08:00','2026-12-17','12:00','ลืมตอก',now);
 assert.equal(hrAttendanceStateAction('2026-12-17','2026-12-17',undefined,a),'none');
 assert.throws(()=>hrAttendanceStateAction('2026-12-17','2026-12-17',{date:d,open:true},a));
});
test('HR additions reject future, empty, duplicate, reversed or unrelated checkout dates',()=>{
 assert.throws(()=>prepareAttendanceAddition(d,null,'',d,'','เหตุผล',now));
 assert.throws(()=>prepareAttendanceAddition(d,old,'01:00',d,'21:30','เหตุผล',now));
 assert.throws(()=>prepareAttendanceAddition(d,null,'17:00',d,'08:00','เหตุผล',now));
 assert.throws(()=>prepareAttendanceAddition('2026-12-17',null,'17:00','2026-12-17','','เหตุผล',now));
 assert.throws(()=>prepareAttendanceAddition(d,null,'','2026-12-15','08:00','เหตุผล',now));
 assert.throws(()=>prepareAttendanceAddition('2026-12-14',null,'','2026-12-16','08:00','เหตุผล',now));
 assert.throws(()=>prepareAttendanceAddition(d,null,'08:00',d,'','  ',now));
});

test('HR removes only selected times and preserves the exact surviving timestamp',()=>{
 const a=prepareAttendanceRemoval(d,old,['checkIn'],' ตอกผิด ',now);
 assert.deepEqual(a,{checkIn:null,checkOut:old.checkOut,changedIn:true,changedOut:false,reason:'ตอกผิด'});
 const b=prepareAttendanceRemoval(d,old,['checkOut'],'ตอกออกผิด',now);
 assert.equal(b.checkIn,old.checkIn);assert.equal(b.checkOut,null);assert.equal(overtimeMinutes({date:d,...b},false),null);
 const c=prepareAttendanceRemoval(d,old,['checkIn','checkOut'],'ลงผิดคน',now);
 assert.equal(c.checkIn,null);assert.equal(c.checkOut,null);
 assert.throws(()=>prepareAttendanceRemoval(d,old,[],'ตอกผิด',now));
 assert.throws(()=>prepareAttendanceRemoval(d,b,['checkOut'],'ตอกผิด',now));
 assert.throws(()=>prepareAttendanceRemoval(d,old,['checkIn'],'  ',now));
 assert.throws(()=>prepareAttendanceRemoval('2026-12-18',old,['checkIn'],'ตอกผิด',now));
});
test('removing punch times closes a matching open shift or reopens today only',()=>{
 const today='2026-12-17', inOnly={checkIn:old.checkIn,checkOut:null},blank={checkIn:null,checkOut:null},outOnly={checkIn:null,checkOut:old.checkOut};
 assert.equal(hrAttendanceStateAction(today,today,{date:today,open:true},blank,true),'close');
 assert.equal(hrAttendanceStateAction(d,today,{date:d,open:true},outOnly,true),'close');
 assert.equal(hrAttendanceStateAction(today,today,{date:today,open:false},inOnly,true),'open');
 assert.equal(hrAttendanceStateAction(d,today,{date:today,open:true},inOnly,true),'none');
 assert.equal(hrAttendanceStateAction(today,today,{date:d,open:true},blank,true),'none');
 assert.throws(()=>hrAttendanceStateAction(today,today,{date:d,open:true},inOnly,true));
});
test('a day with both timestamps cleared is absent or a regular holiday, not an incomplete record',()=>{
 const employee={id:'worker',active:true,startDate:'2020-01-01',workPattern:'office'};
 const records=[],sync=new Set([2026]),holidays=new Set(),today='2026-12-17';
 const row=reportMonth(employee,2026,12,records,[],holidays,sync,today).find(r=>r.date===d);
 assert.equal(row.status,'ขาด');assert.equal(row.ot,null);assert.equal(row.worked,0);assert.equal(reportTotals([row]).incomplete,0);
 assert.equal(dailyAttendanceStatus(employee,today,records,undefined,[],holidays,sync,now).status,'waiting');
});
