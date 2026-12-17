import test from 'node:test';import assert from 'node:assert/strict';
import {suggestCheckoutDate,bangkokInstant,prepareAttendanceCorrection,overtimeMinutes} from '../src/domain/attendanceRules.ts';
test('midnight rolls forward and OT remains on the shift start date',()=>{
 const d='2026-12-16',out=suggestCheckoutDate(d,'08:00','00:00');
 assert.equal(out,'2026-12-17');
 const r=prepareAttendanceCorrection(d,null,'08:00',out,'00:00','ตรวจแล้ว',bangkokInstant(out,'10:00'));
 assert.equal(overtimeMinutes({...r,date:d},false),300);
});
test('normal checkout stays on the same day; earlier time suggests next day',()=>{
 assert.equal(suggestCheckoutDate('2026-12-16','08:00','17:00'),'2026-12-16');
 assert.equal(suggestCheckoutDate('2026-12-16','08:00','02:30'),'2026-12-17');
 assert.equal(suggestCheckoutDate('2026-12-31',undefined,'00:00'),'2027-01-01');
 assert.equal(suggestCheckoutDate('2026-12-16',undefined,'17:00'),'2026-12-16');
});
test('future checkout and explicitly incorrect same-day checkout remain invalid',()=>{
 assert.throws(()=>prepareAttendanceCorrection('2026-12-16',null,'08:00','2026-12-16','00:00','x',bangkokInstant('2026-12-17','10:00')));
 assert.throws(()=>prepareAttendanceCorrection('2026-12-16',null,'08:00','2026-12-17','00:00','x',bangkokInstant('2026-12-16','23:59')));
});
