import {useEffect,useRef,useState} from 'react';
import {CalendarDays,CheckCircle2,Plus,Trash2} from 'lucide-react';
import {doc,onSnapshot,runTransaction,serverTimestamp} from 'firebase/firestore';
import {db} from './liveAccount';
import {resolveCompanyHolidays,companyHolidayTitles} from '../functions/company-holidays.mjs';
import {COMPANY_HOLIDAYS_2026} from './domain/companyHolidays2026';
import {toThaiDate} from './domain/attendanceRules';
import {holidayDateRange,applyHolidayRange,mergeHolidayDraft} from './domain/holidayRange';
import {AttendanceHolidayRange,AttendanceSelect} from './AttendanceControls';

type CalendarDoc={dates:string[];names?:Record<string,string>;source?:string;coverageFrom?:string;coverageTo?:string;updatedAt?:{toMillis:()=>number}};
const currentYear=Number(toThaiDate(new Date()).slice(0,4));
const years=[...new Set([2026,currentYear,currentYear+1])].sort();
const seedDates=Object.keys(COMPANY_HOLIDAYS_2026).sort();
const annualDraft=(year:string,calendar:CalendarDoc|null)=>{
 const dates=calendar&&Array.isArray(calendar.dates)?calendar.dates:year==='2026'&&!calendar?seedDates:[];
 const names=calendar?.names??(!calendar&&year==='2026'?COMPANY_HOLIDAYS_2026:{});
 const titles=companyHolidayTitles([{dates,names}]);
 return Object.fromEntries(dates.map(d=>[d,titles.get(d)||'วันหยุดบริษัท']));
};

