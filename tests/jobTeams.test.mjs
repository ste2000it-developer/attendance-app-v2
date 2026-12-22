import test from 'node:test';import assert from 'node:assert/strict';import jt from '../functions/job-teams.js';
const date='2026-12-18';
test('roster eligibility and leave/conflict only disclose availability',()=>{assert(jt.eligible({active:true,role:'employee',workPattern:'field',code:'A001'}));assert(!jt.eligible({active:true,role:'admin',workPattern:'field',code:'A001'}));assert(!jt.eligible({active:true,role:'employee',workPattern:'office',code:'A001'}));assert.deepEqual(jt.warnings('u',date,'j',[{employeeId:'u',date,jobId:'j',status:'assigned'},{employeeId:'u',date,status:'assigned'}],[{employeeId:'u',startDate:date,endDate:date,status:'approved',portion:'morning',reason:'private'}]),['ติดงานอื่นในวันเดียวกัน','ลาช่วงเช้า']);});
test('midnight range, clipped daily details and status',()=>{const start=jt.dayStart(date)+20*3600000,end=jt.dayStart(date)+jt.DAY;const job={startsAt:{toMillis:()=>start},endsAt:{toMillis:()=>end},project:'P',location:'L',details:'D'};assert(jt.onDay(job,date));assert(!jt.onDay(job,'2026-12-19'));assert.match(jt.assignmentDetails(job,date),/^20:00 – 24:00/);assert.equal(jt.nextStatus('unassigned',1),'assigned');assert.equal(jt.nextStatus('assigned',0),'unassigned');assert.equal(jt.nextStatus('in_progress',0),'in_progress');});
test('server validates schedule inputs',()=>{const start=jt.dayStart(date);const fields={title:'งาน',project:'',location:'',details:'',startsAt:start,endsAt:start+3600000,status:'assigned'};assert.equal(jt.validateFields(fields).title,'งาน');assert.throws(()=>jt.validateFields({...fields,endsAt:start}));assert.throws(()=>jt.validateFields({...fields,title:' '}));assert.throws(()=>jt.dayStart('2026-02-30'));});

test('daily overview returns only staffing data and keeps days separate',()=>{
 const base={role:'employee',active:true,workPattern:'field',firstName:'A',lastName:'B',code:'QA'};
 const people=[{...base,id:'a',email:'private@invalid'},{...base,id:'b',code:'QB'},{...base,id:'c',code:'QC',active:false},{...base,id:'d',code:'QD',workPattern:'office'}];
 const assignments=[{employeeId:'a',date,jobId:'j1',title:'one',status:'assigned'},{employeeId:'a',date:'2026-12-19',jobId:'j2',title:'tomorrow',status:'assigned'},{employeeId:'c',date,jobId:'j1',title:'one',status:'assigned'},{employeeId:'b',date,jobId:'j3',title:'cancelled',status:'cancelled'}];
 const leaves=[{employeeId:'b',startDate:date,endDate:date,status:'approved',portion:'morning',reason:'SECRET',attachmentName:'private.pdf'}];
 const result=jt.dayOverview(date,people,assignments,leaves);
 assert.equal(result.people.length,2);assert.equal(result.people[0].jobs.length,1);assert.equal(result.people[1].leave,'morning');assert.equal(result.teams.length,2);assert.equal(result.teams[1].available,false);assert(!JSON.stringify(result).includes('SECRET'));assert(!JSON.stringify(result).includes('private'));assert(!JSON.stringify(result).includes('tomorrow'));
});

test('calendar creation includes all eligible employee accounts and checks each date without leaking leave reasons',()=>{const start=jt.dayStart(date)+20*3600000;assert.deepEqual(jt.creationDates({startsAt:start,endsAt:jt.dayStart(date)+jt.DAY}),[date]);assert.deepEqual(jt.creationDates({startsAt:start,endsAt:jt.dayStart(date)+jt.DAY+60000}),[date,'2026-12-19']);const person={id:'office',active:true,role:'employee',workPattern:'office',code:'QA01',firstName:'Office'};const result=jt.creationRoster([date,'2026-12-19'],[person,{...person,id:'admin',role:'admin'}],[{employeeId:'office',date:'2026-12-19',status:'assigned',title:'manual'}],[{employeeId:'office',status:'approved',startDate:date,endDate:date,portion:'full',reason:'secret'}]);assert.equal(result.length,1);assert.equal(result[0].conflictDays,2);assert.deepEqual(result[0].warnings,['ลาเต็มวัน','ติดงานอื่นในวันเดียวกัน']);assert(!JSON.stringify(result).includes('secret'));});

