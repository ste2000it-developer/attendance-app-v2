export const JOB_DAY_MS = 86_400_000;
const OFFSET = 7 * 3_600_000;
export const MAX_JOB_DAYS = 366;
export const JOB_COLORS = {
  blue: {label:'น้ำเงิน',hex:'#2563eb'},
  green: {label:'เขียว',hex:'#16a34a'},
  orange: {label:'ส้ม',hex:'#ff9500'},
  purple: {label:'ม่วง',hex:'#9333ea'},
  teal: {label:'ฟ้าอมเขียว',hex:'#0891b2'},
} as const;
export type JobColor=keyof typeof JOB_COLORS;
export const DEFAULT_JOB_COLOR:JobColor='blue';
export const HOLIDAY_COLOR='#dc2626';
export function normalizeJobColor(value:unknown):JobColor {
  // Existing yellow/amber schedules remain intact and render in orange.
  if(value==='amber')return 'orange';
  return typeof value==='string'&&Object.hasOwn(JOB_COLORS,value)?value as JobColor:DEFAULT_JOB_COLOR;
}
export function calendarEventColor(holiday:boolean|undefined,color:unknown):string {
  return holiday?HOLIDAY_COLOR:JOB_COLORS[normalizeJobColor(color)].hex;
}
export function holidayTitle(date:string,names:Readonly<Record<string,string>>,fallback:Readonly<Record<string,string>>={}):string {
  const name=names[date];
  return typeof name==='string'&&name.trim()&&!['วันหยุด','วันหยุดบริษัท'].includes(name.trim())?name.trim():fallback[date]||'วันหยุดบริษัท (ยังไม่ได้ระบุชื่อ)';
}
export type JobStatus = 'unassigned' | 'assigned' | 'in_progress' | 'completed' | 'cancelled';
export const JOB_STATUS: Record<JobStatus, string> = {
  unassigned: 'รอจัดทีม', assigned: 'จัดทีมแล้ว', in_progress: 'กำลังดำเนินงาน', completed: 'เสร็จสิ้น', cancelled: 'ยกเลิก',
};
export type JobDraft = {
  title: string; project: string; location: string; details: string;
  startDate: string; startTime: string; endDate: string; endTime: string;
  status: JobStatus;
  holiday?: boolean; color?: JobColor;
};
export type JobFields = {
  title: string; project: string; location: string; details: string;
  startsAt: number; endsAt: number; status: JobStatus; holiday?:boolean; color?:JobColor;
};
export type CalendarJob = JobFields & { id: string; revision: string };
export function jobDate(instant: number): string {
  return new Date(instant + OFFSET).toISOString().slice(0, 10);
}
export function jobTime(instant: number): string {
  return new Date(instant + OFFSET).toISOString().slice(11, 16);
}
export function jobInstant(date: string, time = '00:00'): number {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time))
    throw new Error('กรุณาระบุวันที่และเวลาให้ครบ');
  const ms = Date.parse(date + 'T' + time + ':00+07:00');
  if (!Number.isFinite(ms) || jobDate(ms) !== date || jobTime(ms) !== time)
    throw new Error('วันที่หรือเวลาไม่ถูกต้อง');
  return ms;
}
export function monthShift(month: string, offset: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + offset, 1)).toISOString().slice(0, 7);
}
export function monthRange(month: string) {
  return { from: jobInstant(month + '-01'), until: jobInstant(monthShift(month, 1) + '-01') };
}
export function calendarDays(month: string): string[] {
  const { from, until } = monthRange(month);
  const weekday = new Date(from + OFFSET).getUTCDay();
  const leading = (weekday + 6) % 7; // Monday first
  const count = (until - from) / JOB_DAY_MS;
  const cells = Math.ceil((leading + count) / 7) * 7;
  return Array.from({ length: cells }, (_, index) => jobDate(from + (index - leading) * JOB_DAY_MS));
}
export function overlaps(job: Pick<JobFields,'startsAt'|'endsAt'>, from: number, until: number) {
  return job.startsAt < until && job.endsAt > from;
}
export function jobsOnDay<T extends Pick<JobFields,'startsAt'|'endsAt'>>(jobs: T[], date: string): T[] {
  const from = jobInstant(date);
  return jobs.filter(job => overlaps(job, from, from + JOB_DAY_MS));
}
export function blankJob(date: string): JobDraft {
  return { title: '', project: '', location: '', details: '', startDate: date, endDate: date, startTime: '08:00', endTime: '17:00', status: 'unassigned', color:DEFAULT_JOB_COLOR };
}
export function jobDraft(job: JobFields): JobDraft {
  return { title: job.title, project: job.project, location: job.location, details: job.details,
    startDate: jobDate(job.startsAt), startTime: jobTime(job.startsAt), endDate: jobDate(job.endsAt), endTime: jobTime(job.endsAt), status: job.status, holiday:job.holiday===true, color:normalizeJobColor(job.color) };
}
export function validateJob(draft: JobDraft): JobFields {
  const {title, project, location, details} = Object.fromEntries(
    (['title','project','location','details'] as const).map(key => [key, draft[key].trim()])
  ) as Pick<JobFields,'title'|'project'|'location'|'details'>;
  if (!title || title.length > 150 || project.length > 150 || location.length > 200 || details.length > 2000)
    throw new Error('กรุณาระบุชื่องาน และตรวจสอบความยาวของข้อมูล');
  if (!Object.hasOwn(JOB_STATUS, draft.status)) throw new Error('สถานะงานไม่ถูกต้อง');
  const startsAt = jobInstant(draft.startDate, draft.startTime);
  const endsAt = jobInstant(draft.endDate, draft.endTime);
  if (endsAt <= startsAt) throw new Error('วันและเวลาสิ้นสุดต้องหลังเวลาเริ่มงาน หากข้ามเที่ยงคืนให้เลือกวันที่ถัดไป');
  if (endsAt - startsAt > MAX_JOB_DAYS * JOB_DAY_MS) throw new Error('ระยะเวลาของงานต้องไม่เกิน 366 วัน');
  if(draft.color!==undefined&&(!Object.hasOwn(JOB_COLORS,draft.color)))throw new Error('สีนี้ไม่สามารถใช้กับกำหนดการได้');
  return {title, project, location, details, startsAt, endsAt, status: draft.status,...(draft.holiday ? {holiday:true} : {}),color:normalizeJobColor(draft.color)};
}

/** Every calendar date touched by the job, excluding an exact midnight end. */
export function jobAssignmentDates(startsAt:number,endsAt:number):string[]{
 if(!Number.isFinite(startsAt)||!Number.isFinite(endsAt)||endsAt<=startsAt||endsAt-startsAt>MAX_JOB_DAYS*JOB_DAY_MS)throw new Error('ช่วงวันและเวลาไม่ถูกต้อง');
 const first=jobInstant(jobDate(startsAt)),last=jobInstant(jobDate(endsAt-1));
 return Array.from({length:(last-first)/JOB_DAY_MS+1},(_,i)=>jobDate(first+i*JOB_DAY_MS));
}

export function eventHolidays(jobs:readonly Pick<JobFields,'startsAt'|'endsAt'|'status'|'title'|'holiday'>[]){
 const names=new Map<string,Set<string>>();
 for(const job of jobs){
  if(!job.holiday||job.status==='cancelled')continue;
  for(const date of jobAssignmentDates(job.startsAt,job.endsAt)){
   if(!names.has(date))names.set(date,new Set());
   names.get(date)!.add(job.title);
  }
 }
 return names;
}
