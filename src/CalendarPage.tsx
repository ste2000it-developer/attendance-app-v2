import {dailyJobLabel,jobsOverlapOnDate} from '../functions/job-time-windows.mjs';
import {planTeam} from '../functions/reschedule.mjs';
import {toThaiDate,type EmployeeWorkPattern} from './domain/attendanceRules';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Info,
  MapPin,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import './calendar.css';
import { useSheetSwipe } from './useSheetSwipe';
import {useCompanyHolidayCalendar} from './liveReports';
import {resolveHolidayContext} from '../functions/company-holidays.mjs';
import type { Assignment } from './liveAssignments';
import {useJobCalendar} from './liveJobCalendar';
import {jobInstant,JOB_DAY_MS,jobsOnDay,jobAssignmentDates,jobDate,jobDraft,validateJob,calendarEventColor,eventHolidays,type CalendarJob,type JobDraft,type JobColor} from './domain/jobCalendar';
import CalendarJobComposer,{demoPeople,type CreateCalendarJob} from './CalendarJobComposer';
import CalendarJobEditor from './CalendarJobEditor';
import {COMPANY_HOLIDAYS_2026} from './domain/companyHolidays2026';
import JobTeamEditor,{type TeamSource} from './JobTeamEditor';

type WorkEvent = {
  id: string;
  title: string;
  time: string;
  location?: string;
  note?: string;
  own?: boolean;
  job?: CalendarJob;
  holiday?:boolean;
  color?:JobColor;
};

// Design preview only: no Firestore job assignments or real schedules yet.
// Unlike History, Calendar never displays attendance, leave or work-hour totals.
const sampleSchedules: Record<number, WorkEvent[]> = {
  21: [
    { id: 'demo-21', title: 'ประชุมวางแผนงาน', time: '09:00 – 10:00', location: 'ห้องประชุม (ตัวอย่าง)' },
  ],
  23: [
    { id: 'demo-23', title: 'ตรวจสอบหน้างาน', time: '09:30 – 12:00', location: 'สถานที่ปฏิบัติงาน (ตัวอย่าง)' },
  ],
  28: [
    { id: 'demo-28', title: 'ประชุมติดตามความคืบหน้า', time: '13:00 – 14:00', location: 'ห้องประชุม (ตัวอย่าง)' },
  ],
  29: [
    { id: 'demo-29-1', title: 'ตรวจความพร้อมอุปกรณ์', time: '09:00 – 11:00', location: 'พื้นที่ปฏิบัติงาน (ตัวอย่าง)' },
    { id: 'demo-29-2', title: 'ประสานงานโครงการ', time: '14:00 – 15:00', note: 'ตรวจสอบรายละเอียดงานที่ได้รับมอบหมาย (ตัวอย่าง)' },
  ],
  30: [
    { id: 'demo-30', title: 'ตรวจสอบงานประจำวัน', time: '08:30 – 12:00', location: 'หน้างาน (ตัวอย่าง)' },
  ],
  31: [
    { id: 'demo-31', title: 'สรุปงานประจำสัปดาห์', time: '10:00 – 11:00', location: 'สำนักงาน (ตัวอย่าง)' },
  ],
};

const weekdays = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'] as const;
const monthFormatter = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
});
const dateFormatter = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
function bangkokParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (key: string) => Number(parts.find((item) => item.type === key)?.value ?? 0);
  return { year: part('year'), month: part('month') - 1, day: part('day') };
}

