import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveCompanyHolidays,companyHolidayTitles,weeklyDayOff} from '../functions/company-holidays.mjs';
import {bangkokInstant,dailyAttendanceStatus,leaveDays,reportMonth,summarizeAttendanceCycle} from '../src/domain/attendanceRules.ts';

const sat='2026-12-05',sun='2026-12-06',mon='2026-12-07',tue='2026-12-08';
const calendar=names=>({dates:Object.keys(names),names});
const names={[sat]:'วันพ่อ'};
const dateSets=maps=>({office:new Set(maps.office.keys()),field:new Set(maps.field.keys())});
const base={id:'e',code:'E1',firstName:'QA',lastName:'employee',department:'',position:'',active:true,startDate:'2026-01-01'};
const person=workPattern=>({...base,workPattern});
const synced=new Set([2025,2026,2027]);
const clock=(date,time)=>new Date(bangkokInstant(date,time)).toISOString();
const punch=(date,out='17:00')=>({id:date,date,employeeId:'e',checkIn:clock(date,'08:00'),checkOut:clock(date,out)});
const rows=(p,records=[],leaves=[])=>reportMonth(person(p),2026,12,records,leaves,dateSets(resolveCompanyHolidays([calendar(names)]))[p],synced,'2026-12-22');

test('Saturday Father’s Day is a holiday for everyone, Monday is office-only',()=>{
 const {office,field}=resolveCompanyHolidays([calendar(names)]);
 assert.equal(office.get(sat),'วันพ่อ');assert.equal(field.get(sat),'วันพ่อ');
 assert.equal(office.get(mon),'ชดเชยวันพ่อ');assert(!field.has(mon));
 assert(!office.has(tue));assert(weeklyDayOff(sun,'field'));assert(!weeklyDayOff(sat,'field'));
});
test('December cards immediately stop counting office absence on substitute Monday',()=>{
 const office=rows('office'),field=rows('field');
 for(const p of [office,field]){
  assert.equal(p.find(r=>r.date===sat).status,'วันหยุด');
  assert.equal(p.find(r=>r.date===sat).absent,0);
 }
 assert.equal(office.find(r=>r.date===mon).status,'วันหยุด');
 assert.equal(office.find(r=>r.date===mon).absent,0);
 assert.equal(field.find(r=>r.date===mon).status,'ขาด');
 assert.equal(field.find(r=>r.date===mon).absent,1);
});
test('Saturday work is holiday OT; Monday normal field hours have zero OT',()=>{
 const records=[punch(sat),punch(mon)];
 const office=rows('office',records),field=rows('field',records);
 assert.equal(field.find(r=>r.date===sat).ot,480);
 assert.equal(field.find(r=>r.date===mon).ot,0);
 assert.equal(office.find(r=>r.date===mon).ot,480);
 assert.equal(rows('field',[punch(mon,'20:00')]).find(r=>r.date===mon).ot,60);
 assert.equal(field.find(r=>r.date===sat).otKind,'holiday');
 assert.equal(rows('field',[punch(mon,'20:00')]).find(r=>r.date===mon).otKind,'work');
 assert.equal(office.find(r=>r.date===mon).otKind,'holiday');
 const sets=dateSets(resolveCompanyHolidays([calendar(names)]));
 const summary=summarizeAttendanceCycle(person('field'),2026,12,records,[],sets.field,synced,'2026-12-22');
 assert.equal(summary.otHoliday,480);assert.equal(summary.otWork,0);
});
test('holiday Monday is not leave and is not waiting for clock-in in office',()=>{
 const sets=dateSets(resolveCompanyHolidays([calendar(names)]));
 const req={employeeId:'e',type:'อื่น ๆ',startDate:mon,endDate:mon,portion:'full',status:'approved'};
 assert.equal(leaveDays(req,'office',sets.office),0);assert.equal(leaveDays(req,'field',sets.field),1);
 const now=Date.parse(clock(mon,'09:00'));
 assert.equal(dailyAttendanceStatus(person('office'),mon,[],undefined,[],sets.office,synced,now).status,'holiday');
 assert.equal(dailyAttendanceStatus(person('field'),mon,[],undefined,[],sets.field,synced,now).status,'waiting');
 assert.equal(rows('office',[],[req]).find(r=>r.date===mon).leave,0);
});
test('explicit published substitute reuses the entitlement and excludes field for Saturday',()=>{
 for(const title of ['ชดเชยวันพ่อ','วันหยุดชดเชยวันพ่อ','วันพ่อ (ชดเชย)','วันหยุดชดเชย']){
  const {office,field}=resolveCompanyHolidays([calendar({...names,[mon]:title})]);
  assert.equal(office.get(mon),title);assert(!office.has(tue));assert(!field.has(mon));
 }
});
test('Sunday holiday has a replacement for both and does not duplicate a named substitute',()=>{
 const sunday=calendar({[sun]:'วันสำคัญ'});
 const automatic=resolveCompanyHolidays([sunday]);
 assert.equal(automatic.office.get(mon),'ชดเชยวันสำคัญ');assert.equal(automatic.field.get(mon),'ชดเชยวันสำคัญ');
 const explicit=resolveCompanyHolidays([calendar({...sunday.names,[mon]:'ชดเชยวันสำคัญ'})]);
 assert.deepEqual([...explicit.office],[...automatic.office]);assert.deepEqual([...explicit.field],[...automatic.field]);
});
test('separate weekend holidays skip occupied dates, preserving approved ordinary holidays',()=>{
 const result=resolveCompanyHolidays([calendar({[sat]:'วัน A',[sun]:'วัน B',[mon]:'วัน C'})]);
 assert.equal(result.office.get(tue),'ชดเชยวัน A');
 assert.equal(result.office.get('2026-12-09'),'ชดเชยวัน B');
 assert.equal(result.field.get(tue),'ชดเชยวัน B');assert(!result.field.has('2026-12-09'));
 assert.equal(result.field.get(mon),'วัน C');
});
test('replacement can cross years and avoids January holiday',()=>{
 const result=resolveCompanyHolidays([calendar({'2028-12-31':'วันสิ้นปี'}),calendar({'2029-01-01':'วันขึ้นปีใหม่'})]);
 for(const map of Object.values(result))assert.equal(map.get('2029-01-02'),'ชดเชยวันสิ้นปี');
});
test('unlinked published substitutes remain company holidays; legacy names fall back without inventing unsaved dates',()=>{
 const missingSource=resolveCompanyHolidays([calendar({'2026-06-01':'ชดเชยวันวิสาขบูชา'})]);
 assert(missingSource.office.has('2026-06-01'));assert(missingSource.field.has('2026-06-01'));
 assert.deepEqual([...companyHolidayTitles([{dates:[sat,'2026-02-30',42]}])],[[sat,'วันพ่อ']]);
 assert(!resolveCompanyHolidays([]).office.size);
});

