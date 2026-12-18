import test from 'node:test';import assert from 'node:assert/strict';import {bulkTimeCandidates,canApproveTime,sameReviewTime} from '../src/domain/bulkTimeReview.ts';
const base={id:'2026-12-18',date:'2026-12-18',employeeId:'a',checkIn:'2026-12-18T01:00:00Z',checkOut:'2026-12-18T10:00:00Z',manualIn:true};
const now=Date.parse('2026-12-19T00:00:00Z');
test('only complete manual unreviewed records in selected cycle, unique by person/date',()=>{
 const rows=[base,base,{...base,employeeId:'b',manualIn:false,manualOut:true},{...base,employeeId:'c',checkOut:null},{...base,employeeId:'d',hrReviewed:true},{...base,employeeId:'e',manualIn:false},{...base,employeeId:'f',date:'2026-12-25'}];
 assert.deepEqual(bulkTimeCandidates(rows,'2026-11-25','2026-12-24',now).map(r=>r.employeeId),['a','b']);
});
test('reject invalid order and future time; allow overnight; detect changed times',()=>{
 assert(!canApproveTime({...base,checkOut:'2026-12-17T10:00:00Z'},now));
 assert(!canApproveTime({...base,checkOut:'2026-12-20T00:00:00Z'},now));
 assert(canApproveTime({...base,checkOut:'2026-12-18T19:00:00Z'},now));
 assert(!sameReviewTime({...base,checkOut:'2026-12-18T11:00:00Z'},base));
 assert(!sameReviewTime({...base,manualIn:false},base));
 assert(sameReviewTime({...base,hrReviewed:true},base));
});
