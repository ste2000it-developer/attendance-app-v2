/**
 * Attendance V2 company rules.
 * Pure, testable calculations. This module NEVER writes or reads employee data.
 * Server validation, credentials and access control are required before real use.
 */
import {weeklyDayOff} from '../../functions/company-holidays.mjs';
export type EmployeeWorkPattern = 'office' | 'field';
export type ShiftKind = 'work' | 'off' | 'holiday';
export type DayShift = {
  date: string; // YYYY-MM-DD, Asia/Bangkok
  kind: ShiftKind;
  startTime?: string; // HH:mm, in Bangkok
  endTime?: string; // HH:mm, in Bangkok; may be the following day
  title?: string;
  siteId?: string;
};
export type Employee = {
  id: string;
  code: string;
  firstName: string;
  lastName: string;
  nickname?: string;
  department: string;
  position: string;
  startDate: string;
  workPattern: EmployeeWorkPattern;
  active: boolean;
};
export type GeoReading = { latitude: number; longitude: number; accuracyMeters: number };
export type Worksite = { id: string; name: string; latitude: number; longitude: number; radiusMeters: number; enabled: boolean };
export type LocationDecision = {
  status: 'allowed' | 'outside' | 'retry';
  site: Worksite | null;
  distanceMeters: number | null;
  accuracyMeters: number | null;
  note: string;
};
export type AttendanceRecord = {
  id: string;
  employeeId: string;
  date: string; // Work shift date; stays the same if check-out is after midnight
  checkIn: string | null; // ISO instant with explicit offset or Z
  checkOut: string | null;
  checkInSiteId?: string;
  checkOutSiteId?: string | null;
  checkInLocation?: GeoReading;
  checkOutLocation?: GeoReading;
  manualIn?: boolean;
  manualOut?: boolean;
  hrReviewed?: boolean;
  hrCorrectedIn?: boolean;
  hrCorrectedOut?: boolean;
  lateExemptionReason?: string;
};
export type BackfillField = 'checkIn' | 'checkOut';
export type BackfillAudit = {
  recordId: string;
  employeeId: string;
  field: BackfillField;
  oldValue: null;
  newValue: string;
  submittedAt: string;
  requiresHrReview: true;
};
export type LeaveType =
  | 'ลาพักร้อนประจำปี' | 'ลาป่วย' | 'ลาเพื่อฝึกอบรม/พัฒนาความรู้'
  | 'ลารับราชการทหาร' | 'ลาอุปสมบท' | 'ลาคลอด'
  | 'ลาเพื่อทำหมัน' | 'ลากิจโดยไม่รับค่าจ้าง' | 'ลาฉุกเฉิน' | 'อื่น ๆ';
export type LeavePortion = 'full' | 'morning' | 'afternoon';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export const LEAVE_STATUS_LABELS: Record<LeaveStatus,string> = {
  pending:'รออนุมัติ',approved:'อนุมัติแล้ว',rejected:'ไม่อนุมัติ',cancelled:'ยกเลิกแล้ว',
};
export const canCancelLeave=(status:LeaveStatus)=>status==='pending'||status==='approved';
export type LeaveRequest = {
  employeeId: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  portion: LeavePortion;
  reason?: string;
  status: LeaveStatus;
};

const DATE = /^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const MS_MIN = 60_000;
const LATE_GRACE_MINUTES = 5;
const MS_DAY = 86_400_000;
const TZ_OFFSET = 7 * 60 * MS_MIN;

