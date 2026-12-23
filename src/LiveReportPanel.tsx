import { useMemo, useRef, useState, type FormEvent } from 'react';
import { getAuth } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { CalendarDays, ChevronRight, ArrowLeft, FileSpreadsheet, Users, Clock3, ClipboardList, Info, CheckCircle2 } from 'lucide-react';
import { db } from './liveAccount';
import { useAttendance } from './liveAttendance';
import { AttendanceDate, AttendanceSelect } from './AttendanceControls';
import { attendanceCycleBounds, attendanceCycleMonth, toThaiDate, type LeaveRequest, type AttendanceRecord } from './domain/attendanceRules';
import { reportMonth, reportTotals, reportTime, reportDate, reportMinutes, useReportHolidays, useReportDay, type ReportRow } from './liveReports';
import type { DemoEmployee } from './HRPreview';
import { exportAttendanceReport } from './exportAttendanceReport';
import './hr-daily-dashboard.css';
import AttendanceCorrection from './AttendanceCorrection';
import type {CorrectionEntry} from './liveAttendanceCorrection';

export default function LiveReportPanel({employees,leaves,leavesReady,leavesError,initialEmployeeId,initialDate,initialRecord,initialReviewDay,preview=false}:{employees:DemoEmployee[];leaves:LeaveRequest[];leavesReady:boolean;leavesError:string;initialEmployeeId?:string;initialDate?:string;initialRecord?:AttendanceRecord|null;initialReviewDay?:boolean;preview?:boolean}){
  const [uid,setUid]=useState(initialEmployeeId??'');
  const employee=employees.find(e=>e.id===uid);
  return <>
    <section className="hr-card hr-report-picker"><div className="hr-card-heading"><div><h3>รายงานการทำงาน</h3><p>เลือกพนักงานเพื่อดูรายปี รายเดือน และรายวัน</p></div></div><label>พนักงาน<AttendanceSelect value={uid} onChange={e=>setUid(e.target.value)} aria-label="เลือกพนักงาน"><option value="">เลือกพนักงาน</option>{employees.map(e=><option key={e.id} value={e.id}>{e.code} — {e.firstName} {e.lastName}</option>)}</AttendanceSelect></label></section>
    {employee?<EmployeeReport key={employee.id} employee={employee} leaves={leaves} leavesReady={leavesReady} leavesError={leavesError} initialDate={uid===initialEmployeeId?initialDate:undefined} initialRecord={uid===initialEmployeeId?initialRecord:undefined} initialReviewDay={uid===initialEmployeeId&&initialReviewDay} preview={preview}/>:<section className="hr-card hr-empty-state"><Users size={28}/><strong>เลือกพนักงานเพื่อดูรายงาน</strong></section>}
  </>;
}
function EmployeeReport({employee,leaves,leavesReady,leavesError,initialDate,initialRecord,initialReviewDay,preview=false}:{employee:DemoEmployee;leaves:LeaveRequest[];leavesReady:boolean;leavesError:string;initialDate?:string;initialRecord?:AttendanceRecord|null;initialReviewDay?:boolean;preview?:boolean}){
  const [period,setPeriod]=useState(()=>attendanceCycleMonth(initialDate??toThaiDate(new Date())));
  const [level,setLevel]=useState<'year'|'month'|'day'>(initialDate?(initialReviewDay?'day':'month'):'year');
  const [day,setDay]=useState(initialDate??'');
  const [year,month]=period.split('-').map(Number);
  const [sampleCorrections,setSampleCorrections]=useState<Record<string,AttendanceRecord|null>>({});
  const [sampleHistory,setSampleHistory]=useState<Record<string,CorrectionEntry[]>>({});
  const attendance=useAttendance(preview?undefined:employee.id);
  const daily=useReportDay(employee.id,level==='day'?day:undefined,preview?(Object.hasOwn(sampleCorrections,day)?sampleCorrections[day]:day===initialDate?initialRecord??null:null):day===initialDate?initialRecord:undefined,preview);
  const holidays=useReportHolidays(year,!preview);
  const holidayDates=holidays.datesByPattern[employee.workPattern];
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [reason,setReason]=useState('');
  const [editing,setEditing]=useState(false);
  const lock=useRef(false);
  const ready=preview||(attendance.ready&&leavesReady&&holidays.ready&&!attendance.error&&!leavesError&&!holidays.error);
  const today=toThaiDate(new Date());
  // Preview is isolated: use the selected synthetic record, never production reads.
  const records=preview?[...(initialRecord&&!Object.hasOwn(sampleCorrections,initialRecord.date)?[initialRecord]:[]),...Object.values(sampleCorrections).filter((r):r is AttendanceRecord=>r!==null)]:attendance.records;
  const months=useMemo(()=>Array.from({length:12},(_,i)=>reportMonth(employee,year,i+1,records,leaves,holidayDates,holidays.synced,today)),[employee,year,records,leaves,holidayDates,holidays.synced,today]);
  const rows=level==='year'?months.flat():months[month-1];
  const totals=reportTotals(rows);
  const bounds=attendanceCycleBounds(year,month);
  const cycleRows=months[month-1];
  const calendarComplete=rows.every(r=>holidays.synced.has(Number(r.date.slice(0,4))));
  const cycle=reportTotals(cycleRows);
  // The selected date is loaded directly, even if the yearly history or calendar is still loading.
  const dayReady=level==='day'&&daily.ready;
  const dayContextReady=leavesReady&&!leavesError&&holidays.ready&&!holidays.error&&(level!=='day'||daily.confirmed);
  const [dayYear,dayMonth]=level==='day'&&day?attendanceCycleMonth(day).split('-').map(Number):[year,month];
  const dayRows=level==='day'&&dayReady?reportMonth(employee,dayYear,dayMonth,daily.record?[daily.record]:[],dayContextReady?leaves:[],dayContextReady?holidayDates:new Set<string>(),dayContextReady?holidays.synced:new Set<number>(),today):[];
  const selected=level==='day'?dayRows.find(r=>r.date===day):undefined;
  const displayReady=level==='day'?dayReady:ready;
  const showMonth=(m:number)=>{setPeriod(year+'-'+String(m).padStart(2,'0'));setLevel('month');setEditing(false);setNotice('');};
  const showDay=(d:string)=>{setPeriod(attendanceCycleMonth(d));setDay(d);setLevel('day');setEditing(false);setReason('');setNotice('');};
  const run=async(task:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setNotice('');try{await task();}catch(e){setNotice(e instanceof Error?e.message:'ดำเนินการไม่สำเร็จ');}finally{lock.current=false;setBusy(false);}};
  const review=(row:ReportRow)=>void run(async()=>{if(preview||!daily.confirmed||daily.error)throw new Error('ยังไม่ได้ยืนยันข้อมูลกับเซิร์ฟเวอร์');const uid=getAuth().currentUser?.uid;if(!uid)throw new Error('กรุณาเข้าสู่ระบบใหม่');await updateDoc(doc(db,'attendance',employee.id,'days',row.date),{hrReviewed:true,hrReviewedBy:uid,hrReviewedAt:serverTimestamp()});setNotice('ยืนยันเวลาเรียบร้อยแล้ว · รายการนี้จะออกจากคิวรอตรวจและนำไปคำนวณ OT ตามกติกา');});
  const exempt=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(preview||!daily.confirmed||daily.error||!selected?.record?.checkIn||!reason.trim())return;void run(async()=>{const uid=getAuth().currentUser?.uid;if(!uid)throw new Error('กรุณาเข้าสู่ระบบใหม่');await updateDoc(doc(db,'attendance',employee.id,'days',selected.date),{lateExemptionReason:reason.trim(),lateExemptedBy:uid,lateExemptedAt:serverTimestamp()});setEditing(false);setNotice('บันทึกเหตุผลยกเว้นสายแล้ว');});};
  const exportFile=()=>void run(async()=>{await exportAttendanceReport(employee,level==='year'?String(year):period,rows,leaves,calendarComplete);setNotice('ส่งออก Excel แล้ว');});
  const number=(n:number,uncertain=false)=>ready?(uncertain?'—':n):'—';
   return <>
    <section className="hr-card hr-report-summary">
      <div className="hr-card-heading hr-card-heading--actions"><div><h3>{level==='year'?'รายงานประจำปี':level==='month'?'รายงานประจำเดือน':'รายละเอียดรายวัน'}</h3><p>{employee.firstName} {employee.lastName}</p></div><button type="button" className="hr-primary hr-excel-export" disabled={preview||!ready||busy} onClick={exportFile}><FileSpreadsheet size={18}/> Export Excel</button></div>
      <div className="hr-form-grid hr-form-grid--two"><label>ปี / เดือนสิ้นสุดรอบ<AttendanceDate mode="month" value={period} onChange={e=>{setPeriod(e.target.value);setLevel('month');setEditing(false);}}/></label></div>
      <div className="hr-report-breadcrumb"><button type="button" aria-current={level==='year'?'step':undefined} onClick={()=>{setLevel('year');setEditing(false);}}>รายปี {year}</button>{level!=='year'&&<><ChevronRight size={16}/><button type="button" aria-current={level==='month'?'step':undefined} onClick={()=>{setLevel('month');setEditing(false);}}>เดือน {month}</button></>}{level==='day'&&<><ChevronRight size={16}/><span>{reportDate(day)}</span></>}</div>
      {!displayReady?<p role="status">{level==='day'?(daily.error||'กำลังโหลดเวลาเข้า–ออกของวันที่เลือก...'):(attendance.error||leavesError||(holidays.error?'โหลดวันหยุดบริษัทไม่สำเร็จ':'กำลังโหลดรายงาน...'))}</p>:<>
      {level==='day'&&dayReady&&!preview&&!daily.confirmed&&<p className="hr-helper-note" role="status">{daily.error||'กำลังยืนยันเวลาเดิมกับ Firebase...'}</p>}
      {level==='day'&&!dayContextReady&&<p className="hr-helper-note">เวลาเข้า–ออกโหลดแล้ว · ข้อมูลวันลา วันหยุด และการคำนวณสาย/OT ยังไม่พร้อม</p>}
      {dayContextReady&&!calendarComplete&&<p className="hr-helper-note">ช่วงรอบรายงานยังมีปีที่ไม่ได้ซิงก์วันหยุดบริษัท: ยอดขาด ลา สาย และ OT ยังไม่ครบ แสดงเฉพาะส่วนที่ยืนยันได้</p>}
      {!employee.active&&<p className="hr-helper-note">บัญชีถูกระงับและไม่มีวันสิ้นสุดงาน จึงไม่สรุปการขาดจากวันที่ไม่มีรายการ</p>}
      {level!=='day'&&<div className="hr-stats"><article><CheckCircle2/><strong>{number(totals.worked)}</strong><span>วันที่เข้างาน</span></article><article><Info/><strong>{number(totals.absent,totals.unknown>0||!employee.active)}</strong><span>ขาด (วัน)</span></article><article><ClipboardList/><strong>{number(totals.leave,totals.unknown>0)}</strong><span>ลา (วัน)</span></article><article><Clock3/><strong>{number(totals.late,totals.unknown>0)}</strong><span>สาย (วัน)</span></article></div>}
      {level==='month'&&<><p className="hr-helper-note">รอบบัตรตอกและ OT {reportDate(bounds.from)} – {reportDate(bounds.through)}</p><div className="hr-stats"><article><Clock3/><strong>{cycle.unknown?'—':reportMinutes(cycle.ot)}</strong><span>OT ที่ตรวจสอบได้</span></article><article><Info/><strong>{cycle.incomplete}</strong><span>เวลาไม่ครบในรอบ</span></article><article><ClipboardList/><strong>{cycle.pending}</strong><span>รอ HR ตรวจ</span></article></div></>}
      <p className="hr-helper-note">วันเข้างานอาจซ้อนกับวันลาครึ่งวัน · * คือเวลาที่กรอกเอง · วันปัจจุบันไม่ถือว่าขาดงาน</p>
      </>}
    </section>
    {ready&&level==='year'&&<section className="hr-card hr-list-card"><h3>เลือกรอบบัตรตอก 25–24</h3><div className="hr-year-months">{months.map((r,i)=>{const t=reportTotals(r);return <button key={i} type="button" onClick={()=>showMonth(i+1)}><CalendarDays size={20}/><strong>{new Intl.DateTimeFormat('th-TH',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(year,i,1)))}</strong><small>{t.worked} วันเข้างาน · {t.unknown?'รอปฏิทิน':t.leave+' วันลา'}</small><ChevronRight size={16}/></button>;})}</div></section>}
    {ready&&level==='month'&&<section className="hr-card hr-list-card"><h3>บัตรตอกเวลารายวัน</h3><div className="hr-table-wrap hr-report-timecard hr-report-timecard--live" role="region" aria-label="บัตรตอกเวลารายวัน"><table><thead><tr><th>วันที่</th><th>สถานะ</th><th>เข้า</th><th>ออก</th><th>สาย (นาที)</th><th>OT (วัน)</th><th>ตรวจเวลา</th></tr></thead><tbody>{rows.map(r=><tr key={r.date}><td><button className="hr-date-link" type="button" onClick={()=>showDay(r.date)}>{reportDate(r.date)} <ChevronRight size={15}/></button></td><td>{r.status}{holidays.reason(r.date,employee.workPattern)&&<small style={{display:"block",whiteSpace:"normal",overflowWrap:"anywhere"}}>{holidays.reason(r.date,employee.workPattern)}</small>}{r.leaveType&&<small>{r.leaveType}</small>}</td><td><span className={r.record?.manualIn?'hr-manual-text':undefined}>{reportTime(r.record?.checkIn)}{r.record?.manualIn?' *':''}{r.record?.hrCorrectedIn&&<small className="hr-corrected-label">HR</small>}</span></td><td><span className={r.record?.manualOut?'hr-manual-text':undefined}>{reportTime(r.record?.checkOut)}{r.record?.manualOut?' *':''}{r.record?.hrCorrectedOut&&<small className="hr-corrected-label">HR</small>}</span></td><td>{r.late??'—'}</td><td>{r.ot===null?'—':reportMinutes(r.ot)}</td><td className="review-time">{r.record&&(r.record.manualIn||r.record.manualOut)&&!r.record.hrReviewed&&<button type="button" className="hr-date-link hr-manual-text" onClick={()=>showDay(r.date)}>{r.record.checkIn&&r.record.checkOut?'รอยืนยันเวลา':'รอเวลาให้ครบ'} <ChevronRight size={14}/></button>}{r.date<=today&&(!employee.startDate||r.date>=employee.startDate)&&(!r.record?.checkIn||!r.record?.checkOut)&&<button type="button" className="hr-date-link hr-add-time" onClick={()=>showDay(r.date)}>เพิ่มเวลา <ChevronRight size={14}/></button>}</td></tr>)}</tbody></table></div></section>}
    {dayReady&&selected&&<section className="hr-card hr-day-details" data-report-date={selected.date}><div className="hr-card-heading hr-card-heading--actions"><h3>{reportDate(selected.date)}</h3><button type="button" className="hr-secondary" onClick={()=>{setLevel('month');setEditing(false);}}><ArrowLeft size={16}/> กลับรายเดือน</button></div><div className="hr-day-grid"><div><span>สถานะ</span><strong>{selected.record?selected.status:dayContextReady?selected.status:'รอตรวจข้อมูล'}</strong><small>{holidays.reason(selected.date,employee.workPattern)}</small></div><div><span>เวลาเข้า</span><strong className={selected.record?.manualIn?'hr-manual-text':undefined}>{reportTime(selected.record?.checkIn)}{selected.record?.manualIn?' *':''}</strong>{selected.record?.hrCorrectedIn&&<small className="hr-corrected-label">HR แก้ไข</small>}</div><div><span>เวลาออก</span><strong className={selected.record?.manualOut?'hr-manual-text':undefined}>{reportTime(selected.record?.checkOut)}{selected.record?.manualOut?' *':''}</strong>{selected.record?.hrCorrectedOut&&<small className="hr-corrected-label">HR แก้ไข</small>}{selected.record?.checkOut&&toThaiDate(selected.record.checkOut)!==selected.date&&<small>ออก {reportDate(toThaiDate(selected.record.checkOut))}</small>}</div><div><span>สาย</span><strong>{!dayContextReady||selected.late===null?'—':selected.late+' นาที'}</strong></div><div><span>OT</span><strong>{!dayContextReady||selected.ot===null?'—':reportMinutes(selected.ot)}</strong></div><div><span>ประเภทลา</span><strong>{dayContextReady?selected.leaveType||'—':'รอข้อมูล'}</strong></div></div>
      {selected.record?.lateExemptionReason&&<p>เหตุผลยกเว้นสาย: {selected.record.lateExemptionReason}</p>}
      {!preview&&daily.confirmed&&!daily.error&&dayContextReady&&(selected.late??0)>0&&!editing&&<button className="hr-secondary" type="button" disabled={busy} onClick={()=>{setEditing(true);setReason('');}}>HR ยกเว้นสาย</button>}
      {editing&&<form className="hr-form" onSubmit={exempt}><label>เหตุผลที่ยกเว้น<input required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label><div className="hr-inline-actions"><button type="button" className="hr-secondary" disabled={busy} onClick={()=>setEditing(false)}>ยกเลิก</button><button className="hr-primary" disabled={busy||!reason.trim()}>บันทึกเหตุผล</button></div></form>}
      {selected.record&&(selected.record.manualIn||selected.record.manualOut)&&<p>{selected.record.hrReviewed?'HR ยืนยันเวลาแล้ว':'รอ HR ตรวจสอบ'+(selected.record.manualIn&&selected.record.manualOut?'เวลาเข้าและออก':selected.record.manualIn?'เวลาเข้า':'เวลาออก')+'ที่พนักงานกรอกย้อนหลัง'}{!selected.record.hrReviewed&&(!selected.record.checkIn||!selected.record.checkOut)&&' · เติมเวลาที่ขาดก่อนยืนยัน หรือให้ HR แก้ไขเวลา'}</p>}
      {day<=today&&(!employee.startDate||day>=employee.startDate)&&<AttendanceCorrection key={employee.id+':'+day} uid={employee.id} date={day} record={selected.record} allowed={preview||daily.confirmed&&!daily.error} preview={preview} busy={busy} previewHistory={sampleHistory[day]} onSaved={(record,entry)=>{if(preview&&entry){setSampleCorrections(old=>({...old,[day]:record}));setSampleHistory(old=>({...old,[day]:[entry,...(old[day]??[])]}));}setNotice('');}}/>}
      {selected.record?.checkIn&&selected.record.checkOut&&(selected.record.manualIn||selected.record.manualOut)&&!selected.record.hrReviewed&&<button className="hr-primary" type="button" disabled={busy||preview||!daily.confirmed||!!daily.error} onClick={()=>review(selected)}>ยืนยันเวลาที่กรอกเอง</button>}
    </section>}
    {notice&&<p role="status" className="hr-message">{notice}</p>}
  </>;
}
