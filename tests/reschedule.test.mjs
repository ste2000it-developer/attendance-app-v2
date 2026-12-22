import test from 'node:test';
import assert from 'node:assert/strict';
import {planTeam} from '../functions/reschedule.mjs';
import jt from '../functions/job-teams.js';
const [a,b,c,d]=jt.datesBetween('2026-12-23','2026-12-26');
const member=(date,employeeId='u')=>({date,employeeId});
test('overlapping shift preserves daily rotation without duplicating people',()=>{
 assert.deepEqual(planTeam([a,b,c],[b,c,d],[member(a),member(b,'v'),member(c)]),[member(b),member(c,'v'),member(d)]);
});
test('extend a uniform team through 26 December and trim removed dates',()=>{
 const team=planTeam([b,c],[b,c,d],[member(b),member(c)]);
 assert.deepEqual(team,[member(b),member(c),member(d)]);
 assert.deepEqual(planTeam([b,c,d],[c],team),[member(c)]);
 assert.throws(()=>planTeam([b],[b,c],[member(b)],1),/เกิน/);
});
test('varying teams never fill extra days automatically',()=>{
 const team=[member(b),member(c,'v')];
 assert.deepEqual(planTeam([b,c],[b,c,d],team),team);
 assert.throws(()=>planTeam([b,c],[d],team),/ไม่มีทีม/);
});
test('midnight end excluded, time changes keep team and own job is ignored',()=>{
 const days=jt.creationDates({startsAt:jt.dayStart(b)+3600000,endsAt:jt.dayStart(d)});
 assert.deepEqual(planTeam([b,c],days,[member(b)]),[member(b)]);
 const row={...member(b),jobId:'same',status:'assigned'};
 assert.deepEqual(jt.warnings('u',b,'same',[row],[]),[]);
 assert.equal(jt.warnings('u',b,'same',[{...row,jobId:'other'}],[]).length,1);
});