/** Date-only calculations are stable in Thailand's UTC+7 timezone, including midnight. */
export function parseDate(date: string): number {
  if (!DATE.test(date)) throw new Error('รูปแบบวันที่ต้องเป็น YYYY-MM-DD');
  const parsed = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== date) {
    throw new Error('วันที่ไม่ถูกต้อง');
  }
  return parsed;
}
export function bangkokInstant(date: string, clock: string, followingDay = false): number {
  if (!CLOCK.test(clock)) throw new Error('รูปแบบเวลาต้องเป็น HH:mm');
  const [h, m] = clock.split(':').map(Number);
  return parseDate(date) + (followingDay ? MS_DAY : 0) + (h * 60 + m) * MS_MIN - TZ_OFFSET;
}
export function toThaiDate(instant: string | number | Date): string {
  const value = instant instanceof Date ? instant.getTime() : typeof instant === 'string' ? Date.parse(instant) : instant;
  if (!Number.isFinite(value)) throw new Error('เวลาที่ระบุไม่ถูกต้อง');
  return new Date(value + TZ_OFFSET).toISOString().slice(0, 10);
}
export function nextThaiDay(date: string, offset: number): string {
  return new Date(parseDate(date) + offset * MS_DAY).toISOString().slice(0, 10);
}
function parseInstant(iso: string): number {
  if (!/(Z|[+-]\d{2}:\d{2})$/i.test(iso)) throw new Error('ต้องระบุเขตเวลาของวันที่จริง');
  const value = Date.parse(iso);
  if (!Number.isFinite(value)) throw new Error('วันที่และเวลาไม่ถูกต้อง');
  return value;
}
export function isScheduledWorkday(date: string, pattern: EmployeeWorkPattern, companyHolidays: ReadonlySet<string>): boolean {
  if (companyHolidays.has(date)) return false;
  parseDate(date);
  return !weeklyDayOff(date,pattern);
}
export function effectiveShift(date: string, pattern: EmployeeWorkPattern,
  companyHolidays: ReadonlySet<string>, override?: DayShift | null): DayShift {
  parseDate(date);
  if (override) {
    if (override.date !== date) throw new Error('วันที่ตารางงานไม่ตรงกัน');
    return override.kind === 'work' ? { ...override, startTime: '08:00', endTime: '17:00' } : override;
  }
  if (!isScheduledWorkday(date, pattern, companyHolidays)) {
    return { date, kind: companyHolidays.has(date) ? 'holiday' : 'off' };
  }
  return { date, kind: 'work', startTime: '08:00', endTime: '17:00', title: pattern === 'office' ? 'งานออฟฟิศ' : 'งานภาคสนาม' };
}
export function shiftInstants(shift: DayShift): { start: number; end: number } | null {
  if (shift.kind !== 'work' || !shift.startTime || !shift.endTime) return null;
  const start = bangkokInstant(shift.date, shift.startTime);
  const end = bangkokInstant(shift.date, shift.endTime, shift.endTime <= shift.startTime);
  return { start, end };
}
function validGeo(geo: GeoReading): boolean {
  return Number.isFinite(geo.latitude) && Math.abs(geo.latitude) <= 90
    && Number.isFinite(geo.longitude) && Math.abs(geo.longitude) <= 180
    && Number.isFinite(geo.accuracyMeters) && geo.accuracyMeters >= 0;
}
/** Great-circle distance in meters. */
export function geoDistanceMeters(a: Pick<GeoReading, 'latitude' | 'longitude'>,
  b: Pick<GeoReading, 'latitude' | 'longitude'>): number {
  const rad = Math.PI / 180, earth = 6_371_000;
  const dLat = (b.latitude - a.latitude) * rad, dLon = (b.longitude - a.longitude) * rad;
  const t = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad)
    * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * earth * Math.atan2(Math.sqrt(t), Math.sqrt(1 - t));
}
export function validateCheckIn(geo: GeoReading | null, sites: readonly Worksite[]): LocationDecision {
  const failed: LocationDecision = { status: 'retry', site: null, distanceMeters: null, accuracyMeters: null, note: 'ไม่สามารถตรวจพิกัดได้ กรุณาลองใหม่' };
  if (!geo || !validGeo(geo)) return failed;
  const active = sites.filter(site => site.enabled && site.radiusMeters > 0
    && Number.isFinite(site.radiusMeters) && validGeo({ latitude: site.latitude, longitude: site.longitude, accuracyMeters: 0 }));
  const matched = active.map(site => ({ site, distance: geoDistanceMeters(geo, site) }))
    .sort((a, b) => a.distance - b.distance);
  const inside = matched.find(item => item.distance <= item.site.radiusMeters);
  if (inside) {
    if (geo.accuracyMeters > inside.site.radiusMeters) {
      return { status: 'retry', site: inside.site, distanceMeters: inside.distance, accuracyMeters: geo.accuracyMeters, note: 'GPS คลาดเคลื่อนสูง กรุณาตรวจตำแหน่งใหม่' };
    }
    return { status: 'allowed', site: inside.site, distanceMeters: inside.distance, accuracyMeters: geo.accuracyMeters,
      note: inside.distance + geo.accuracyMeters > inside.site.radiusMeters ? 'อยู่ใกล้ขอบพื้นที่ ควรตรวจสอบความแม่นยำ GPS' : 'อยู่ในพื้นที่ที่เปิดใช้งาน' };
  }
  // If the accuracy circle touches a geofence, we cannot confidently say "outside".
  const uncertain = matched.find(item => item.distance - geo.accuracyMeters <= item.site.radiusMeters);
  if (uncertain) return { status: 'retry', site: uncertain.site, distanceMeters: uncertain.distance, accuracyMeters: geo.accuracyMeters, note: 'พิกัดคลาดเคลื่อนใกล้ขอบไซต์งาน กรุณาตรวจใหม่' };
  return { status: 'outside', site: matched[0]?.site ?? null, distanceMeters: matched[0]?.distance ?? null,
    accuracyMeters: geo.accuracyMeters, note: 'อยู่นอกพื้นที่ไซต์งานที่เปิดใช้งานทั้งหมด' };
}
/** Clock-out is location-unrestricted but still requires a valid GPS reading. */
export function validateCheckOut(geo: GeoReading | null): { allowed: boolean; note: string } {
  return validGeo(geo ?? { latitude: NaN, longitude: NaN, accuracyMeters: NaN })
    ? { allowed: true, note: 'บันทึกพิกัดตอนออกงาน' }
    : { allowed: false, note: 'ตรวจ GPS ไม่สำเร็จ กรุณาลองใหม่' };
}
export function latenessMinutes(actualIn: string | null, shift: DayShift, excusedByHr = false): number | null {
  if (!actualIn || !shift.startTime || shift.kind !== 'work') return null;
  // Keep the scheduled start unchanged; count only time beyond the five-minute grace.
  const deadline = bangkokInstant(shift.date, shift.startTime) + LATE_GRACE_MINUTES * MS_MIN;
  const late = Math.max(0, Math.ceil((parseInstant(actualIn) - deadline) / MS_MIN));
  return excusedByHr ? 0 : late; // Actual clock-in remains unchanged.
}
/** The original punch time is never rewritten. Only the credited start is
 * clamped to 08:00 Bangkok time. Missing punches still have no duration. */
