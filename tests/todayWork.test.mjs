import test from 'node:test';
import assert from 'node:assert/strict';
import {todayWorkDetails} from '../src/domain/todayWork.ts';
const row={id:'a',jobId:'j',employeeId:'e',date:'2026-12-18',title:'old title',details:'legacy details',status:'assigned'};
const job={id:'j',title:'งานใหม่',project:'โครงการ',location:'สถานที่',details:'ก'.repeat(2000),startsAt:Date.parse('2026-12-18T08:00:00+07:00'),endsAt:Date.parse('2026-12-18T17:00:00+07:00'),status:'assigned',revision:'r'};
test('full job fields and untruncated description are shown',()=>{
 const d=todayWorkDetails(row,job);
 assert.deepEqual(d,{title:job.title,time:'08:00 – 17:00 น.',project:job.project,location:job.location,details:job.details,range:''});
});
test('manual or missing job falls back to own assignment; overnight range stays correct',()=>{
 assert.equal(todayWorkDetails(row).details,'legacy details');
 assert.equal(todayWorkDetails(row,{...job,id:'other'}).title,'old title');
 const d=todayWorkDetails(row,{...job,endsAt:Date.parse('2026-12-19T02:00:00+07:00')});
 assert.equal(d.time,'08:00 – 24:00 น.');
 assert.match(d.range,/19\/12\/2026 02:00/);
});