test('legacy unnamed, duplicate and official Father’s Day substitute titles cannot grant field two holiday OT days',()=>{
 const versions=[
  {dates:[sat,mon]},
  calendar({[sat]:'วันพ่อ',[mon]:'วันพ่อ'}),
  calendar({[sat]:'วันพ่อ',[mon]:'วันพ่อแห่งชาติ (หยุดชดเชย)'}),
  calendar({[sat]:'วันพ่อ',[mon]:'วันหยุดชดเชยวันคล้ายวันพระบรมราชสมภพ ร.๙'}),
  calendar({[sat]:'วันพ่อ',[mon]:'วันหยุดชดเชยวันเสาร์'}),
 ];
 for(const source of versions){
  const result=resolveCompanyHolidays([source]);
  assert(result.field.has(sat));assert(!result.field.has(mon));assert(result.office.has(mon));assert(!result.office.has(tue));
  const sets=dateSets(result),records=[punch(sat),punch(mon)];
  const summary=summarizeAttendanceCycle(person('field'),2026,12,records,[],sets.field,synced,'2026-12-22');
  assert.equal(summary.otHoliday,480);
  assert.equal(summary.otWork,0);
  const field=reportMonth(person('field'),2026,12,[punch(sat),punch(mon,'20:00')],[],sets.field,synced,'2026-12-22');
  assert.equal(field.find(r=>r.date===mon).ot,60);
 }
});
test('duplicate substitute recorded as a holiday job must not bypass the group rule',()=>{
 const events=new Map([[mon,new Set(['ชดเชยวันพ่อแห่งชาติ'])]]);
 for(const raw of [calendar(names),calendar({...names,[mon]:'ชดเชยวันพ่อ'})]){
  const maps=resolveCompanyHolidays([raw],events);
  assert(maps.field.has(sat));assert(!maps.field.has(mon));assert(maps.office.has(mon));assert(!maps.office.has(tue));
  const summary=summarizeAttendanceCycle(person('field'),2026,12,[punch(sat),punch(mon)],[],new Set(maps.field.keys()),synced,'2026-12-22');
  assert.equal(summary.otHoliday,480);
  assert.equal(summary.otWork,0);
 }
 const bothJobs=new Map([[sat,new Set(['วันพ่อ'])],[mon,new Set(['ชดเชยวันพ่อ'])]]);
 const jobsOnly=resolveCompanyHolidays([],bothJobs);
 assert(jobsOnly.field.has(sat));assert(!jobsOnly.field.has(mon));assert(jobsOnly.office.has(mon));
});
test('a genuine outing stays a holiday for everyone and does not create its own substitute',()=>{
 const raw=calendar(names);
 const maps=resolveCompanyHolidays([raw],new Map([[mon,new Set(['ชดเชยวันพ่อ','Outing บริษัท'])]]));
 assert.equal(maps.field.get(mon),'Outing บริษัท');assert(maps.office.has(mon));
 const outing=resolveCompanyHolidays([],new Map([[sat,new Set(['Outing บริษัท'])]]));
 assert(outing.field.has(sat));assert(outing.office.has(sat));assert(!outing.office.has(mon));
 const sunday=resolveCompanyHolidays([calendar({[sun]:'วันสำคัญ'})],new Map([[mon,new Set(['วันสำคัญ (หยุดชดเชย)'])]]));
 assert(sunday.office.has(mon));assert(sunday.field.has(mon));assert(!sunday.office.has(tue));assert(!sunday.field.has(tue));
});