export function attendanceElapsedMinutes(record:Pick<AttendanceRecord,'date'|'checkIn'|'checkOut'>):number|null {
  if(!record.checkIn||!record.checkOut)return null;
  const start=Math.max(parseInstant(record.checkIn),bangkokInstant(record.date,'08:00'));
  return Math.max(0,Math.floor((parseInstant(record.checkOut)-start)/MS_MIN));
}

/** OT windows belong to the shift's starting date, even after midnight. */
function overtimeWindows(date:string,isHoliday:boolean):[number,number][] {
  const evening:[number,number]=[bangkokInstant(date,'19:00'),Infinity];
  return isHoliday?[
    [bangkokInstant(date,'08:00'),bangkokInstant(date,'12:00')],
    [bangkokInstant(date,'13:00'),bangkokInstant(date,'17:00')],
    evening,
  ]:[evening];
}

/** Null is unknown, never 0, until both punches and any HR review are available. */
export function overtimeMinutes(record: AttendanceRecord, isHoliday: boolean): number | null {
  if (!record.checkIn || !record.checkOut) return null;
  if ((record.manualIn || record.manualOut) && !record.hrReviewed) return null;
  const start = parseInstant(record.checkIn), end = parseInstant(record.checkOut);
  if (end < start) throw new Error('เวลาออกงานต้องไม่ก่อนเวลาเข้างาน');
  // Intersect actual attendance with each eligible window. Never count
  // before 08:00, during the holiday lunch break (12:00–13:00), or
  // during the 17:00–19:00 break, and round only the final total.
  const elapsed=overtimeWindows(record.date,isHoliday).reduce((sum,[from,to])=>
    sum+Math.max(0,Math.min(end,to)-Math.max(start,from)),0);
  return Math.round(elapsed/MS_MIN);
}
/** Use this instead of a fixed 30-day offset, as real months vary. */
export function overtimeCycleBounds(year: number, month: number): { from: string; through: string } {
  const from = String(year) + '-' + String(month).padStart(2, '0') + '-25';
  parseDate(from);
  const nextMonth = new Date(Date.UTC(year, month, 24)).toISOString().slice(0, 7);
  return { from, through: nextMonth + '-24' };
}
export function sumOvertimeCycle(records: readonly AttendanceRecord[],
  year: number, month: number, holidays: ReadonlySet<string>,
  workPattern?: EmployeeWorkPattern, overrides: ReadonlyMap<string, DayShift> = new Map()) {
  const bounds = overtimeCycleBounds(year, month);
  let minutes = 0, pending = 0, unverified = 0;
  for (const row of records) {
    if (row.date < bounds.from || row.date > bounds.through) continue;
    const holiday = holidays.has(row.date)
      || (workPattern !== undefined && !isScheduledWorkday(row.date, workPattern, holidays))
      || ['off', 'holiday'].includes(overrides.get(row.date)?.kind ?? '');
    const value = overtimeMinutes(row, holiday);
    if (value === null) {
      if (!row.checkIn || !row.checkOut) pending++;
      else unverified++;
      continue;
    }
    minutes += value;
  }
  return { ...bounds, minutes, hours: Number((minutes / 60).toFixed(2)), missingCheckoutCount: pending, pendingHrReviewCount: unverified };
}
export function fillEmptyPunch(record: AttendanceRecord, field: BackfillField, iso: string, submittedAt: string):
  { record: AttendanceRecord; audit: BackfillAudit } {
  if (record[field]) throw new Error('แก้ไขได้เฉพาะช่องเวลาที่ว่าง');
  const instant = parseInstant(iso);
  parseInstant(submittedAt);
  const other = field === 'checkIn' ? record.checkOut : record.checkIn;
  if (other) {
    const otherAt = parseInstant(other);
    if ((field === 'checkIn' && instant > otherAt) || (field === 'checkOut' && instant < otherAt)) {
      throw new Error('เวลาเข้า–ออกไม่สัมพันธ์กัน');
    }
  }
  return {
    record: { ...record, [field]: iso, [field === 'checkIn' ? 'manualIn' : 'manualOut']: true, hrReviewed: false },
    audit: { recordId: record.id, employeeId: record.employeeId, field,
      oldValue: null, newValue: iso, submittedAt, requiresHrReview: true },
  };
}
/** Time-card periods are named for their END month: Dec = Nov 25–Dec 24. */
export function attendanceCycleBounds(year:number,month:number){
  if(!Number.isInteger(year)||!Number.isInteger(month)||month<1||month>12)throw new Error('รอบเดือนไม่ถูกต้อง');
  return {from:new Date(Date.UTC(year,month-2,25)).toISOString().slice(0,10),through:new Date(Date.UTC(year,month-1,24)).toISOString().slice(0,10)};
}
export function attendanceCycleMonth(date:string):string{
  parseDate(date);
  const [year,month,day]=date.split('-').map(Number);
  return new Date(Date.UTC(year,month-1+(day>=25?1:0),1)).toISOString().slice(0,7);
}
export function cycleTimecard(year:number,month:number,records:readonly AttendanceRecord[]){
  const {from,through}=attendanceCycleBounds(year,month);
  const byDate=new Map(records.map(record=>[record.date,record]));
  const rows=[];
  for(let at=parseDate(from);at<=parseDate(through);at+=MS_DAY){
    const date=new Date(at).toISOString().slice(0,10);
    const record=byDate.get(date)??null;
    rows.push({date,checkIn:record?.checkIn??null,checkOut:record?.checkOut??null,editIn:!record?.checkIn,editOut:!record?.checkOut,record});
  }
  return rows;
}
export function monthlyTimecard(year: number, month: number, records: readonly AttendanceRecord[]) {
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error('เดือนไม่ถูกต้อง');
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => {
    const date = String(year) + '-' + String(month).padStart(2, '0') + '-' + String(i + 1).padStart(2, '0');
    const record = records.find(item => item.date === date) ?? null;
    return { date, checkIn: record?.checkIn ?? null, checkOut: record?.checkOut ?? null,
      editIn: !record?.checkIn, editOut: !record?.checkOut, record };
  });
}
export function leaveDays(request: Pick<LeaveRequest, 'startDate' | 'endDate' | 'portion'>,
  pattern: EmployeeWorkPattern, holidays: ReadonlySet<string>, overrides: ReadonlyMap<string, DayShift> = new Map()): number {
  const start = parseDate(request.startDate), end = parseDate(request.endDate);
  if (end < start) throw new Error('วันสิ้นสุดต้องไม่ก่อนวันเริ่ม');
  if (request.portion !== 'full' && start !== end) throw new Error('การลาครึ่งวันเลือกได้เพียงหนึ่งวัน');
  let working = 0;
  for (let cursor = start; cursor <= end; cursor += MS_DAY) {
    const date = new Date(cursor).toISOString().slice(0, 10);
    if (effectiveShift(date, pattern, holidays, overrides.get(date)).kind === 'work') working++;
  }
  return request.portion === 'full' ? working : working ? 0.5 : 0;
}
export type Reminder = {
  at: string;
  type: 'in-30' | 'in-5' | 'in-late-5' | 'out-now' | 'out-5' | 'ot-hourly';
};
/** Generates reminder moments for a scheduler; no push is sent from the browser. */
export function scheduledReminders(shift: DayShift, record: Pick<AttendanceRecord, 'checkIn' | 'checkOut'> | null,
  horizonISO: string, isRegularWorkday = true): Reminder[] {
  const bounds = shiftInstants(shift);
  if (!bounds) return [];
  const horizon = parseInstant(horizonISO), result: Reminder[] = [];
  const add = (at: number, type: Reminder['type']) => {
    if (at <= horizon) result.push({ at: new Date(at).toISOString(), type });
  };
  add(bounds.start - 30 * MS_MIN, 'in-30');
  add(bounds.start - 5 * MS_MIN, 'in-5');
  if (!record?.checkIn || parseInstant(record.checkIn) > bounds.start + 5 * MS_MIN) add(bounds.start + 5 * MS_MIN, 'in-late-5');
  if (!record?.checkOut || parseInstant(record.checkOut) > bounds.end) add(bounds.end, 'out-now');
  if (!record?.checkOut || parseInstant(record.checkOut) > bounds.end + 5 * MS_MIN) add(bounds.end + 5 * MS_MIN, 'out-5');
  const until = record?.checkOut ? Math.min(parseInstant(record.checkOut) - 1, horizon) : horizon;
  const otStart = bangkokInstant(shift.date, '19:00') + 60 * MS_MIN;
  if (isRegularWorkday && record?.checkIn && (!record.checkOut || parseInstant(record.checkOut) > otStart)) {
    const checkIn = parseInstant(record.checkIn);
    const hour = 60 * MS_MIN;
    const firstWhileWorking = Math.floor(checkIn / hour) * hour + hour;
    for (let at = Math.max(otStart, firstWhileWorking); at <= until; at += hour) add(at, 'ot-hourly');
  }
  return result.sort((a, b) => a.at.localeCompare(b.at));
}