export default function CalendarPage({ now, onClose, live = false, sandbox=false, assignments=[], assignmentReady=false, assignmentError='', canManage=false, editorPreview=false, workPattern='office' }: { now: Date; onClose: () => void; live?: boolean; sandbox?:boolean; assignments?:Assignment[]; assignmentReady?:boolean; assignmentError?:string; canManage?:boolean; editorPreview?:boolean; workPattern?:EmployeeWorkPattern }) {
  const today = bangkokParts(now);
  const [monthDate, setMonthDate] = useState(() => new Date(Date.UTC(today.year, today.month, 1)));
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [dayClosing, setDayClosing] = useState(false);
  const [compose,setCompose]=useState<string|null>(null);
  const [editing,setEditing]=useState<CalendarJob|null>(null);
  const [team,setTeam]=useState<{job:CalendarJob;date:string}|null>(null);
  const [savedNotice,setSavedNotice]=useState('');
  const [demoJobs,setDemoJobs]=useState<CalendarJob[]>([]);
  const [demoAssignments,setDemoAssignments]=useState<Assignment[]>([]);
  const mayCreate=(live&&canManage&&!sandbox)||editorPreview;
  const saveDemo:CreateCalendarJob=async(fields,ids,id)=>{setDemoJobs(old=>[...old,{...fields,id,status:ids.length?'assigned':'unassigned',revision:'demo'}]);setDemoAssignments(old=>[...old,...jobAssignmentDates(fields.startsAt,fields.endsAt).flatMap(date=>ids.map(employeeId=>({id:id+':'+date+':'+employeeId,jobId:id,employeeId,date,title:fields.title,details:fields.details,status:'assigned' as const})))]);};
  const demoConflicts=useCallback((job:{startsAt:number;endsAt:number;id?:string},date:string,id:string)=>demoAssignments.filter(a=>{
    if(a.employeeId!==id||a.date!==date||a.status!=='assigned'||a.jobId===job.id)return false;
    const other=demoJobs.find(j=>j.id===a.jobId);
    return !other||jobsOverlapOnDate(job,other,date);
  }),[demoAssignments,demoJobs]);
  const previewRoster=useCallback((period:{startsAt:number;endsAt:number;dates:string[]})=>demoPeople.map(p=>{
    const conflictDays=period.dates.filter(d=>demoConflicts(period,d,p.id).length).length;
    return {...p,warnings:[...new Set([...p.warnings,...(conflictDays?['เวลาทับซ้อนกับงานอื่น']:[])])],conflictDays:Math.max(p.conflictDays,conflictDays)};
  }),[demoConflicts]);
  const demoTeamSource=useMemo<TeamSource>(()=>({
    load:async(job,date)=>({revision:job.revision,selected:demoAssignments.filter(a=>a.jobId===job.id&&a.date===date&&a.status==='assigned').map(a=>a.employeeId),previous:demoAssignments.filter(a=>a.jobId===job.id&&a.date===jobDate(jobInstant(date)-JOB_DAY_MS)&&a.status==='assigned').map(a=>a.employeeId),people:demoPeople.map(p=>({...p,warnings:[...new Set([...p.warnings,...(demoConflicts(job,date,p.id).length?['เวลาทับซ้อนกับงานอื่น']:[])])]}))}),
    save:async(job,date,_revision,ids)=>{const next=[...demoAssignments.filter(a=>a.jobId!==job.id||a.date!==date),...ids.map(employeeId=>({id:job.id+':'+date+':'+employeeId,jobId:job.id,employeeId,date,title:job.title,details:job.details,status:'assigned' as const}))];setDemoAssignments(next);setDemoJobs(old=>old.map(j=>j.id===job.id?{...j,status:j.status==='assigned'||j.status==='unassigned'?(next.some(a=>a.jobId===j.id&&a.status==='assigned')?'assigned':'unassigned'):j.status}:j));}
  }),[demoAssignments,demoJobs,demoConflicts]);
  const editDemo=(draft:JobDraft,existing:CalendarJob|undefined,cancel:boolean)=>{
    if(!existing)return;
    if(cancel){setDemoJobs(old=>old.map(j=>j.id===existing.id?{...j,status:'cancelled'}:j));setDemoAssignments(old=>old.filter(a=>a.jobId!==existing.id));return;}
    const fields=validateJob(draft);
    const current=demoAssignments.filter(a=>a.jobId===existing.id&&a.status==='assigned');
    const target=planTeam(jobAssignmentDates(existing.startsAt,existing.endsAt),jobAssignmentDates(fields.startsAt,fields.endsAt),current);
    const staffed=target.length>0;
    for(const row of target){
      const matches=(a:Assignment)=>a.employeeId===row.employeeId&&a.date===row.date;
      const before=current.some(matches)?new Set(demoConflicts(existing,row.date,row.employeeId)):new Set();
      if(demoConflicts({...fields,id:existing.id},row.date,row.employeeId).some(a=>!before.has(a)))
        throw Error('เวลาทับซ้อนกับงานอื่น '+row.date);
    }
    setDemoJobs(old=>old.map(j=>j.id===existing.id?{...j,...fields,holiday:!!fields.holiday,status:fields.status==='assigned'||fields.status==='unassigned'?(staffed?'assigned':'unassigned'):fields.status}:j));
    setDemoAssignments(old=>[...old.filter(a=>a.jobId!==existing.id),...target.map(row=>({
      ...row,id:existing.id+':'+row.date+':'+row.employeeId,jobId:existing.id,title:fields.title,details:fields.details,status:'assigned' as const
    }))]);
  };
  const closeDay = () => {
    if (!compose && !editing && !team && selectedDay !== null && !dayClosing) setDayClosing(true);
  };
  const daySwipe = useSheetSwipe(closeDay, dayClosing||!!compose||!!editing||!!team);
  useEffect(() => {
    if (!dayClosing) return;
    const timeout = window.setTimeout(() => {
      setSelectedDay(null);
      setDayClosing(false);
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 360);
    return () => window.clearTimeout(timeout);
  }, [dayClosing]);
  const popupCloseRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const popupRef = useRef<HTMLElement>(null);

  const year = monthDate.getUTCFullYear();
  const month = monthDate.getUTCMonth();
  const companyCalendar=useCompanyHolidayCalendar(year,live&&!editorPreview);
  const monthPrefix = String(year) + '-' + String(month + 1).padStart(2, '0') + '-';
  const companyJobs=useJobCalendar(live,monthPrefix.slice(0,7),0);
  const visibleJobs=editorPreview?demoJobs:companyJobs.rows;
  const holidayContext=resolveHolidayContext(editorPreview&&year===2026
    ?[{dates:Object.keys(COMPANY_HOLIDAYS_2026),names:COMPANY_HOLIDAYS_2026}]
    :companyCalendar.rawCalendars,eventHolidays(visibleJobs));
  const holidayMaps=holidayContext.calendar;
  const holidayNames=new Map(holidayMaps[workPattern]);
  // Scheduling staff see both groups so a technician workday is never hidden
  // merely because office employees are off.
  if(canManage||editorPreview){
    for(const date of new Set([...holidayMaps.office.keys(),...holidayMaps.field.keys()])){
      const office=holidayMaps.office.get(date),field=holidayMaps.field.get(date);
      holidayNames.set(date,office===field?office!:office&&field?office+' (สำนักงาน) / '+field+' (ภาคสนาม)':office?office+' (เฉพาะสำนักงาน)':field+' (เฉพาะภาคสนาม)');
    }
  }
  const ownAssignments=editorPreview?demoAssignments.filter(a=>a.employeeId==='demo-self'):assignments;
  const confirmedJobs=editorPreview||(companyJobs.confirmed&&!companyJobs.error);
  const schedules: Record<number, WorkEvent[]> = (live||editorPreview) ? Object.fromEntries([...holidayNames].filter(([d]) => d.startsWith(monthPrefix)).map(([d,title]) => [Number(d.slice(8)), [{id:d,title,time:'ตลอดวัน',holiday:true}]])) : year === 2026 && month === 9 ? Object.fromEntries(Object.entries(sampleSchedules).map(([day,events])=>[day,[...events]])) : {};
  if(sandbox){const iso=toThaiDate(now);if(iso.startsWith(monthPrefix))(schedules[Number(iso.slice(-2))]??=[]).push({id:'sandbox-today',title:'ตรวจสอบหน้างาน (ทดลอง)',time:'08:00 – 17:00',location:'สำนักงานทดสอบ'});}
  if((live||editorPreview)&&confirmedJobs){for(let day=1;day<=new Date(Date.UTC(year,month+1,0)).getUTCDate();day++){const date=monthPrefix+String(day).padStart(2,'0');for(const job of jobsOnDay(visibleJobs,date)){if(job.status==='cancelled')continue;const own=ownAssignments.some(a=>a.jobId===job.id&&a.date===date&&a.status==='assigned');const officeOff=holidayContext.events.office.get(date)?.has(job.title),fieldOff=holidayContext.events.field.get(date)?.has(job.title);const holiday=!!job.holiday&&(canManage||editorPreview?!!(officeOff||fieldOff):!!(workPattern==='office'?officeOff:fieldOff));const suffix=job.holiday&&!!officeOff!==!!fieldOff?(officeOff?' (เฉพาะสำนักงาน)':' (เฉพาะภาคสนาม)'):'';(schedules[day]??=[]).push({id:job.id+':'+date,holiday,title:job.holiday?'วันหยุดบริษัท · '+job.title+suffix:job.title,time:dailyJobLabel(job,date),location:job.location,own,job,color:job.color,note:[job.project,job.details].filter(Boolean).join('\n')});}}}
  if(live){for(const row of assignments){if(row.status!=='assigned'||!row.date.startsWith(monthPrefix)||(row.jobId&&companyJobs.confirmed&&!companyJobs.error&&companyJobs.rows.some(j=>j.id===row.jobId&&j.status!=='cancelled')))continue;const day=Number(row.date.slice(8));(schedules[day]??=[]).push({id:row.id,title:row.title,time:'งานประจำวัน',note:row.details});}}
  const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const selectedDate = selectedDay === null ? null : new Date(Date.UTC(year, month, selectedDay));
  const selectedEvents = selectedDay === null ? [] : (schedules[selectedDay] ?? []);
  const agenda = Object.entries(schedules)
    .flatMap(([day, events]) => events.map((event) => ({ day: Number(day), event })))
    .sort((a, b) => a.day - b.day || a.event.time.localeCompare(b.event.time));
  const previewAgenda = agenda
    .filter(({ day }) => year > today.year
      || (year === today.year && (month > today.month || (month === today.month && day >= today.day))))
    .slice(0, 3);

  useEffect(() => {
    if (selectedDay === null) return;
    const popup = popupRef.current;
    popupCloseRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if(document.querySelector('.calendar-compose[open],.eng-dialog[open],.calendar-delete-confirm[open],.attendance-picker-sheet[open]'))return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDay();
      }
      if (event.key !== 'Tab' || !popup) return;
      const buttons = Array.from(popup.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      if (!buttons.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [selectedDay]);

  const changeMonth = (offset: number) => {
    setMonthDate(new Date(Date.UTC(year, month + offset, 1)));
    setSelectedDay(null);
  };
  const openDay = (day: number, button: HTMLButtonElement) => {
    previousFocusRef.current = button;
    setDayClosing(false);
    setSavedNotice('');
    setSelectedDay(day);
  };
  const goToToday = (button: HTMLButtonElement) => {
    setMonthDate(new Date(Date.UTC(today.year, today.month, 1)));
    openDay(today.day, button);
  };

  return (
    <main className="calendar-page">
      <header className="calendar-heading" data-sheet-drag>
        <span className="calendar-heading__icon" aria-hidden="true">
          <CalendarDays size={24} strokeWidth={1.9} />
        </span>
        <div className="calendar-heading__title">
          <h1 id="calendar-popup-title">ปฏิทินกำหนดการงาน</h1>
          <p>ดูปฏิทินบริษัทและงานที่ได้รับมอบหมาย</p>
        </div>
        <button className="calendar-today" type="button" onClick={(event) => goToToday(event.currentTarget)} aria-label="กลับไปวันที่วันนี้">
          <RotateCcw size={16} strokeWidth={2} aria-hidden="true" />
          วันนี้
        </button>
        <button className="calendar-close" type="button" onClick={onClose} aria-label="ปิดปฏิทิน">
          <X size={23} aria-hidden="true" />
        </button>
      </header>

      <div className="calendar-demo-notice" role="status">
        <Info size={17} aria-hidden="true" />
        <span>{live ? (assignmentError||(companyJobs.error?'ปฏิทินบริษัทยังไม่พร้อม · แสดงงานเดิม':!assignmentReady||!companyJobs.confirmed?'กำลังโหลดงาน...':companyCalendar.error?'ไม่สามารถโหลดวันหยุดบริษัทได้':!companyCalendar.ready?'กำลังโหลดวันหยุดบริษัท...':companyCalendar.synced.has(year)?'วันหยุดตามที่บริษัทกำหนด':'ปีนี้ยังไม่ได้กำหนดวันหยุดบริษัท')) : 'กำหนดการตัวอย่าง · ยังไม่เชื่อมข้อมูลงานจริง'}</span>
      </div>

      <section className="calendar-month-card" aria-label="ปฏิทินกำหนดการรายเดือน">
        <div className="calendar-month-nav">
          <button type="button" onClick={() => changeMonth(-1)} aria-label="เดือนก่อนหน้า">
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <strong aria-live="polite">{monthFormatter.format(monthDate)}</strong>
          <button type="button" onClick={() => changeMonth(1)} aria-label="เดือนถัดไป">
            <ChevronRight size={22} aria-hidden="true" />
          </button>
        </div>

        <div className="calendar-weekdays" aria-hidden="true">
          {weekdays.map((weekday) => <span key={weekday}>{weekday}</span>)}
        </div>
        <div className="calendar-grid" role="group" aria-label="เลือกวันที่เพื่อดูกำหนดการ">
          {cells.map((day, index) => {
            if (day === null) {
              return <span className="calendar-empty-cell" key={'empty-' + index} aria-hidden="true" />;
            }
            const date = new Date(Date.UTC(year, month, day));
            const isToday = today.year === year && today.month === month && today.day === day;
            const events = schedules[day] ?? [];
            const hasSchedule = events.length > 0;
            const colors=[...new Set(events.map(event=>calendarEventColor(event.holiday,event.color)))];
            const selected = selectedDay === day;
            return (
              <button
                key={day}
                type="button"
                className={'calendar-day'
                  + (hasSchedule ? ' calendar-day--scheduled' : '')
                  + (isToday ? ' calendar-day--today' : '')
                  + (selected ? ' calendar-day--selected' : '')}
                aria-pressed={selected}
                aria-label={dateFormatter.format(date) + (live ? (hasSchedule ? ' · มีกำหนดการ '+events.length+' รายการ' : ' · ไม่มีกำหนดการ') : (hasSchedule ? ' · มีกำหนดการ ' + events.length + ' รายการ (ตัวอย่าง)' : ' · ไม่มีกำหนดการตัวอย่าง'))}
                onClick={(event) => openDay(day, event.currentTarget)}
              >
                <span className="calendar-day__number">{day}</span>
                <span className="calendar-day__markers" aria-hidden="true">{colors.map(color=><i key={color} className="calendar-day__marker calendar-day__marker--scheduled" style={{backgroundColor:color}}/> )}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="calendar-legend" aria-label="คำอธิบายปฏิทิน">
        <span><i className="calendar-legend__dot" style={{backgroundColor:calendarEventColor(false,undefined)}}/>กำหนดการงาน (เลือกสีได้)</span>
        <span><i className="calendar-legend__dot" style={{backgroundColor:calendarEventColor(true,undefined)}}/>วันหยุดบริษัท</span>
        <span><i className="calendar-legend__today" />วันนี้</span>
      </div>

      <section className="calendar-agenda" aria-label="กำหนดการที่กำลังจะถึง">
        <h2>{live ? 'กำหนดการที่กำลังจะถึง' : <>กำหนดการที่กำลังจะถึง <small>(ตัวอย่าง)</small></>}</h2>
        {previewAgenda.length > 0 ? (
          <div className="calendar-agenda__list">
            {previewAgenda.map(({ day, event }) => (
              <div className="calendar-agenda__item" key={event.id}>
                <span className="calendar-agenda__date">
                  <strong>{String(day).padStart(2, '0')}</strong>
                  <small>{String(month + 1).padStart(2,'0')}/{year}</small>
                </span>
                <div className="calendar-agenda__content">
                  <strong><i className="calendar-agenda-dot" style={{backgroundColor:calendarEventColor(event.holiday,event.color)}}/>{event.title}</strong>
                  <span><Clock3 size={14} aria-hidden="true" />{event.time}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="calendar-agenda__empty">{live ? 'ไม่มีกำหนดการที่บันทึกไว้ในช่วงที่เหลือของเดือน' : 'ไม่มีกำหนดการตัวอย่างที่กำลังจะถึงในเดือนนี้'}</div>
        )}
      </section>

      <p className="calendar-footer-note">{live ? (mayCreate?'เลือกวันที่เพื่อเพิ่มกำหนดการและผู้รับผิดชอบ':'กำหนดการบริษัท งานที่ได้รับมอบหมาย และวันหยุด · ดูข้อมูลได้อย่างเดียว') : 'งานและเวลาทั้งหมดเป็นข้อมูลตัวอย่าง ไม่ใช่กำหนดการมอบหมายงานจริง'}</p>

      {selectedDay !== null && selectedDate && createPortal(
        <div
          className={'calendar-day-overlay' + (dayClosing ? ' is-closing' : '')}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDay();
          }}
        >
          <section
            className="calendar-day-popup"
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-day-popup-title"
            ref={popupRef}
            {...daySwipe}
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget &&
                  event.animationName === 'calendar-sheet-exit' && dayClosing) {
                setSelectedDay(null);
                setDayClosing(false);
              }
            }}
          >
            <div className="calendar-day-popup__handle" data-sheet-drag aria-hidden="true" />
            <div className="calendar-day-popup__heading" data-sheet-drag>
              <div>
                <span>{live ? 'กำหนดการประจำวัน' : 'กำหนดการประจำวัน · ข้อมูลตัวอย่าง'}</span>
                <h2 id="calendar-day-popup-title">{dateFormatter.format(selectedDate)}</h2>
              </div>
              <button
                className="calendar-day-popup__close"
                ref={popupCloseRef}
                type="button"
                onClick={closeDay}
                aria-label="ปิดรายละเอียดกำหนดการ"
              >
                <X size={21} aria-hidden="true" />
              </button>
            </div>

            {mayCreate&&<button className="calendar-add-schedule" type="button" disabled={!confirmedJobs} onClick={()=>{setSavedNotice('');setCompose(monthPrefix+String(selectedDay).padStart(2,'0'));}}><Plus size={20}/> เพิ่มกำหนดการ</button>}
            {savedNotice&&<p className="calendar-save-notice" role="status">{savedNotice}</p>}
            {selectedEvents.length > 0 ? (
              <div className="calendar-event-list">
                {selectedEvents.map((event) => (
                  <article className="calendar-event" key={event.id}>
                    <div className="calendar-event__heading">
                      <span className="calendar-event__indicator" style={{backgroundColor:calendarEventColor(event.holiday,event.color)}} aria-hidden="true" />
                      <strong>{event.title}</strong>
                      {event.own&&<span className="calendar-own-badge">งานของคุณ</span>}
                    </div>
                    <div className="calendar-event__meta">
                      <span><Clock3 size={16} aria-hidden="true" />{event.time}</span>
                      {event.location && <span><MapPin size={16} aria-hidden="true" />{event.location}</span>}
                    </div>
                    {event.note && <p className="calendar-event__note">{event.note}</p>}
                    {mayCreate&&event.job&&<div className="calendar-job-actions"><button type="button" disabled={!confirmedJobs} onClick={()=>{setSavedNotice('');setEditing(event.job!);}}>แก้ไขกำหนดการ</button><button type="button" disabled={!confirmedJobs} onClick={()=>{setSavedNotice('');setTeam({job:event.job!,date:monthPrefix+String(selectedDay).padStart(2,'0')});}}>แก้ไขผู้รับผิดชอบ</button></div>}
                  </article>
                ))}
              </div>
            ) : (
              <p className="calendar-detail__empty">{live ? 'ไม่มีกำหนดการสำหรับวันนี้' : 'ไม่มีกำหนดการงานตัวอย่างสำหรับวันนี้'}</p>
            )}

            <button className="calendar-day-popup__done" type="button" onClick={closeDay}>
              ปิดรายละเอียด
            </button>
          </section>
        </div>,
        document.querySelector('.app-shell') ?? document.body,
      )}
      {editing&&mayCreate&&<CalendarJobEditor initial={jobDraft(editing)} existing={editing} canWrite={confirmedJobs} previewSave={editorPreview?editDemo:undefined} onDismiss={()=>setEditing(null)} onSaved={(message,date)=>{setEditing(null);setMonthDate(new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7))-1,1)));setSelectedDay(Number(date.slice(8)));setSavedNotice(message);}}/>}
      {team&&mayCreate&&<JobTeamEditor job={team.job} date={team.date} provider={editorPreview?demoTeamSource:undefined} onClose={()=>setTeam(null)} onSaved={()=>{setTeam(null);setSavedNotice('บันทึกผู้รับผิดชอบเรียบร้อย');}}/>}
      {compose&&mayCreate&&<CalendarJobComposer key={compose} date={compose} preview={editorPreview} savePreview={saveDemo} previewRoster={previewRoster} onClose={()=>setCompose(null)} onSaved={()=>{setCompose(null);setSavedNotice(editorPreview?'บันทึกกำหนดการทดลองแล้ว':'บันทึกกำหนดการเรียบร้อย');}}/>}
    </main>
  );
}
