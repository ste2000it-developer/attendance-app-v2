import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Info,
  History,
  X,
} from 'lucide-react';
import './history.css';
import { useSheetSwipe } from './useSheetSwipe';
import type { LiveAccount } from './liveAccount';
import {useReportHolidays} from './liveReports';
import { attendanceCycleMonth, attendanceCycleBounds, cycleTimecard, toThaiDate, attendanceElapsedMinutes, type AttendanceRecord } from './domain/attendanceRules';

type DayStatus = 'work' | 'leave' | 'holiday';
type DayEntry = {
  status: DayStatus;
  checkIn?: string;
  checkOut?: string;
  minutes?: number;
  note?: string;
  manualIn?:boolean;
  manualOut?:boolean;
  outDate?:string;
};

const statusLabels: Record<DayStatus, string> = {
  work: 'ทำงานครบ',
  leave: 'ลางาน',
  holiday: 'วันหยุด',
};

// Visual-design examples only. These are NOT Firestore attendance records.
const sampleEntries: Record<number, DayEntry> = {};
const regularDays = [1, 2, 3, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 17, 19, 20, 22, 24, 26];
for (const day of regularDays) {
  sampleEntries[day] = {
    status: 'work',
    checkIn: '08:30',
    checkOut: day === 26 ? '17:40' : '17:30',
    minutes: day === 26 ? 550 : 540,
  };
}
for (const day of [4, 11, 18]) {
  sampleEntries[day] = { status: 'holiday', note: 'วันหยุด (ตัวอย่าง)' };
}
sampleEntries[16] = { status: 'leave', note: 'วันลาที่ได้รับอนุมัติ (ตัวอย่าง)' };
sampleEntries[21] = { status: 'work', checkIn: '08:30', checkOut: '20:00', minutes: 690 };
sampleEntries[23] = { status: 'work', checkIn: '08:30', checkOut: '20:00', minutes: 690 };
sampleEntries[25] = {
  status: 'work',
  checkIn: '08:00',
  checkOut: '16:00',
  minutes: 480,
  note: 'ทำงานวันอาทิตย์ (ตัวอย่าง)',
};

const weekdays = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

const thaiMonth = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const thaiFullDate = new Intl.DateTimeFormat('en-GB', {day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'});

function todayInBangkok() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (name: string) => Number(parts.find((item) => item.type === name)?.value ?? 0);
  return { year: part('year'), month: part('month') - 1, day: part('day') };
}

function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remain = minutes % 60;
  return remain ? hours + ' ชม. ' + remain + ' นาที' : hours + ' ชม.';
}

function formatPunchDuration(minutes: number) {
  return Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0');
}