/** Live overview only: open shifts never become confirmed absences or completed OT. */
export function dailyAttendanceStatus(employee:Employee,date:string,records:readonly AttendanceRecord[],
  openDate:string|undefined,leaves:readonly LeaveRequest[],holidays:ReadonlySet<string>,synced:ReadonlySet<number>,now:number){
  const daily=records.find(r=>r.date===date);
  const open=openDate?records.find(r=>r.date===openDate&&r.checkIn&&!r.checkOut):undefined;
  const record=open??daily;
  const shift=effectiveShift(date,employee.workPattern,holidays);
  const known=shift.kind!=='work'||synced.has(Number(date.slice(0,4)));
  const approved=leaves.filter(l=>l.employeeId===employee.id&&l.status==='approved'&&l.startDate<=date&&l.endDate>=date);
  const am=approved.some(l=>l.portion==='full'||l.portion==='morning'),pm=approved.some(l=>l.portion==='full'||l.portion==='afternoon');
  const full=am&&pm;
  const rowShift=record?effectiveShift(record.date,employee.workPattern,holidays):shift;
  const rowKnown=rowShift.kind!=='work'||synced.has(Number(rowShift.date.slice(0,4)));
  const rowAm=record?leaves.some(l=>l.employeeId===employee.id&&l.status==='approved'&&l.startDate<=record.date&&l.endDate>=record.date&&l.portion!=='afternoon'):am;
  const late=record&&rowKnown&&!rowAm?latenessMinutes(record.checkIn,rowShift,!!record.lateExemptionReason):null;
  const overtime=!!open&&rowKnown&&now>=parseInstant(open.checkIn!)&&overtimeWindows(open.date,rowShift.kind!=='work').some(([from,to])=>now>=from&&now<to);
  const incomplete=!!record&&(!record.checkIn||(!!record.checkIn&&!record.checkOut&&!open)||!!open&&open.date!==date);
  const ended=!!open&&rowKnown&&rowShift.kind==='work'&&now>=bangkokInstant(open.date,'17:00')&&!overtime;
  const eligible=employee.active&&!!employee.startDate&&employee.startDate<=date;
  const status=!eligible?'inactive':openDate&&!open?'unknown':open?(overtime?'ot':ended?'checkout':'working'):daily?.checkIn&&daily.checkOut?'finished':daily?'incomplete':!known?'unknown':shift.kind!=='work'?'holiday':full?'leave':am||pm?'leave':now<bangkokInstant(date,'08:00')?'scheduled':'waiting';
  return {record,status,late,ot:overtime,incomplete,leave:eligible&&approved.length>0&&known&&shift.kind==='work',leaveText:approved.map(l=>l.type+' ('+(l.portion==='full'?'เต็มวัน':l.portion==='morning'?'ครึ่งวันเช้า':'ครึ่งวันบ่าย')+')').join(' / '),arrived:!!daily?.checkIn||!!open,eligible};
}

