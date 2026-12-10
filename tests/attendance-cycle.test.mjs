import test from 'node:test';
import assert from 'node:assert/strict';
import {attendanceCycleBounds,attendanceCycleMonth,cycleTimecard} from '../src/domain/attendanceRules.ts';

test('cycle named by ending month, with exact 25–24 boundaries',()=>{
  assert.deepEqual(attendanceCycleBounds(2026,12),{from:'2026-11-25',through:'2026-12-24'});
  assert.deepEqual(attendanceCycleBounds(2027,1),{from:'2026-12-25',through:'2027-01-24'});
  assert.equal(attendanceCycleMonth('2026-12-24'),'2026-12');
  assert.equal(attendanceCycleMonth('2026-12-25'),'2027-01');
});
test('leap and non-leap February, and consecutive cycles have no duplicate days',()=>{
  assert.equal(cycleTimecard(2028,3,[]).length,29);
  assert.equal(cycleTimecard(2027,3,[]).length,28);
  const rows=Array.from({length:12},(_,i)=>cycleTimecard(2027,i+1,[])).flat();
  assert.equal(rows.length,365);
  assert.equal(new Set(rows.map(r=>r.date)).size,365);
  assert.equal(rows[0].date,'2026-12-25');
  assert.equal(rows.at(-1).date,'2027-12-24');
});
test('records retain their real dates, including previous month',()=>{
  const record=date=>({id:date,employeeId:'qa',date,checkIn:null,checkOut:null});
  const rows=cycleTimecard(2026,12,['2026-11-24','2026-11-25','2026-12-24','2026-12-25'].map(record));
  assert.deepEqual(rows.filter(r=>r.record).map(r=>r.date),['2026-11-25','2026-12-24']);
});
