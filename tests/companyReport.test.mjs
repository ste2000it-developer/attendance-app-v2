import test from 'node:test';import assert from 'node:assert/strict';
import {summarizeAttendanceCycle,bangkokInstant} from '../src/domain/attendanceRules.ts';
const e={id:'e',code:'01',firstName:'A',lastName:'B',department:'',position:'',startDate:'2026-11-25',workPattern:'office',active:true};
const row=(date,checkIn,checkOut,extra={})=>({id:date,employeeId:'e',date,checkIn:new Date(bangkokInstant(date,checkIn)).toISOString(),checkOut:checkOut?new Date(bangkokInstant(date,checkOut)).toISOString():null,...extra});
test('company summary splits workday and holiday OT and counts complete historical backfills without approval',()=>{
 const s=summarizeAttendanceCycle(e,2026,12,[row('2026-11-25','08:00','21:00'),row('2026-11-29','08:00','10:00'),row('2026-11-30','08:00','22:00',{manualIn:true}),row('2026-12-01','08:00',null,{manualIn:true})],[],new Set(),new Set([2026]),'2026-12-02');
 assert.equal(s.otWork,300);assert.equal(s.otHoliday,120);assert.equal(s.ot,420);assert.equal(s.incomplete,1);assert(!("pending" in s));assert(!("review" in s));assert.equal(s.worked,4);
});
test('company and individual rows use identical holiday OT windows and exclude early time',()=>{
 const s=summarizeAttendanceCycle(e,2026,12,[row('2026-12-05','07:50','18:33'),row('2026-12-06','07:00','22:00'),row('2026-12-07','06:00','20:00')],[],new Set(['2026-12-05']),new Set([2026]),'2026-12-10');
 assert.equal(s.rows.find(r=>r.date==='2026-12-05').ot,480);
 assert.equal(s.rows.find(r=>r.date==='2026-12-06').ot,660);
 assert.equal(s.rows.find(r=>r.date==='2026-12-07').ot,60);
 assert.equal(s.otHoliday,1140);assert.equal(s.otWork,60);assert.equal(s.ot,1200);
});
test('unknown holiday calendar and inactive employees do not imply absence',()=>{
 const missing=summarizeAttendanceCycle(e,2026,12,[],[],new Set(),new Set(),'2026-12-02');assert.equal(missing.absent,null);assert.equal(missing.ot,null);
 const inactive=summarizeAttendanceCycle({...e,active:false},2026,12,[],[],new Set(),new Set([2026]),'2026-12-02');assert.equal(inactive.absent,null);
});
test('cross-midnight OT belongs to starting date and 25th starts next cycle',()=>{
 const records=[row('2026-12-25','08:00',null,{checkOut:new Date(bangkokInstant('2026-12-25','02:00',true)).toISOString()})];
 const s=summarizeAttendanceCycle(e,2027,1,records,[],new Set(),new Set([2026,2027]),'2026-12-26');
 assert.equal(s.otWork,420);assert.equal(s.otHoliday,0);assert.equal(s.worked,1);assert.equal(s.rows[0].date,'2026-12-25');
});

test('reports aggregate lateness beyond 08:05 only for both work patterns',()=>{
 const records=[row('2026-11-25','08:05','17:00'),row('2026-11-26','08:06','17:00'),row('2026-11-27','08:15','17:00'),row('2026-11-30','08:30','17:00',{lateExemptionReason:'HR approved'})];
 for(const workPattern of ['office','field']){
  const s=summarizeAttendanceCycle({...e,workPattern},2026,12,records,[],new Set(),new Set([2026]),'2026-12-02');
  assert.equal(s.late,2);assert.equal(s.lateMinutes,11);assert.equal(s.ot,0);
  for(const [date,late] of [['2026-11-25',0],['2026-11-26',1],['2026-11-27',10],['2026-11-30',0]])assert.equal(s.rows.find(r=>r.date===date).late,late);
 }
});
