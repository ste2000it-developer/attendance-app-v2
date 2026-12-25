import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isScheduledWorkday, effectiveShift, shiftInstants, validateCheckIn, validateCheckOut,
  latenessMinutes, overtimeMinutes, overtimeCycleBounds, sumOvertimeCycle, attendanceElapsedMinutes, bangkokInstant,
  fillEmptyPunch, monthlyTimecard, leaveDays, scheduledReminders, toThaiDate,
} from '../src/domain/attendanceRules.ts';

const holidays = new Set(['2026-11-25']);
const officeShift = { date: '2026-11-23', kind: 'work', startTime: '08:00', endTime: '17:00' };
const rec = {
  id: 'r1', employeeId: 'emp1', date: '2026-11-23',
  checkIn: '2026-11-23T11:00:00Z', // 18:00 Bangkok
  checkOut: '2026-11-24T00:15:00Z', // 07:15 Bangkok next day
};

test('default office and field schedules honour weekday and company holidays', () => {
  assert.equal(isScheduledWorkday('2026-11-23', 'office', holidays), true);
  assert.equal(isScheduledWorkday('2026-11-28', 'office', holidays), false); // Saturday
  assert.equal(isScheduledWorkday('2026-11-28', 'field', holidays), true);
  assert.equal(isScheduledWorkday('2026-11-29', 'field', holidays), false);
  assert.equal(isScheduledWorkday('2026-11-25', 'office', holidays), false);
  assert.deepEqual(effectiveShift('2026-11-23', 'office', holidays).startTime, '08:00');
  assert.equal(effectiveShift('2026-11-23', 'field', holidays).startTime, '08:00');
  assert.equal(effectiveShift('2026-11-23', 'field', holidays).endTime, '17:00');
  assert.equal(effectiveShift('2026-11-28', 'field', holidays, {
    date: '2026-11-28', kind: 'work', startTime: '20:00', endTime: '04:00',
  }).startTime, '08:00');
  assert.equal(effectiveShift('2026-11-28', 'field', holidays, {date:'2026-11-28',kind:'work',startTime:'20:00',endTime:'04:00'}).endTime,'17:00');
  const overnight = shiftInstants({ date: '2026-11-28', kind: 'work', startTime: '20:00', endTime: '04:00' });
  assert.equal((overnight.end - overnight.start) / 3600000, 8);
});

test('check in at every enabled site, disabled site rejected, check out anywhere', () => {
  const sites = [
    { id: 'a', name: 'A', latitude: 13, longitude: 100, radiusMeters: 100, enabled: true },
    { id: 'b', name: 'B', latitude: 13.01, longitude: 100, radiusMeters: 100, enabled: true },
    { id: 'c', name: 'C', latitude: 14, longitude: 100, radiusMeters: 100, enabled: false },
  ];
  assert.equal(validateCheckIn({ latitude: 13, longitude: 100, accuracyMeters: 5 }, sites).site.id, 'a');
  assert.equal(validateCheckIn({ latitude: 13.01, longitude: 100, accuracyMeters: 5 }, sites).status, 'allowed');
  assert.equal(validateCheckIn({ latitude: 14, longitude: 100, accuracyMeters: 5 }, sites).status, 'outside');
  assert.equal(validateCheckIn({ latitude: 13, longitude: 100, accuracyMeters: 999 }, sites).status, 'retry');
  assert.equal(validateCheckIn(null, sites).status, 'retry');
  assert.equal(validateCheckOut({ latitude: -2, longitude: 140, accuracyMeters: 90 }).allowed, true);
  assert.equal(validateCheckOut(null).allowed, false);
});

test('five-minute grace until 08:05, count excess minutes and preserve HR exemptions', () => {
  for (const pattern of ['office','field']) {
    const shift=effectiveShift('2026-11-23',pattern,holidays);
    assert.equal(shift.startTime,'08:00');
    assert.equal(latenessMinutes('2026-11-23T01:00:00Z', shift), 0);
    assert.equal(latenessMinutes('2026-11-23T01:01:00Z', shift), 0);
    assert.equal(latenessMinutes('2026-11-23T01:05:00Z', shift), 0);
    assert.equal(latenessMinutes('2026-11-23T01:05:01Z', shift), 1);
    assert.equal(latenessMinutes('2026-11-23T01:06:00Z', shift), 1);
    assert.equal(latenessMinutes('2026-11-23T01:15:00Z', shift), 10);
    assert.equal(latenessMinutes('2026-11-23T01:15:00Z', shift, true), 0);
    assert.equal(latenessMinutes(null,shift),null);
    assert.equal(latenessMinutes('2026-11-25T01:15:00Z',effectiveShift('2026-11-25',pattern,holidays)),null);
  }
});

