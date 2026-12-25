import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyAttendanceStatus,bangkokInstant} from '../src/domain/attendanceRules.ts';
const date='2026-12-17',e={id:'1',code:'1',firstName:'A',lastName:'B',department:'',position:'',startDate:'2026-01-01',workPattern:'office',active:true}, h=new Set(),years=new Set([2026]);
const iso=(d,t)=>new Date(bangkokInstant(d,t)).toISOString();
const row={id:date,employeeId:e.id,date,checkIn:iso(date,'08:01'),checkOut:null};
const status=(records=[],open,leaves=[],now='10:00',holidays=h,synced=years)=>dailyAttendanceStatus(e,date,records,open,leaves,holidays,synced,bangkokInstant(date,now));
test('daily waiting is not absence; before start is scheduled',()=>{assert.equal(status().status,'waiting');assert.equal(status([],undefined,[],'07:00').status,'scheduled');});
test('open regular shift, late and OT from 19:00',()=>{assert.equal(status([row],date).late,0);assert.equal(status([{...row,checkIn:iso(date,'08:05')}],date).late,0);assert.equal(status([{...row,checkIn:iso(date,'08:06')}],date).late,1);assert.equal(status([row],date,[],'18:00').status,'checkout');assert.equal(status([row],date,[],'19:00').status,'ot');});
test('overnight open shift continues without automatic clock-out',()=>{const yesterday='2026-12-16';const old={...row,date:yesterday,checkIn:iso(yesterday,'08:00')};const v=status([old],yesterday);assert.equal(v.ot,true);assert.equal(v.incomplete,true);assert.equal(v.record.date,yesterday);});
test('unknown calendar is not assumed to be a workday',()=>{assert.equal(status([],undefined,[],'10:00',h,new Set()).status,'unknown');assert.equal(status([row],date,[],'20:00',h,new Set()).ot,false);});
test('approved full-day leave, holiday OT and pending leave',()=>{const l={employeeId:'1',startDate:date,endDate:date,portion:'full',status:'approved',type:'ลาป่วย'};assert.equal(status([],undefined,[l]).status,'leave');assert.equal(status([],undefined,[{...l,status:'pending'}]).status,'waiting');assert.equal(status([row],date,[],'10:00',new Set([date])).ot,true);});
test('holiday live OT status pauses before 08:00, during lunch and between 17:00 and 19:00',()=>{
 const early={...row,checkIn:iso(date,'06:30')},holiday=new Set([date]);
 for(const [clock,ot] of [['07:59',false],['08:00',true],['11:59',true],['12:00',false],['12:59',false],['13:00',true],['16:59',true],['17:00',false],['18:59',false],['19:00',true],['23:00',true]])assert.equal(status([early],date,[],clock,holiday).ot,ot,clock);
});