/** Shared calculations for individual and company reports; no database access. */
export type ReportRow={date:string;record:AttendanceRecord|null;status:string;worked:number;absent:number;leave:number;late:number|null;ot:number|null;leaveType:string;unknown:boolean};
export function reportMonth(employee:Employee,year:number,month:number,records:AttendanceRecord[],leaves:LeaveRequest[],holidays:ReadonlySet<string>,synced:ReadonlySet<number>,today=toThaiDate(new Date())):ReportRow[]{
  return cycleTimecard(year,month,records).map(row=>{
    const {date,record}=row;
    const shift=effectiveShift(date,employee.workPattern,holidays);
    const knownHoliday=synced.has(Number(date.slice(0,4)))||shift.kind==='off'||shift.kind==='holiday';
    const eligible=!!employee.startDate&&date>=employee.startDate&&date<=today;
    const approved=leaves.filter(l=>l.employeeId===employee.id&&l.status==='approved'&&l.startDate<=date&&l.endDate>=date);
    const full=approved.some(l=>l.portion==='full');
    const am=full||approved.some(l=>l.portion==='morning'),pm=full||approved.some(l=>l.portion==='afternoon');
    const portion=Number(am)*.5+Number(pm)*.5;
    const leave=eligible&&shift.kind==='work'&&knownHoliday?portion:0;
    const actual=!!(row.checkIn||row.checkOut);
    const worked=eligible&&!!row.checkIn?1:0;
    const absent=eligible&&date<today&&employee.active&&knownHoliday&&shift.kind==='work'&&!actual?1-leave:0;
    const late=eligible&&knownHoliday&&!am&&row.checkIn?latenessMinutes(row.checkIn,shift,!!record?.lateExemptionReason):null;
    const ot=eligible&&knownHoliday&&record?overtimeMinutes(record,shift.kind!=='work'):null;
    const unknown=eligible&&shift.kind==='work'&&!knownHoliday;
    const status=date>today?'ยังไม่ถึงวัน':!eligible?'นอกช่วงงาน':actual?(!row.checkIn||!row.checkOut?'เวลาไม่ครบ':leave?'เข้างาน / ลา':'เข้างาน'):shift.kind!=='work'?'วันหยุด':unknown?'รอปฏิทินบริษัท':leave===1?'ลา':date===today?'ยังไม่ตอกบัตร':!employee.active?'ไม่ทราบช่วงสิ้นสุดงาน':leave?'ลาครึ่งวัน / ขาดครึ่งวัน':'ขาด';
    return {date,record,status,worked,absent,leave,late,ot,leaveType:approved.map(l=>l.type).join(' / '),unknown};
  });
}
export function reportTotals(rows:ReportRow[]){
  return rows.reduce((s,r)=>({worked:s.worked+r.worked,absent:s.absent+r.absent,leave:s.leave+r.leave,late:s.late+Number((r.late??0)>0),lateMinutes:s.lateMinutes+(r.late??0),ot:s.ot+(r.ot??0),unknown:s.unknown+Number(r.unknown),incomplete:s.incomplete+Number(!!r.record&&(!r.record.checkIn||!r.record.checkOut)),pending:s.pending+Number(!!r.record&&!!(r.record.manualIn||r.record.manualOut)&&!r.record.hrReviewed)}),{worked:0,absent:0,leave:0,late:0,lateMinutes:0,ot:0,unknown:0,incomplete:0,pending:0});
}