function HistoryPage({onBack,account,records=[],loading=false,error='',initialDate,sandbox=false}:{sandbox?:boolean;initialDate?:string;onBack:()=>void;account?:LiveAccount;uid?:string;records?:AttendanceRecord[];loading?:boolean;error?:string}) {
  const [monthDate, setMonthDate] = useState(() => {
    return new Date(attendanceCycleMonth(initialDate||toThaiDate(new Date()))+'-01T12:00:00Z');
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(()=>initialDate??null);
  const [dayClosing,setDayClosing]=useState(false);
  const closeDay=()=>setDayClosing(true);
  const swipe=useSheetSwipe(closeDay,dayClosing);
  useEffect(()=>{if(!dayClosing)return;const timer=window.setTimeout(()=>{setSelectedDay(null);setDayClosing(false);},window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:280);return()=>window.clearTimeout(timer);},[dayClosing]);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const year = monthDate.getUTCFullYear();
  const month = monthDate.getUTCMonth();
  const isSampleMonth = !account && !sandbox && year === 2026 && month === 9;
  const holidays=useReportHolidays(year,!!account&&!sandbox);
  const bounds=attendanceCycleBounds(year,month+1);
  const days=cycleTimecard(year,month+1,[]).map(row=>row.date);
  const entries:Record<string,DayEntry>={};
  if(isSampleMonth)for(const iso of days){
    const sample=sampleEntries[Number(iso.slice(-2))];
    if(sample)entries[iso]=sample;
  }
  if(account||sandbox){
    const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    for(const row of records){
      if(row.date<bounds.from||row.date>bounds.through)continue;
      entries[row.date]={status:'work',checkIn:row.checkIn?fmt.format(new Date(row.checkIn)):undefined,checkOut:row.checkOut?fmt.format(new Date(row.checkOut)):undefined,minutes:attendanceElapsedMinutes(row)??undefined,manualIn:row.manualIn,manualOut:row.manualOut,outDate:row.checkOut?toThaiDate(row.checkOut):undefined,note:row.hrCorrectedIn||row.hrCorrectedOut?'บันทึก/แก้ไขเวลาโดย HR'+(!row.checkIn||!row.checkOut?' · เวลาไม่ครบ':''):row.manualIn||row.manualOut?'เวลาที่กรอกย้อนหลังเดิม':row.checkOut?'บันทึกจากระบบตอกบัตร':'ยังไม่ได้ตอกออก'};
    }
  }
  const today = todayInBangkok();
  const allEntries = Object.values(entries) as DayEntry[];
  const workedDays = allEntries.filter((entry) => entry.status === 'work').length;
  const totalMinutes = allEntries.reduce((sum, entry) => sum + (entry.minutes ?? 0), 0);
  const selectedEntry = selectedDay === null ? undefined : entries[selectedDay];
  const selectedReason=account&&!sandbox&&selectedDay?holidays.reason(selectedDay,account.workPattern):'';
  const selectedStatus = selectedEntry?.status ?? (selectedReason?'holiday':'empty');
  const selectedISO = selectedDay??'';
  const todayISO = today.year + '-' + String(today.month + 1).padStart(2, '0') + '-' + String(today.day).padStart(2, '0');
  useEffect(() => {
    if (selectedDay === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape'){event.preventDefault();closeDay();return;}
      if(event.key!=='Tab')return;
      const panel=closeButtonRef.current?.closest('.history-popup');
      const controls=Array.from(panel?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),[tabindex="0"]')??[]).filter(el=>el.getClientRects().length>0);
      if(!controls.length)return;
      const first=controls[0],last=controls[controls.length-1];
      if(!panel?.contains(document.activeElement)||(event.shiftKey&&document.activeElement===first)||(!event.shiftKey&&document.activeElement===last)){event.preventDefault();(event.shiftKey?last:first).focus({preventScroll:true});}
    };
    document.addEventListener('keydown', onKeyDown);
    closeButtonRef.current?.focus({preventScroll:true});
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus({preventScroll:true});
    };
  }, [selectedDay]);

  const changeMonth = (offset: number) => {
    setSelectedDay(null);
    setMonthDate(new Date(Date.UTC(year, month + offset, 1)));
  };

  const openDay = (day: string, element: HTMLButtonElement) => {
    previousFocusRef.current = element;
    setSelectedDay(day);
  };

  return (
    <main className="history-page">
      <header className="history-heading">
        <button type="button" className="history-heading__back" onClick={onBack} aria-label="กลับหน้าหลัก">
          <ArrowLeft size={23} strokeWidth={1.9} aria-hidden="true" />
        </button>
        <span className="history-heading__icon" aria-hidden="true">
          <History size={23} strokeWidth={1.9} />
        </span>
        <div>
          <h1>ประวัติการทำงาน</h1>
          <p>บัตรตอกเวลารอบวันที่ 25–24</p>
        </div>
      </header>

      <div className="history-demo-notice" role="status">
        <Info size={17} aria-hidden="true" />
        <span>{account?(error|| (loading?'กำลังโหลดประวัติ':'ข้อมูลตอกบัตรจริง · หากเวลาไม่ครบ กรุณาติดต่อ HR')):'ตัวอย่างเพื่อทดลองดีไซน์ · ยังไม่เชื่อมข้อมูลจริง'}</span>
      </div>

      <div className="history-month-select" aria-label="เลือกเดือนที่ต้องการดู">
        <button type="button" onClick={() => changeMonth(-1)} aria-label="เดือนก่อนหน้า">
          <ChevronLeft size={22} />
        </button>
        <strong aria-live="polite">{thaiMonth.format(monthDate)}</strong>
        <button type="button" onClick={() => changeMonth(1)} aria-label="เดือนถัดไป">
          <ChevronRight size={22} />
        </button>
      </div>

      <section className="history-timecard" aria-label={account?"บัตรตอกเวลาประจำเดือน":"บัตรตอกเวลาประจำเดือน (ข้อมูลตัวอย่าง)"}>
        <div className="history-timecard__holes" aria-hidden="true">
          {Array.from({ length: 11 }, (_, index) => <span key={index} />)}
        </div>
        <div className="history-timecard__heading">
          <span className="history-timecard__eyebrow">EMPLOYEE TIME CARD</span>
          <h2>บัตรบันทึกเวลา</h2>
          <span className="history-timecard__record">MONTHLY RECORD · {String(month + 1).padStart(2, '0')} / {year}</span>
        </div>
        <div className="history-timecard__fields">
          <div>
            <span>ชื่อพนักงาน / EMPLOYEE</span>
            <strong>{account?[account.firstName,account.lastName].filter(Boolean).join(' '):'พนักงานตัวอย่าง'}</strong>
          </div>
          <div>
            <span>รหัสพนักงาน / ID</span><strong>{account?.code||'—'}</strong>
          </div>
          <div>
            <span>รอบบัตรตอก / PERIOD</span>
            <strong>{bounds.from.split('-').reverse().join('/')} – {bounds.through.split('-').reverse().join('/')}</strong>
          </div>
        </div>

        <div className="history-timecard__table" aria-label="รายการลงเวลาแต่ละวัน">
            <div className="history-timecard__row history-timecard__row--header" aria-hidden="true">
              <span>วันที่</span>
              <span>เข้างาน</span>
              <span>ออกงาน</span>
            </div>
            {days.map((day) => {
              const record = entries[day];
              const date = new Date(day+'T12:00:00Z');
              const isFuture = day > todayISO;
              const reason=account&&!sandbox?holidays.reason(day,account.workPattern):'';
              const status = record?.status ?? (reason?'holiday':'empty');
              const explanation = record
                ? statusLabels[status as DayStatus]
                : reason || (isFuture ? 'ยังไม่ถึงวัน' : 'ไม่มีข้อมูล');
              return (
                <button
                  key={day}
                  type="button"
                  className={'history-timecard__row history-timecard__row--entry history-timecard__row--' + status
                    + (isFuture ? ' history-timecard__row--future' : '')}
                  onClick={(event) => openDay(day, event.currentTarget)}
                  aria-label={thaiFullDate.format(date) + ' — ' + explanation + (account?' กดเพื่อดูรายละเอียด':' (ข้อมูลตัวอย่าง) กดเพื่อดูรายละเอียด')}
                >
                  <span className="history-timecard__date">
                    <strong>{day.slice(8,10)}/{day.slice(5,7)}</strong>
                    <small>{weekdays[date.getUTCDay()]}</small>
                  </span>
                  {status === 'holiday' || status === 'leave' ? (
                    <span className="history-timecard__special">{explanation}</span>
                  ) : <>
                    <span className="history-timecard__stamp">{record?.manualIn&&<small aria-label="กรอกย้อนหลัง">*</small>}{record?.checkIn ?? '—'}</span>
                    <span className="history-timecard__stamp">{record?.manualOut&&<small aria-label="กรอกย้อนหลัง">*</small>}{record?.checkOut ?? '—'}</span>
                  </>}
                </button>
              );
            })}
          </div>

        <div className="history-timecard__summary" aria-label="สรุปเวลาประจำเดือน">
          <div>
            <strong>{(account&&!loading&&!error)||isSampleMonth||sandbox ? workedDays : '—'}</strong>
            <span>วันทำงาน</span>
          </div>
          <div>
            <strong>{(account&&!loading&&!error)||isSampleMonth||sandbox ? formatPunchDuration(totalMinutes) : '—'}</strong>
            <span>ชั่วโมงรวม</span>
          </div>
        </div>
      </section>

      <p className="history-tap-hint">แตะวันที่บนบัตรเพื่อดูรายละเอียดเวลาเข้า–ออกงาน{!account?' (ข้อมูลตัวอย่าง)':''}</p>
      <p className="history-footer-note">{account?'* เวลาที่กรอกย้อนหลังเดิม · การแก้ไขเวลาทำได้โดย HR เท่านั้น':'ตัวเลขและสถานะทั้งหมดเป็นข้อมูลจำลอง ไม่ใช่ประวัติการทำงานจริง'}</p>

      {selectedDay !== null && (
        <div
          className={'history-popup-overlay'+(dayClosing?' is-closing':'')}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDay();
          }}
        >
          <section
            className="history-popup"
            role="dialog"
            aria-modal="true"
            aria-labelledby="history-popup-title"
            aria-describedby="history-popup-description"
            {...swipe}
          >
            <div className="history-popup__handle" data-sheet-drag aria-hidden="true" />
            <div className="history-popup__heading" data-sheet-drag>
              <div>
                <h2 id="history-popup-title">
                  {thaiFullDate.format(new Date(selectedDay+'T12:00:00Z'))}
                </h2>
                <p id="history-popup-description">รายละเอียดประจำวัน{!account?' · ข้อมูลตัวอย่าง':''}</p>
              </div>
              <button
                className="history-popup__close"
                type="button"
                ref={closeButtonRef}
                aria-label="ปิดรายละเอียด"
                disabled={dayClosing} onClick={closeDay}
              >
                <X size={21} />
              </button>
            </div>

            <div className={'history-popup__status history-popup__status--' + selectedStatus}>
              <span className="history-popup__status-dot" aria-hidden="true" />
              {selectedEntry ? (selectedEntry.status==='work'&&(!selectedEntry.checkIn||!selectedEntry.checkOut)?'ข้อมูลเวลาไม่ครบ':statusLabels[selectedStatus as DayStatus]) : selectedReason || 'ยังไม่มีข้อมูล'}
            </div>

            {selectedEntry?.checkIn || selectedEntry?.checkOut ? (
              <>
                <div className="history-popup__times">
                  <div>
                    <span>เวลาเข้างาน</span>
                    <strong>{selectedEntry.checkIn ?? '—'}</strong>
                  </div>
                  <div>
                    <span>เวลาออกงาน</span>
                    <strong>{selectedEntry.checkOut ?? '—'}</strong>
                    {selectedEntry.outDate&&selectedEntry.outDate!==selectedISO&&<small className="history-out-date">วันที่ออก {selectedEntry.outDate.split('-').reverse().join('/')}</small>}
                  </div>
                </div>
                {selectedEntry?.minutes !== undefined && <div className="history-popup__line">
                  <span>ชั่วโมงทำงานรวม</span>
                  <strong>{formatDuration(selectedEntry.minutes)}</strong>
                </div>}
                {selectedEntry.note && <p className="history-popup__note">{selectedEntry.note}</p>}
              </>
            ) : (
              <p className="history-popup__empty">
                {selectedEntry?.note
                  ?? (account?'ยังไม่มีรายการตอกบัตรของวันนี้':'ยังไม่มีรายการเวลาเข้างานหรือออกงานในข้อมูลตัวอย่างของวันนี้')}
              </p>
            )}
            <button className="history-popup__done" type="button" disabled={dayClosing} onClick={closeDay}>
              ปิดรายละเอียด
            </button>
          </section>
        </div>
      )}
    </main>
  );
}

export default HistoryPage;