test('OT starts at 19:00 and continues after midnight past 06:00', () => {
  assert.equal(overtimeMinutes(rec, false), 735);
  assert.equal(overtimeMinutes({...rec, checkIn:'2026-11-23T01:00:00Z',checkOut:'2026-11-23T12:00:00Z'},false),0); // 19:00 BKK
  assert.equal(overtimeMinutes({...rec, checkIn:'2026-11-23T01:00:00Z',checkOut:'2026-11-23T13:00:00Z'},false),60); // 20:00 BKK
  assert.equal(overtimeMinutes({ ...rec, checkOut: null }, false), null);
  assert.equal(overtimeMinutes({ ...rec, manualOut: true }, false), null);
  assert.equal(overtimeMinutes({ ...rec, manualOut: true, hrReviewed: true }, false), 735);
  const holidayRec = { ...rec, checkIn: '2026-11-23T01:00:00Z', checkOut: '2026-11-23T05:00:00Z' };
  assert.equal(overtimeMinutes(holidayRec, true), 240);
});

test('holiday OT intersects actual attendance, excluding lunch and evening breaks',()=>{
  const date='2026-12-05';
  const row=(start,end,nextDay=false)=>({...rec,date,checkIn:new Date(bangkokInstant(date,start)).toISOString(),checkOut:new Date(bangkokInstant(date,end,nextDay)).toISOString()});
  for(const [start,end,next,minutes] of [
    ['07:00','07:59',false,0],['07:50','18:33',false,480],
    ['07:55','16:30',false,450],['09:30','17:00',false,390],
    ['08:00','12:00',false,240],['12:00','13:00',false,0],
    ['11:30','12:30',false,30],['12:30','13:30',false,30],
    ['11:30','13:30',false,60],['13:00','17:00',false,240],
    ['12:15','12:45',false,0],['08:00','17:00',false,480],
    ['17:00','19:00',false,0],['16:30','19:30',false,60],
    ['08:00','22:00',false,660],['20:00','02:00',true,360],
    ['07:00','02:00',true,900],['08:00','08:00',false,0],
  ])assert.equal(overtimeMinutes(row(start,end,next),true),minutes,start+'–'+end);
  assert.equal(overtimeMinutes(row('07:00','22:00'),false),180);
  assert.equal(overtimeMinutes({...row('07:00','22:00'),manualIn:true},true),null);
  assert.equal(overtimeMinutes({...row('07:00','22:00'),checkOut:null},true),null);
});

test('credited work duration starts no earlier than 08:00 but retains original punches',()=>{
 const date='2026-12-05';
 const original={date,checkIn:new Date(bangkokInstant(date,'06:45')).toISOString(),checkOut:new Date(bangkokInstant(date,'17:00')).toISOString()};
 assert.equal(attendanceElapsedMinutes(original),540);
 assert.equal(original.checkIn,'2026-12-04T23:45:00.000Z');
 assert.equal(attendanceElapsedMinutes({...original,checkIn:new Date(bangkokInstant(date,'09:00')).toISOString()}),480);
 assert.equal(attendanceElapsedMinutes({...original,checkOut:new Date(bangkokInstant(date,'07:30')).toISOString()}),0);
 assert.equal(attendanceElapsedMinutes({...original,checkOut:new Date(bangkokInstant(date,'01:00',true)).toISOString()}),1020);
 assert.equal(attendanceElapsedMinutes({...original,checkOut:null}),null);
});

test('OT summaries cycle 25th to 24th, and do not invent missing exit', () => {
  assert.deepEqual(overtimeCycleBounds(2026, 11), { from: '2026-11-25', through: '2026-12-24' });
  assert.deepEqual(overtimeCycleBounds(2026, 12), { from: '2026-12-25', through: '2027-01-24' });
  const rows = [
    { ...rec, date: '2026-11-24' }, // excluded
    { ...rec, id: 'in', date: '2026-11-25', checkIn: '2026-11-25T11:00:00Z', checkOut: '2026-11-26T00:15:00Z' }, // included
    { ...rec, id: 'miss', date: '2026-12-24', checkOut: null },
    { ...rec, id: 'after', date: '2026-12-25' }, // excluded
  ];
  const result = sumOvertimeCycle(rows, 2026, 11, new Set());
  assert.equal(result.minutes, 735);
  assert.equal(result.missingCheckoutCount, 1);
});