export default function LiveHolidayPanel(){
 const [year,setYear]=useState(String(currentYear));
 const [calendar,setCalendar]=useState<CalendarDoc|null>(null);
 const [previousCalendar,setPreviousCalendar]=useState<CalendarDoc|null>(null);
 const nextYear=String(Number(year)+1);
 const [nextCalendar,setNextCalendar]=useState<CalendarDoc|null>(null);
 const [nextReady,setNextReady]=useState(false),[nextError,setNextError]=useState(false);
 const [nextDraft,setNextDraft]=useState<Record<string,string>|null>(null),[nextBase,setNextBase]=useState<Record<string,string>|null>(null);
 const [ready,setReady]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const [draft,setDraft]=useState<Record<string,string>|null>(null);
 const [base,setBase]=useState<Record<string,string>>({}),[startDate,setStartDate]=useState(''),[endDate,setEndDate]=useState(''),[name,setName]=useState(''),[confirm,setConfirm]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{
  setReady(false);setCalendar(null);setPreviousCalendar(null);setError('');setDraft(null);setConfirm(false);setNotice('');setStartDate('');setEndDate('');setName('');setNextCalendar(null);setNextReady(false);setNextError(false);setNextDraft(null);setNextBase(null);
  const stopPrevious=onSnapshot(doc(db,'companyHolidays',String(Number(year)-1)),{includeMetadataChanges:true},snap=>{
   if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
   setPreviousCalendar(snap.exists()?snap.data() as CalendarDoc:null);
  },()=>setPreviousCalendar(null));
  const stop=onSnapshot(doc(db,'companyHolidays',year),{includeMetadataChanges:true},snap=>{
   if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
   setCalendar(snap.exists()?snap.data() as CalendarDoc:null);setReady(true);setError('');
  },()=>{setReady(true);setError('ไม่สามารถโหลดวันหยุดบริษัทได้');});
  const stopNext=onSnapshot(doc(db,'companyHolidays',nextYear),{includeMetadataChanges:true},snap=>{
   if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
   setNextCalendar(snap.exists()?snap.data() as CalendarDoc:null);setNextReady(true);setNextError(false);
  },()=>{setNextReady(true);setNextError(true);});
  return ()=>{stop();stopPrevious();stopNext();};
 },[year,nextYear]);
 const dates=calendar&&Array.isArray(calendar.dates)?[...calendar.dates].sort():year==='2026'&&!calendar?seedDates:[];
 const names=calendar?.names??(!calendar&&year==='2026'?COMPANY_HOLIDAYS_2026:{});
 const begin=()=>{const initial=annualDraft(year,calendar);setBase(initial);setDraft(initial);setNextDraft(null);setNextBase(null);setStartDate('');setEndDate('');setName('');setConfirm(false);setNotice('');};
 const changeRange=(start:string,end:string)=>{setStartDate(start);setEndDate(end);setConfirm(false);setNotice('');};
 const clearRange=()=>{setStartDate('');setEndDate('');setName('');setConfirm(false);};
 let selectedDays:string[]=[];
 let rangeError='';
 if(startDate&&endDate){try{selectedDays=holidayDateRange(startDate,endDate,Number(year));}catch(e){rangeError=e instanceof Error?e.message:'วันที่ไม่ถูกต้อง';}}
 const touchesNext=selectedDays.some(d=>d.startsWith(nextYear+'-'));
 const pendingNext=touchesNext&&!nextDraft&&(!nextReady||nextError);
 const hasPending=!!(startDate||endDate||name.trim());
 const nextInitial=nextDraft??(touchesNext&&!pendingNext?annualDraft(nextYear,nextCalendar):null);
 const canApply=!!draft&&selectedDays.length>0&&!!name.trim()&&name.trim().length<=150&&!pendingNext;
 const pending=canApply&&draft?applyHolidayRange({[year]:draft,...(nextInitial?{[nextYear]:nextInitial}:{})},selectedDays,name):null;
 const finalDraft=pending?.drafts[year]??draft;
 const finalNextDraft=pending?.drafts[nextYear]??nextDraft;
 const saveReady=!!finalDraft&&(!hasPending||!!pending);
 const raw={dates:finalDraft?Object.keys(finalDraft):dates,names:finalDraft??names};
 const explicit=companyHolidayTitles([raw]);
 const nextRaw=finalNextDraft?{dates:Object.keys(finalNextDraft),names:finalNextDraft}:nextCalendar;
 const calculated=resolveCompanyHolidays([previousCalendar,raw,nextRaw]);
 const compensation=[...new Set([...calculated.office.keys(),...calculated.field.keys()])].sort().filter(d=>{
  if(!d.startsWith(year+'-'))return false;
  return !explicit.has(d)||calculated.office.has(d)!==calculated.field.has(d);
 });
 const add=()=>{
  if(!pending)return;
  setDraft(pending.drafts[year]);
  if(pending.drafts[nextYear]){
   setNextDraft(pending.drafts[nextYear]);
   if(!nextDraft)setNextBase(annualDraft(nextYear,nextCalendar));
  }
  setNotice('เพิ่ม / แก้ไข '+selectedDays.length+' วันแล้ว (เพิ่มใหม่ '+pending.added+' วัน · เปลี่ยนชื่อ '+pending.updated+' วัน)');
  clearRange();
 };
 const save=async()=>{
  if(lock.current||busy||!ready||error||!saveReady||!finalDraft||!confirm)return;
  lock.current=true;setBusy(true);setNotice('');
  try{
   const changes=[{year,draft:finalDraft,base},...(finalNextDraft?[{year:nextYear,draft:finalNextDraft,base:nextBase??annualDraft(nextYear,nextCalendar)}]:[])];
   await runTransaction(db,async tx=>{
    // Merge edits per date, ignoring storage order and preserving unrelated changes.
    // All reads and conflict checks precede any writes, including across New Year.
    const refs=changes.map(change=>doc(db,'companyHolidays',change.year));
    const existing=await Promise.all(refs.map(ref=>tx.get(ref)));
    const merged=changes.map((change,i)=>mergeHolidayDraft(change.base,change.draft,annualDraft(change.year,existing[i].exists()?existing[i].data() as CalendarDoc:null)));
    changes.forEach((change,i)=>tx.set(refs[i],{dates:Object.keys(merged[i]).sort(),names:merged[i],source:'company-announcement',coverageFrom:change.year+'-01-01',coverageTo:change.year+'-12-31',updatedAt:serverTimestamp()}));
   });
   setDraft(null);setNextDraft(null);clearRange();setNotice('บันทึกวันหยุดบริษัทแล้ว');
  }catch(e){setNotice(e instanceof Error?e.message:'บันทึกไม่สำเร็จ');}
  finally{lock.current=false;setBusy(false);}
 };
 return <section className="hr-card hr-list-card">
  <div className="hr-card-heading"><div><h3>ปฏิทินวันหยุดบริษัท</h3><p>กำหนดวันที่หยุดจริง ระบบคำนวณวันหยุดชดเชยตามประเภทพนักงานให้อัตโนมัติ</p></div></div>
  <label style={{display:'grid',gap:6,maxWidth:260}}>ปี<AttendanceSelect value={year} disabled={busy||draft!==null} onChange={e=>setYear(e.target.value)} aria-label="เลือกปีปฏิทิน">{years.map(y=><option key={y} value={String(y)}>{y+543} ({y})</option>)}</AttendanceSelect></label>
  {!ready?<p role="status">กำลังโหลดวันหยุด...</p>:error?<p role="alert">{error}</p>:<>
   <p>{calendar?<><CheckCircle2 size={16}/> บันทึกแล้ว · {dates.length} วัน</>:year==='2026'?'รายการประกาศบริษัทพร้อมนำเข้า · 21 วัน':'ยังไม่มีข้อมูลวันหยุดปีนี้'}</p>
   <div className="hr-holiday-list">{(finalDraft?Object.keys(finalDraft).sort():dates).map(d=><div key={d}><span><CalendarDays size={18}/>{d.split('-').reverse().join('/')}</span><strong>{explicit.get(d)||'วันหยุดบริษัท'}</strong>{draft&&<button type="button" className="hr-text-button" disabled={busy||hasPending} aria-label={'ลบวันหยุด '+d} onClick={()=>{const next={...draft};delete next[d];setDraft(next);setConfirm(false);}}><Trash2 size={16}/></button>}</div>)}</div>
   {draft&&finalNextDraft&&<section aria-label={'วันหยุดปี '+nextYear}>
    <h4>วันหยุดปี {Number(nextYear)+543} ({nextYear}) · {Object.keys(finalNextDraft).length} วัน</h4>
    {!nextCalendar&&<p>ปีนี้ยังไม่เคยยืนยันปฏิทิน กรุณาเพิ่มวันหยุดที่เหลือให้ครบทั้งปีก่อนยืนยัน</p>}
    <div className="hr-holiday-list">{Object.keys(finalNextDraft).sort().map(d=><div key={d}><span><CalendarDays size={18}/>{d.split('-').reverse().join('/')}</span><strong>{finalNextDraft[d]}</strong><button type="button" className="hr-text-button" disabled={busy||hasPending||!nextDraft} aria-label={'ลบวันหยุด '+d} onClick={()=>{const next={...nextDraft};delete next[d];setNextDraft(next);setConfirm(false);}}><Trash2 size={16}/></button></div>)}</div>
   </section>}
   {compensation.length>0&&<details className="company-explain"><summary>วันหยุดชดเชยตามตารางงาน ({compensation.length} วัน)</summary>
    <div className="hr-holiday-list">{compensation.map(d=>{
     const office=calculated.office.get(d),field=calculated.field.get(d);
     return <div key={d}><span>{d.split('-').reverse().join('/')}</span><strong>{office===field?office:office&&field?office+' (สำนักงาน) / '+field+' (ภาคสนาม)':office?office+' (เฉพาะสำนักงาน)':field+' (เฉพาะภาคสนาม)'}</strong></div>;
    })}</div>
   </details>}
   {draft?<div className="hr-form attendance-holiday-form" style={{marginTop:16}}>
    <div className="hr-form-grid hr-form-grid--two">
     <label>ช่วงวันหยุด<AttendanceHolidayRange start={startDate} end={endDate} onChange={changeRange} disabled={busy} minDate={year+'-01-01'} maxDate={nextYear+'-12-31'}/></label>
     <label>ชื่อวันหยุด<input aria-label="ชื่อวันหยุด" value={name} maxLength={150} onChange={e=>{setName(e.target.value);setConfirm(false);}} disabled={busy}/></label>
    </div>
    {rangeError?<p role="alert">{rangeError}</p>:pendingNext?<p role="status">{nextError?'โหลดปฏิทินปีถัดไปไม่ได้ กรุณาเปิดหน้าใหม่':'กำลังโหลดปฏิทินปีถัดไป...'}</p>:selectedDays.length>0?<p>ช่วงวันหยุด {selectedDays.length} วัน{touchesNext?' · รวมปี '+nextYear:''}{pending?' · พร้อมบันทึก':''}</p>:null}
    {pending&&pending.updated>0&&<p>จะเปลี่ยนชื่อวันหยุดเดิมในช่วงที่เลือก {pending.updated} วัน</p>}
    {hasPending&&<div className="hr-inline-actions"><button type="button" className="hr-secondary" onClick={clearRange} disabled={busy}>ล้างช่วงวันที่</button><button type="button" className="hr-secondary" onClick={add} disabled={busy||!pending}><Plus size={17}/> เพิ่มเข้ารายการ</button></div>}
    <label className="hr-holiday-confirm"><input type="checkbox" checked={confirm} disabled={busy||!saveReady} onChange={e=>setConfirm(e.target.checked)}/> <span>ยืนยันว่ารายการนี้ถูกต้องและครบทั้งปี {year} ({Object.keys(finalDraft??draft).length} วัน){finalNextDraft?' และปี '+nextYear+' ('+Object.keys(finalNextDraft).length+' วัน)':''}</span></label>
    <div className="hr-inline-actions"><button type="button" className="hr-secondary" disabled={busy} onClick={()=>{setDraft(null);setNextDraft(null);clearRange();setNotice('');}}>ยกเลิก</button><button type="button" className="hr-primary" disabled={busy||!confirm||!saveReady} onClick={()=>void save()}>{busy?'กำลังบันทึก...':'บันทึกวันหยุด'}</button></div>
   </div>:<button type="button" className="hr-primary" style={{marginTop:16}} onClick={begin}>{calendar?'แก้ไขวันหยุดบริษัท':'กำหนดวันหยุดบริษัท'}</button>}
   {notice&&<p role="status">{notice}</p>}
  </>}
 </section>;
}