/** Same report rows as the individual report, with the existing OT rules split by shift date. */
export function summarizeAttendanceCycle(employee:Employee,year:number,month:number,records:AttendanceRecord[],leaves:LeaveRequest[],holidays:ReadonlySet<string>,synced:ReadonlySet<number>,today=toThaiDate(new Date())){
  const rows=reportMonth(employee,year,month,records,leaves,holidays,synced,today);
  const t=reportTotals(rows);
  const unknown=!!t.unknown||!employee.startDate;
  const working=rows.filter(r=>effectiveShift(r.date,employee.workPattern,holidays).kind==='work');
  const holiday=rows.filter(r=>effectiveShift(r.date,employee.workPattern,holidays).kind!=='work');
  const review=rows.filter(r=>!!r.record&&(!r.record.checkIn||!r.record.checkOut||((r.record.manualIn||r.record.manualOut)&&!r.record.hrReviewed))).length;
  return {worked:employee.startDate?t.worked:null,absent:unknown||!employee.active?null:t.absent,leave:unknown?null:t.leave,late:unknown?null:t.late,lateMinutes:unknown?null:t.lateMinutes,
    otWork:unknown?null:reportTotals(working).ot,otHoliday:unknown?null:reportTotals(holiday).ot,ot:unknown?null:t.ot,
    incomplete:t.incomplete,pending:t.pending,review,unknown,rows};
}