test('employees may fill only empty fields with recorded HR audit', () => {
  const row = { ...rec, checkOut: null };
  const { record, audit } = fillEmptyPunch(row, 'checkOut', '2026-11-24T00:15:00Z', '2026-11-24T01:00:00Z');
  assert.equal(record.checkOut, '2026-11-24T00:15:00Z');
  assert.equal(record.manualOut, true);
  assert.equal(record.hrReviewed, false);
  assert.equal(audit.requiresHrReview, true);
  assert.throws(() => fillEmptyPunch(record, 'checkOut', '2026-11-24T01:00:00Z', '2026-11-24T01:00:00Z'));
  assert.equal(monthlyTimecard(2026, 11, [row]).length, 30);
  assert.equal(monthlyTimecard(2026, 11, [row])[22].editOut, true);
});

test('leave full day or half day counts workdays but not scheduled days off', () => {
  const leave = { startDate: '2026-11-27', endDate: '2026-11-30', portion: 'full' };
  assert.equal(leaveDays(leave, 'office', holidays), 2);
  assert.equal(leaveDays(leave, 'field', holidays), 3);
  assert.equal(leaveDays({ startDate: '2026-11-25', endDate: '2026-11-25', portion: 'morning' }, 'office', holidays), 0);
  assert.equal(leaveDays({ startDate: '2026-11-26', endDate: '2026-11-26', portion: 'afternoon' }, 'office', holidays), 0.5);
  assert.throws(() => leaveDays({ ...leave, portion: 'morning' }, 'office', holidays));
});

test('OT reminders never fire before late-night clock-in or at clock-out', () => {
  const shift = { date: '2026-11-23', kind: 'work', startTime: '23:00', endTime: '04:00' };
  const timecard = { checkIn: '2026-11-23T16:10:00Z', checkOut: '2026-11-23T18:00:00Z' }; // 23:10–01:00 BKK
  const list = scheduledReminders(shift, timecard, '2026-11-24T00:00:00Z');
  assert.ok(list.some(x => x.type === 'ot-hourly' && x.at === '2026-11-23T17:00:00.000Z')); // midnight
  assert.equal(list.some(x => x.type === 'ot-hourly' && x.at === '2026-11-23T13:00:00.000Z'), false);
  assert.equal(list.some(x => x.type === 'ot-hourly' && x.at === '2026-11-23T18:00:00.000Z'), false);
});

test('office weekend overtime counts from actual start even with an assigned work shift', () => {
  const row = {
    id: 'off-1', employeeId: 'emp', date: '2026-11-28',
    checkIn: '2026-11-28T01:00:00Z', // Sat 08:00
    checkOut: '2026-11-28T05:00:00Z', // Sat 12:00
  };
  assert.equal(sumOvertimeCycle([row], 2026, 11, new Set(), 'office').minutes, 240);
  assert.equal(sumOvertimeCycle([row], 2026, 11, new Set(), 'field').minutes, 0);
});

test('reminders include OT hourly across midnight, suppressed for holiday', () => {
  const shift = { date: '2026-11-23', kind: 'work', startTime: '08:00', endTime: '17:00' };
  const result = scheduledReminders(shift, { checkIn: '2026-11-23T01:00:00Z', checkOut: null }, '2026-11-24T00:00:00Z');
  assert.ok(result.some(x => x.type === 'in-30'));
  assert.ok(result.some(x => x.type === 'out-now'));
  assert.ok(result.some(x => x.type === 'ot-hourly' && x.at === '2026-11-23T13:00:00.000Z')); // 20:00
  assert.ok(result.some(x => x.type === 'ot-hourly' && x.at === '2026-11-24T00:00:00.000Z')); // 07:00
  const rest = scheduledReminders(shift, { checkIn: '2026-11-23T01:00:00Z', checkOut: null }, '2026-11-24T00:00:00Z', false);
  assert.equal(rest.some(x => x.type === 'ot-hourly'), false);
  assert.equal(toThaiDate('2026-11-23T20:00:00Z'), '2026-11-24');
});
