import test from 'node:test';
import assert from 'node:assert/strict';
import {JOB_COLORS,HOLIDAY_COLOR,calendarEventColor,holidayTitle,jobAssignmentDates,blankJob,calendarDays,jobDate,jobDraft,jobInstant,jobTime,jobsOnDay,monthRange,monthShift,validateJob} from '../src/domain/jobCalendar.ts';
test('monthly grid starts on Monday and contains leap day',()=>{
  const cells=calendarDays('2024-02');
  assert.equal(cells[0],'2024-01-29');
  assert.equal(cells.at(-1),'2024-03-03');
  assert.ok(cells.includes('2024-02-29'));
  assert.equal(cells.length%7,0);
  assert.equal(monthShift('2026-12',1),'2027-01');
  assert.equal(monthRange('2026-12').until,jobInstant('2027-01-01'));
});
test('Bangkok date and time round trip regardless of machine timezone',()=>{
  assert.equal(new Date(jobInstant('2026-12-17','00:00')).toISOString(),'2026-12-16T17:00:00.000Z');
  assert.equal(jobDate(jobInstant('2026-12-17','23:59')),'2026-12-17');
  assert.equal(jobTime(jobInstant('2026-12-17','23:59')),'23:59');
  assert.throws(()=>jobInstant('2026-02-29'));
});
test('jobs crossing midnight or multiple days appear on the correct dates',()=>{
  const draft={...blankJob('2026-12-17'),title:'  งานทดสอบ  ',startTime:'20:00',endDate:'2026-12-19',endTime:'00:00'};
  const job=validateJob(draft);
  assert.equal(job.title,'งานทดสอบ');
  assert.equal(jobsOnDay([job],'2026-12-17').length,1);
  assert.equal(jobsOnDay([job],'2026-12-18').length,1);
  assert.equal(jobsOnDay([job],'2026-12-19').length,0);
  assert.equal(jobDraft(job).endDate,'2026-12-19');
});
test('invalid intervals and oversized fields are rejected',()=>{
  const d={...blankJob('2026-12-17'),title:'งาน'};
  assert.throws(()=>validateJob({...d,endTime:'00:00'}));
  assert.throws(()=>validateJob({...d,endTime:d.startTime}));
  assert.throws(()=>validateJob({...d,endDate:'2028-01-01'}));
  assert.throws(()=>validateJob({...d,location:'x'.repeat(201)}));
  assert.throws(()=>validateJob({...d,title:' '}));
  assert.throws(()=>validateJob({...d,status:'unknown'}));
});

test('calendar assignment dates exclude an exact midnight end',()=>{const start=Date.parse('2026-12-18T20:00:00+07:00');const end=Date.parse('2026-12-19T00:00:00+07:00');assert.deepEqual(jobAssignmentDates(start,end),['2026-12-18']);assert.deepEqual(jobAssignmentDates(start,end+60000),['2026-12-18','2026-12-19']);});

test('holiday color is reserved and legacy jobs have a safe default',()=>{const draft={...blankJob('2026-12-18'),title:'QA'};assert.equal(validateJob({...draft,color:'purple'}).color,'purple');assert.equal(jobDraft({...validateJob(draft),color:undefined}).color,'blue');assert.throws(()=>validateJob({...draft,color:'red'}));assert.equal(calendarEventColor(true,'purple'),HOLIDAY_COLOR);assert.equal(calendarEventColor(false,'red'),JOB_COLORS.blue.hex);for(const c of Object.keys(JOB_COLORS))assert.notEqual(calendarEventColor(false,c),HOLIDAY_COLOR);assert.equal(holidayTitle('2026-12-31',{'2026-12-31':'วันสิ้นปี'}),'วันสิ้นปี');assert.equal(holidayTitle('2026-12-31',{}, {'2026-12-31':'วันสิ้นปี'}),'วันสิ้นปี');assert.match(holidayTitle('2027-01-02',{}),/ยังไม่ได้ระบุชื่อ/);});

test('yellow is removed from selection and legacy amber displays as orange',()=>{assert.equal(Object.keys(JOB_COLORS).length,5);assert.equal(Object.hasOwn(JOB_COLORS,'amber'),false);assert.equal(calendarEventColor(false,'amber'),JOB_COLORS.orange.hex);assert.equal(jobDraft({...validateJob({...blankJob('2026-12-18'),title:'QA'}),color:'amber'}).color,'orange');});

import {eventHolidays} from '../src/domain/jobCalendar.ts';
import {reportMonth} from '../src/domain/attendanceRules.ts';
import jt from '../functions/job-teams.js';
test('company outing applies to all patterns, excludes midnight end and follows edits',()=>{
 const date='2026-12-21';
 const job=jt.validateFields(validateJob({...blankJob(date),title:'Outing',holiday:true,endDate:'2026-12-23',endTime:'00:00'}));
 assert.equal(jobDraft(job).holiday,true);
 assert.throws(()=>jt.validateFields({...job,holiday:'false'}));
 const dates=new Set(eventHolidays([job]).keys());
 assert.deepEqual([...dates],[date,'2026-12-22']);
 for(const workPattern of ['field','office']){
  const rows=reportMonth({active:true,workPattern,startDate:'2026-01-01'},2026,12,[],[],dates,new Set([2026]),'2026-12-24');
  assert.equal(rows.find(r=>r.date===date).absent,0);
  assert.equal(rows.find(r=>r.date===date).status,'วันหยุด');
  assert.equal(rows.find(r=>r.date==='2026-12-23').absent,1);
 }
 assert.equal(eventHolidays([{...job,status:'cancelled'},{...job,holiday:false}]).size,0);
 assert.deepEqual([...eventHolidays([job,{...job,title:'Trip'}]).get(date)],['Outing','Trip']);
});
