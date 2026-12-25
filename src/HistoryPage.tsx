import {isClock24} from './domain/clock24';
import {AttendanceTime} from './AttendanceControls';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Info,
  History,
  X,
} from 'lucide-react';
import './history.css';
import { useSheetSwipe } from './useSheetSwipe';
import type { LiveAccount } from './liveAccount';
import {useReportHolidays} from './liveReports';
import { saveBackfill } from './liveAttendance';
import { bangkokInstant, fillEmptyPunch, attendanceCycleMonth, attendanceCycleBounds, cycleTimecard, toThaiDate, nextThaiDay, suggestCheckoutDate, attendanceElapsedMinutes, type AttendanceRecord } from './domain/attendanceRules';

type DayStatus = 'work' | 'leave' | 'holiday';
type DayEntry = {
  status: DayStatus;
  checkIn?: string;
  checkOut?: string;
  minutes?: number;
  note?: string;
  manual?: boolean;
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

function HistoryPage({onBack,account,uid,records=[],loading=false,error='',initialDate,sandbox=false}:{sandbox?:boolean;initialDate?:string;onBack:()=>void;account?:LiveAccount;uid?:string;records?:AttendanceRecord[];loading?:boolean;error?:string}) {
  const [monthDate, setMonthDate] = useState(() => {
    return new Date(attendanceCycleMonth(initialDate||toThaiDate(new Date()))+'-01T12:00:00Z');
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(()=>initialDate??null);
  const [manualTimes, setManualTimes] = useState<Record<string, { checkIn?: string; checkOut?: string; outNextDay?: boolean }>>({});
  const [editing, setEditing] = useState<'checkIn' | 'checkOut' | null>(null);
  const [editTime, setEditTime] = useState('');
  const [outNextDay, setOutNextDay] = useState(false);
  const [outDateChosen,setOutDateChosen]=useState(false);
  const [editError, setEditError] = useState('');
  const [saving,setSaving]=useState(false);
  const saveLock=useRef(false);
  const [dayClosing,setDayClosing]=useState(false);
  const closeDay=()=>{if(!saveLock.current)setDayClosing(true);};
  const swipe=useSheetSwipe(closeDay,dayClosing||saving);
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
      entries[row.date]={status:'work',checkIn:row.checkIn?fmt.format(new Date(row.checkIn)):undefined,checkOut:row.checkOut?fmt.format(new Date(row.checkOut)):undefined,minutes:attendanceElapsedMinutes(row)??undefined,manual:!!(row.manualIn||row.manualOut),manualIn:row.manualIn,manualOut:row.manualOut,outDate:row.checkOut?toThaiDate(row.checkOut):undefined,note:row.hrCorrectedIn||row.hrCorrectedOut?'บันทึก/แก้ไขเวลาโดย HR'+(!row.checkIn||!row.checkOut?' · เวลาไม่ครบ':row.manualIn||row.manualOut?row.hrReviewed?' · ตรวจสอบแล้ว':' · รอ HR ตรวจสอบ':''):row.manualIn||row.manualOut?(row.hrReviewed?'กรอกย้อนหลัง · HR ตรวจสอบแล้ว':'กรอกย้อนหลัง · รอ HR ตรวจสอบ'):row.checkOut?'บันทึกจากระบบตอกบัตร':'ยังไม่ได้ตอกออก'};
    }
  }
  for (const [date, values] of Object.entries(account?{}:manualTimes)) {
    if(date<bounds.from||date>bounds.through)continue;
    const day=date;
    entries[day] = { ...entries[day], status: 'work', checkIn: values.checkIn ?? entries[day]?.checkIn,
      checkOut: values.checkOut ?? entries[day]?.checkOut, outDate:values.checkOut?nextThaiDay(day,values.outNextDay?1:0):entries[day]?.outDate,manual: true,
      note: 'เวลาที่กรอกย้อนหลัง (ตัวอย่าง) · รอ HR ตรวจสอบ' };
    const entry=entries[day];
    if(entry.checkIn&&entry.checkOut)entry.minutes=attendanceElapsedMinutes({date:day,checkIn:new Date(bangkokInstant(day,entry.checkIn)).toISOString(),checkOut:new Date(bangkokInstant(entry.outDate??day,entry.checkOut)).toISOString()})??undefined;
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
  const canEditSelected = Boolean(selectedISO && selectedISO <= todayISO && (!account || (!!uid&&!loading&&!error)));
  const actualOutDate=selectedISO?nextThaiDay(selectedISO,outNextDay?1:0):'';
  const changeEditTime=(value:string)=>{
    setEditTime(value);setEditError('');
    if(editing==='checkOut'&&!outDateChosen&&selectedISO){
      setOutNextDay(suggestCheckoutDate(selectedISO,selectedEntry?.checkIn,value)!==selectedISO);
    }
  };
  const startEdit=(field:'checkIn'|'checkOut')=>{
    setEditing(field);setEditTime('');setEditError('');setOutNextDay(false);setOutDateChosen(false);
  };
  const saveManualTime = async () => {
    if (!selectedDay || !editing || !isClock24(editTime) || !canEditSelected || saveLock.current) return;
    const row = selectedEntry;
    if (row?.[editing]) { setEditError('ช่องเวลานี้มีข้อมูลแล้ว ไม่สามารถแก้ไขได้'); return; }
    try {
      if(account){
        if(!uid)return;
        saveLock.current=true;setSaving(true);setEditError('');
        await saveBackfill(uid,selectedISO,editing,editTime,outNextDay);
        setEditing(null);setEditTime('');setEditError('บันทึกแล้ว · รอ HR ตรวจสอบ');return;
      }
      const date = selectedISO;
      const original=records.find(r=>r.date===date);
      const record: AttendanceRecord = {
        id: 'preview-' + date, employeeId: 'preview', date,
        checkIn: row?.checkIn ? (manualTimes[date]?.checkIn?undefined:original?.checkIn)??new Date(bangkokInstant(date, row.checkIn)).toISOString() : null,
        checkOut: row?.checkOut
          ? (manualTimes[date]?.checkOut?undefined:original?.checkOut)??new Date(bangkokInstant(row.outDate??date,row.checkOut)).toISOString() : null,
      };
      const iso = new Date(bangkokInstant(date, editTime, editing === 'checkOut' && outNextDay)).toISOString();
      if(Date.parse(iso)>Date.now())throw new Error('ไม่สามารถกรอกเวลาในอนาคต');
      fillEmptyPunch(record, editing, iso, new Date().toISOString());
      setManualTimes(current => ({
        ...current, [date]: { ...current[date], [editing]: editTime,
          ...(editing === 'checkOut' ? { outNextDay } : {}) },
      }));
      setEditing(null);
      setEditTime('');
      setEditError('บันทึกในโหมดทดลองแล้ว · รอ HR ตรวจสอบ (ไม่ได้ส่งข้อมูลจริง)');
    } catch (error) { setEditError(error instanceof Error ? error.message : 'เวลาไม่ถูกต้อง'); }
    finally{saveLock.current=false;setSaving(false);}
  };

  useEffect(() => {
    if (selectedDay === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!saveLock.current&&event.key === 'Escape'){event.preventDefault();closeDay();return;}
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
    setEditing(null);
    setEditTime('');
    setOutNextDay(false);
    setOutDateChosen(false);
    setEditError('');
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
        <span>{account?(error|| (loading?'กำลังโหลดประวัติ':'ข้อมูลตอกบัตรจริง · กรอกย้อนหลังได้เฉพาะช่องว่าง')):'ตัวอย่างเพื่อทดลองดีไซน์ · ยังไม่เชื่อมข้อมูลจริง'}</span>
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
                    <span className="history-timecard__stamp">{record?.manualIn&&<small aria-label="กรอกย้อนหลัง">*</small>}{record?.checkIn ?? (isFuture || (account&&(loading||!!error||!uid)) ? '—' : <Pencil size={16} aria-label="กรอกเวลาเข้าที่ว่าง" />)}</span>
                    <span className="history-timecard__stamp">{record?.manualOut&&<small aria-label="กรอกย้อนหลัง">*</small>}{record?.checkOut ?? (isFuture || (account&&(loading||!!error||!uid)) ? '—' : <Pencil size={16} aria-label="กรอกเวลาออกที่ว่าง" />)}</span>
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
      <p className="history-footer-note">{account?'* เวลาที่กรอกย้อนหลัง · แก้ไขเวลาที่บันทึกแล้วไม่ได้':'ตัวเลขและสถานะทั้งหมดเป็นข้อมูลจำลอง ไม่ใช่ประวัติการทำงานจริง'}</p>

      {selectedDay !== null && (
        <div
          className={'history-popup-overlay'+(dayClosing?' is-closing':'')}
          onMouseDown={(event) => {
            if (!saveLock.current&&event.target === event.currentTarget) closeDay();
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
                disabled={saving||dayClosing} onClick={closeDay}
              >
                <X size={21} />
              </button>
            </div>

            <div className={'history-popup__status history-popup__status--' + selectedStatus}>
              <span className="history-popup__status-dot" aria-hidden="true" />
              {selectedEntry ? (account&&selectedEntry.status==='work'&&(!selectedEntry.checkIn||!selectedEntry.checkOut)?'ข้อมูลเวลาไม่ครบ':statusLabels[selectedStatus as DayStatus]) : selectedReason || 'ยังไม่มีข้อมูล'}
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
                {selectedEntry?.minutes !== undefined && !selectedEntry.manual && <div className="history-popup__line">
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
            {canEditSelected && (!selectedEntry?.checkIn || !selectedEntry?.checkOut) && (
              <div className="history-edit-preview">
                <p>{account?'กรอกได้เฉพาะช่องที่ว่าง · HR ตรวจสอบได้ภายหลัง':'แตะกรอกได้เฉพาะช่องที่ยังว่าง · การกรอกนี้เป็นเพียงการทดลอง'}</p>
                <div className="history-edit-preview__actions">
                  {!selectedEntry?.checkIn && <button type="button" disabled={saving} onClick={()=>startEdit('checkIn')}>กรอกเวลาเข้า <Pencil size={14} /></button>}
                  {!selectedEntry?.checkOut && <button type="button" disabled={saving} onClick={()=>startEdit('checkOut')}>กรอกเวลาออก <Pencil size={14} /></button>}
                </div>
                {editing && <div className="history-edit-preview__form">
                  <label>{editing === 'checkIn' ? 'เวลาเข้างาน' : 'เวลาออกงาน'}
                    <AttendanceTime required value={editTime} onChange={event=>changeEditTime(event.target.value)} />
                  </label>
                  {editing==='checkOut'&&<>
                    <label className="history-edit-preview__next">
                      <input type="checkbox" checked={outNextDay} disabled={saving} onChange={event=>{setOutDateChosen(true);setOutNextDay(event.target.checked);setEditError('');}}/> ออกงานวันถัดไป
                    </label>
                    <p className="history-out-date" aria-live="polite">วันที่ออกจริง: {actualOutDate.split('-').reverse().join('/')}{editTime?' · '+editTime:''}{outNextDay?' (ข้ามวัน)':''}</p>
                  </>}
                  {editTime&&!isClock24(editTime)&&<p className="history-edit-preview__feedback" role="status">กรอกเวลาให้ครบในรูปแบบ 24 ชั่วโมง (00:00–23:59)</p>}
                  <button type="button" disabled={!isClock24(editTime)||saving} onClick={()=>void saveManualTime()}>{saving?'กำลังบันทึก...':account?'บันทึก':'บันทึกทดลอง'}</button>
                </div>}
              </div>
            )}
            {editError && <p className="history-edit-preview__feedback" role="status">{editError}</p>}
            <button className="history-popup__done" type="button" disabled={saving||dayClosing} onClick={closeDay}>
              ปิดรายละเอียด
            </button>
          </section>
        </div>
      )}
    </main>
  );
}

export default HistoryPage;
