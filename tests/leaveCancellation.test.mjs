import test from 'node:test';
import assert from 'node:assert/strict';
import {canCancelLeave,LEAVE_STATUS_LABELS,reportMonth,summarizeAttendanceCycle,dailyAttendanceStatus,bangkokInstant} from '../src/domain/attendanceRules.ts';
const e={id:'e',code:'01',firstName:'A',lastName:'B',department:'',position:'',workPattern:'office',startDate:'2026-01-01',active:true};
const date='2026-12-07',today='2026-12-08',years=new Set([2026]),holidays=new Set();
const leave={employeeId:e.id,type:'ลาป่วย',startDate:date,endDate:date,portion:'full',status:'approved'};
test('only active pending or approved leave requests may be cancelled',()=>{
 for(const status of ['pending','approved'])assert(canCancelLeave(status));
 for(const status of ['rejected','cancelled'])assert(!canCancelLeave(status));
 assert.equal(LEAVE_STATUS_LABELS.cancelled,'ยกเลิกแล้ว');
});
test('cancelled leave is retained in history but no longer counted as leave, including half-day',()=>{
 for(const portion of ['full','morning','afternoon']){
  const approved={...leave,portion};
  const cancelled={...approved,status:'cancelled'};
  const row=(l,records=[])=>reportMonth(e,2026,12,records,[l],holidays,years,today).find(r=>r.date===date);
  assert.equal(row(approved).leave,portion==='full'?1:.5);
  assert.equal(row(cancelled).leave,0);assert.equal(row(cancelled).status,'ขาด');assert.equal(row(cancelled).absent,1);
  const punch={id:date,employeeId:e.id,date,checkIn:new Date(bangkokInstant(date,'08:10')).toISOString(),checkOut:new Date(bangkokInstant(date,'17:00')).toISOString()};
  assert.equal(row(cancelled,[punch]).late,5);assert.equal(row(cancelled,[punch]).absent,0);
  const sum=summarizeAttendanceCycle(e,2026,12,[punch],[cancelled],holidays,years,today);
  assert.equal(sum.leave,0);
  const daily=dailyAttendanceStatus(e,date,[],undefined,[cancelled],holidays,years,bangkokInstant(date,'09:00'));
  assert.equal(daily.status,'waiting');assert.equal(daily.leave,false);
 }
});