test('server accepts only job palette colors, preserving compatibility with old requests',()=>{const start=jt.dayStart(date),fields={title:'งาน',project:'',location:'',details:'',startsAt:start,endsAt:start+3600000,status:'unassigned'};assert.equal(jt.validateFields(fields).color,undefined);for(const color of ['blue','green','amber','orange','purple','teal'])assert.equal(jt.validateFields({...fields,color}).color,color);for(const color of ['red','#dc2626',null,'unknown'])assert.throws(()=>jt.validateFields({...fields,color}));});

test('24–26 December daytime shifts do not conflict with dinner at 18:00',()=>{
 const dates=jt.datesBetween('2026-12-24','2026-12-26'),at=(d,t)=>Date.parse(d+'T'+t+':00+07:00');
 const dayJob={startsAt:at(dates[0],'08:00'),endsAt:at(dates[2],'17:00')};
 const dinner={startsAt:at(dates[2],'18:00'),endsAt:at(dates[2],'22:00')};
 const employee={id:'u',active:true,role:'employee',workPattern:'field',code:'QA01'};
 const work=dates.map(date=>({employeeId:'u',date,jobId:'day',status:'assigned',details:'legacy 00:00 – 24:00'}));
 const jobs=new Map([['day',{...dayJob,startsAt:{toMillis:()=>dayJob.startsAt},endsAt:{toMillis:()=>dayJob.endsAt}}]]);
 for(const date of dates)assert.equal(jt.assignmentDetails(dayJob,date),'08:00 – 17:00');
 assert.deepEqual(jt.creationRoster([dates[2]],[employee],work,[],dinner,jobs)[0].warnings,[]);
 assert.deepEqual(jt.warnings('u',dates[2],null,work,[],dinner,jobs),[]);
 for(const date of dates){
  const atEnd={startsAt:at(date,'17:00'),endsAt:at(date,'18:00')};
  assert.deepEqual(jt.warnings('u',date,'new',work,[],atEnd,jobs),[]);
  assert.equal(jt.warnings('u',date,'new',work,[],{...atEnd,startsAt:at(date,'16:59')},jobs).length,1);
  assert.deepEqual(jt.warnings('u',date,'day',work,[],dayJob,jobs),[]);
 }
 // Moving dinner earlier must detect a new collision on the retained date.
 const before=jt.conflictingAssignments('u',dates[2],'dinner',work,dinner,jobs);
 const after=jt.conflictingAssignments('u',dates[2],'dinner',work,{...dinner,startsAt:at(dates[2],'16:00')},jobs);
 assert.equal(before.length,0);assert.equal(after.length,1);
 // Manual/unknown assignment times and approved leave retain their warnings.
 assert.equal(jt.warnings('u',dates[2],null,work,[],dinner,new Map()).length,1);
 assert.deepEqual(jt.warnings('u',dates[2],null,work,[{employeeId:'u',status:'approved',startDate:dates[2],endDate:dates[2],portion:'full'}],dinner,jobs),['ลาเต็มวัน']);
});
test('overnight collision is checked on both touched dates',()=>{
 const at=(d,t)=>Date.parse(d+'T'+t+':00+07:00');
 const date='2026-12-26',next='2026-12-27';
 const night={startsAt:at(date,'20:00'),endsAt:at(next,'02:00')};
 const work=[date,next].map(date=>({employeeId:'u',date,jobId:'night',status:'assigned'}));
 const jobs=new Map([['night',night]]);
 assert.equal(jt.assignmentDetails(night,date),'20:00 – 24:00');
 assert.equal(jt.assignmentDetails(night,next),'00:00 – 02:00');
 assert.equal(jt.warnings('u',date,null,work,[],{startsAt:at(date,'19:00'),endsAt:at(date,'20:30')},jobs).length,1);
 assert.equal(jt.warnings('u',next,null,work,[],{startsAt:at(next,'01:00'),endsAt:at(next,'03:00')},jobs).length,1);
 assert.deepEqual(jt.warnings('u',next,null,work,[],{startsAt:at(next,'02:00'),endsAt:at(next,'08:00')},jobs),[]);
});