/** Suggest the actual checkout date for a shift entered using HH:mm.
 * The UI displays the date and allows an explicit choice before saving.
 * No implicit rollover in server validation or historical calculations. */
export function suggestCheckoutDate(date:string,inClock:string|undefined,outClock:string):string {
  parseDate(date);
  if(!CLOCK.test(outClock))return date;
  if(inClock&&CLOCK.test(inClock))return outClock<inClock?nextThaiDay(date,1):date;
  return outClock==='00:00'?nextThaiDay(date,1):date;
}

/** Admin correction keeps unchanged instants (including seconds) intact. */
export function correctionClock(iso:string|null|undefined){
  return iso?new Date(parseInstant(iso)+TZ_OFFSET).toISOString().slice(11,16):'';
}
export function prepareAttendanceCorrection(date:string,old:Pick<AttendanceRecord,'checkIn'|'checkOut'>|null,
  inClock:string,outDate:string,outClock:string,reason:string,now=Date.now()){
  const why=reason.trim();
  if(!why||why.length>500)throw new Error('กรุณาระบุเหตุผลการแก้ไข (ไม่เกิน 500 ตัวอักษร)');
  if(!inClock||!outClock||!outDate)throw new Error('กรุณาระบุเวลาเข้าและออกให้ครบ');
  const oldIn=old?.checkIn??null,oldOut=old?.checkOut??null;
  const inMs=oldIn&&toThaiDate(oldIn)===date&&correctionClock(oldIn)===inClock?parseInstant(oldIn):bangkokInstant(date,inClock);
  const outMs=oldOut&&toThaiDate(oldOut)===outDate&&correctionClock(oldOut)===outClock?parseInstant(oldOut):bangkokInstant(outDate,outClock);
  if(inMs>now||outMs>now)throw new Error('ไม่สามารถระบุเวลาในอนาคต');
  if(outMs<inMs)throw new Error('เวลาออกต้องไม่ก่อนเวลาเข้า');
  const checkIn=new Date(inMs).toISOString(),checkOut=new Date(outMs).toISOString();
  if(oldIn&&oldOut&&inMs===parseInstant(oldIn)&&outMs===parseInstant(oldOut))throw new Error('เวลาไม่เปลี่ยนแปลง หากถูกต้องให้ใช้ปุ่มยืนยันเวลา');
  return {checkIn,checkOut,reason:why,changedIn:!oldIn||inMs!==parseInstant(oldIn),changedOut:!oldOut||outMs!==parseInstant(oldOut)};
}

