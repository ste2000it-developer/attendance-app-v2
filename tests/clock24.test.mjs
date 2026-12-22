import test from 'node:test';
import assert from 'node:assert/strict';
import {formatClockEntry,isClock24} from '../src/domain/clock24.ts';
import {bangkokInstant,toThaiDate,suggestCheckoutDate} from '../src/domain/attendanceRules.ts';

test('24-hour numeric entry accepts all 1440 minutes and never returns AM/PM',()=>{
 for(let h=0;h<24;h++)for(let m=0;m<60;m++){
  const clock=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');
  assert.equal(formatClockEntry(clock.replace(':','')),clock);
  assert(isClock24(clock));
 }
});
test('partial, out-of-range and ambiguous 12-hour input cannot be submitted as valid',()=>{
 for(const typed of ['','0','08','083','23:','2400','2360','24:00','12:60','00300','05:30 PM','5:30 AM','-1:00','abc']){
  assert(!isClock24(formatClockEntry(typed)),typed);
 }
});
test('numeric keypad entry formats automatically, with Thai and full-width digits supported',()=>{
 assert.equal(formatClockEntry('1730'),'17:30');
 assert.equal(formatClockEntry('๐๗๓๕'),'07:35');
 assert.equal(formatClockEntry('２３５９'),'23:59');
 assert.equal(formatClockEntry('7:05'),'07:05');
 assert.equal(formatClockEntry('13'),'13');
 assert.equal(formatClockEntry('135'),'13:5');
});
test('midnight remains 00:00 on the next day and no time zone is changed',()=>{
 const date='2026-12-22';
 assert.equal(formatClockEntry('0000'),'00:00');
 assert.equal(suggestCheckoutDate(date,'08:00','00:00'),'2026-12-23');
 assert.equal(toThaiDate(bangkokInstant(date,'00:00',true)),'2026-12-23');
});