/** HR can fill one or both blank fields; existing recorded times are never overwritten. */
export function prepareAttendanceAddition(date:string,old:Pick<AttendanceRecord,'checkIn'|'checkOut'>|null,
  inClock:string,outDate:string,outClock:string,reason:string,now=Date.now()){
  const why=reason.trim();
  if(!why||why.length>500)throw new Error('กรุณาระบุเหตุผล (ไม่เกิน 500 ตัวอักษร)');
  parseDate(date);
  if(date>toThaiDate(now))throw new Error('ไม่สามารถระบุเวลาในอนาคต');
  const oldIn=old?.checkIn??null,oldOut=old?.checkOut??null;
  const checkIn=oldIn??(inClock?new Date(bangkokInstant(date,inClock)).toISOString():null);
  const checkOut=oldOut??(outClock?new Date(bangkokInstant(outDate,outClock)).toISOString():null);
  const changedIn=checkIn!==oldIn,changedOut=checkOut!==oldOut;
  if(!changedIn&&!changedOut)throw new Error('กรุณากรอกเวลาที่ขาดอย่างน้อยหนึ่งช่อง');
  if((checkIn&&parseInstant(checkIn)>now)||(checkOut&&parseInstant(checkOut)>now))throw new Error('ไม่สามารถระบุเวลาในอนาคต');
  if(checkOut&&toThaiDate(checkOut)<date)throw new Error('วันที่ออกต้องไม่ก่อนวันที่เริ่มงาน');
  if(checkIn&&checkOut&&parseInstant(checkOut)<parseInstant(checkIn))throw new Error('เวลาออกต้องไม่ก่อนเวลาเข้า');
  if(!checkIn&&checkOut&&toThaiDate(checkOut)>nextThaiDay(date,1))throw new Error('หากยังไม่มีเวลาเข้า เลือกวันที่ออกได้ไม่เกินวันถัดไป');
  return {checkIn,checkOut,reason:why,changedIn,changedOut};
}

/** HR removes only selected existing times; no replacement instant is invented. */
export function prepareAttendanceRemoval(date:string,old:Pick<AttendanceRecord,'checkIn'|'checkOut'>|null,
  fields:readonly BackfillField[],reason:string,now=Date.now()){
  const why=reason.trim();
  if(!why||why.length>500)throw new Error('กรุณาระบุเหตุผลการลบ (ไม่เกิน 500 ตัวอักษร)');
  parseDate(date);
  if(date>toThaiDate(now))throw new Error('ไม่สามารถลบเวลาของวันที่ยังไม่ถึง');
  if(!fields.length||fields.some(f=>!['checkIn','checkOut'].includes(f)||!old?.[f]))throw new Error('กรุณาเลือกเวลาที่มีข้อมูลอย่างน้อยหนึ่งช่อง');
  const changedIn=fields.includes('checkIn'),changedOut=fields.includes('checkOut');
  return {checkIn:changedIn?null:old?.checkIn??null,checkOut:changedOut?null:old?.checkOut??null,reason:why,changedIn,changedOut};
}

/** Plan the state document transition atomically with the HR attendance write. */
export function hrAttendanceStateAction(date:string,today:string,state:{open?:boolean;date?:string}|undefined,
  row:Pick<AttendanceRecord,'checkIn'|'checkOut'>,removing=false):'open'|'close'|'none' {
  if(removing){
    // Deleting the start of an open shift must end that shift. Removing
    // today's checkout reopens today's shift, never an unrelated old shift.
    if(state?.open&&state.date===date&&!row.checkIn)return 'close';
    if(date===today&&row.checkIn&&!row.checkOut){
      if(state?.open&&state.date!==date)throw new Error('พนักงานยังมีกะก่อนหน้าที่เปิดอยู่ กรุณาตรวจสอบกะนั้นก่อน');
      return state?.open?'none':'open';
    }
    return 'none';
  }
  if(date===today&&state?.open&&state.date!==date)throw new Error('พนักงานยังมีกะก่อนหน้าที่เปิดอยู่ กรุณาตรวจสอบกะนั้นก่อน');
  if(state?.open&&state.date===date&&row.checkIn&&row.checkOut)return 'close';
  if(date===today&&row.checkIn&&!row.checkOut){
    if(state?.open)throw new Error('พนักงานมีกะที่เปิดอยู่แล้ว กรุณาตรวจสอบเวลาเดิม');
    return 'open';
  }
  return 'none';
}
