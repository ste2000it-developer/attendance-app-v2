import {useEffect,useRef,useState} from 'react';
import {CalendarDays,CheckCircle2,Plus,Trash2} from 'lucide-react';
import {doc,onSnapshot,runTransaction,serverTimestamp} from 'firebase/firestore';
import {db} from './liveAccount';
import {resolveCompanyHolidays,companyHolidayTitles} from '../functions/company-holidays.mjs';
import {COMPANY_HOLIDAYS_2026} from './domain/companyHolidays2026';
import {toThaiDate} from './domain/attendanceRules';
import {holidayDateRange,applyHolidayRange} from './domain/holidayRange';
import {AttendanceDate,AttendanceSelect} from './AttendanceControls';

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
const version=(d:CalendarDoc|null)=>JSON.stringify(d?{dates:d.dates,names:d.names,source:d.source,coverageFrom:d.coverageFrom,coverageTo:d.coverageTo,updatedAt:d.updatedAt?.toMillis()}:null);
export default function LiveHolidayPanel(){
 const [year,setYear]=useState(String(currentYear));
 const [calendar,setCalendar]=useState<CalendarDoc|null>(null);
 const [previousCalendar,setPreviousCalendar]=useState<CalendarDoc|null>(null);
 const nextYear=String(Number(year)+1);
 const [nextCalendar,setNextCalendar]=useState<CalendarDoc|null>(null);
 const [nextReady,setNextReady]=useState(false),[nextError,setNextError]=useState(false);
 const [nextDraft,setNextDraft]=useState<Record<string,string>|null>(null),[nextBase,setNextBase]=useState('');
 const [ready,setReady]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const [draft,setDraft]=useState<Record<string,string>|null>(null);
 const [base,setBase]=useState(''),[startDate,setStartDate]=useState(''),[endDate,setEndDate]=useState(''),[name,setName]=useState(''),[confirm,setConfirm]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{
  setReady(false);setCalendar(null);setPreviousCalendar(null);setError('');setDraft(null);setConfirm(false);setNotice('');setStartDate('');setEndDate('');setName('');setNextCalendar(null);setNextReady(false);setNextError(false);setNextDraft(null);setNextBase('');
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
 const raw={dates:draft?Object.keys(draft):dates,names:draft??names};
 const explicit=companyHolidayTitles([raw]);
 const nextRaw=nextDraft?{dates:Object.keys(nextDraft),names:nextDraft}:nextCalendar;
 const calculated=resolveCompanyHolidays([previousCalendar,raw,nextRaw]);
 const compensation=[...new Set([...calculated.office.keys(),...calculated.field.keys()])].sort().filter(d=>{
  if(!d.startsWith(year+'-'))return false;
  return !explicit.has(d)||calculated.office.has(d)!==calculated.field.has(d);
 });
 const begin=()=>{setBase(version(calendar));setDraft(annualDraft(year,calendar));setNextDraft(null);setNextBase('');setStartDate('');setEndDate('');setName('');setConfirm(false);setNotice('');};
 const changeStart=(date:string)=>{setStartDate(date);if(!endDate||endDate<date)setEndDate(date);};
 let selectedDays:string[]=[];
 let rangeError='';
 if(startDate&&endDate){try{selectedDays=holidayDateRange(startDate,endDate,Number(year));}catch(e){rangeError=e instanceof Error?e.message:'วันที่ไม่ถูกต้อง';}}
 const touchesNext=selectedDays.some(d=>d.startsWith(nextYear+'-'));
 const pendingNext=touchesNext&&!nextDraft&&(!nextReady||nextError);
 const add=()=>{
  if(!draft||!selectedDays.length||pendingNext)return;
  try{
   const next=nextDraft??(touchesNext?annualDraft(nextYear,nextCalendar):null);
   const staged=applyHolidayRange({[year]:draft,...(next?{[nextYear]:next}:{})},selectedDays,name);
   setDraft(staged.drafts[year]);
   if(next){setNextDraft(staged.drafts[nextYear]);if(!nextDraft)setNextBase(version(nextCalendar));}
   setStartDate('');setEndDate('');setName('');setConfirm(false);
   setNotice('เพิ่ม / แก้ไข '+selectedDays.length+' วันแล้ว (เพิ่มใหม่ '+staged.added+' วัน · เปลี่ยนชื่อ '+staged.updated+' วัน) กรุณาตรวจทานก่อนบันทึก');
  }catch(e){setNotice(e instanceof Error?e.message:'เพิ่มวันหยุดไม่สำเร็จ');}
 };
 const save=async()=>{
  if(lock.current||busy||!ready||error||!draft||!confirm)return;
  lock.current=true;setBusy(true);setNotice('');
  try{
   const changes=[{year,draft,base},...(nextDraft?[{year:nextYear,draft:nextDraft,base:nextBase}]:[])];
   await runTransaction(db,async tx=>{
    // Read both years before writing either: a concurrent edit aborts the whole save.
    const refs=changes.map(change=>doc(db,'companyHolidays',change.year));
    const existing=await Promise.all(refs.map(ref=>tx.get(ref)));
    changes.forEach((change,i)=>{
     if(version(existing[i].exists()?existing[i].data() as CalendarDoc:null)!==change.base)throw new Error('ข้อมูลวันหยุดปี '+change.year+' เปลี่ยนแปลงแล้ว กรุณายกเลิกและเปิดแก้ไขใหม่');
    });
    changes.forEach((change,i)=>tx.set(refs[i],{dates:Object.keys(change.draft).sort(),names:change.draft,source:'company-announcement',coverageFrom:change.year+'-01-01',coverageTo:change.year+'-12-31',updatedAt:serverTimestamp()}));
   });
   setDraft(null);setNextDraft(null);setConfirm(false);setNotice('บันทึกวันหยุดบริษัทแล้ว');
  }catch(e){setNotice(e instanceof Error?e.message:'บันทึกไม่สำเร็จ');}
  finally{lock.current=false;setBusy(false);}
 };
 return <section className="hr-card hr-list-card">
  <div className="hr-card-heading"><div><h3>ปฏิทินวันหยุดบริษัท</h3><p>กำหนดวันที่หยุดจริง ระบบคำนวณวันหยุดชดเชยตามประเภทพนักงานให้อัตโนมัติ</p></div></div>
  <label style={{display:'grid',gap:6,maxWidth:260}}>ปี<AttendanceSelect value={year} disabled={busy||draft!==null} onChange={e=>setYear(e.target.value)} aria-label="เลือกปีปฏิทิน">{years.map(y=><option key={y} value={String(y)}>{y+543} ({y})</option>)}</AttendanceSelect></label>
  {!ready?<p role="status">กำลังโหลดวันหยุด...</p>:error?<p role="alert">{error}</p>:<>
   <p>{calendar?<><CheckCircle2 size={16}/> บันทึกแล้ว · {dates.length} วัน</>:year==='2026'?'รายการประกาศบริษัทพร้อมนำเข้า · 21 วัน':'ยังไม่มีข้อมูลวันหยุดปีนี้'}</p>
   <div className="hr-holiday-list">{(draft?Object.keys(draft).sort():dates).map(d=><div key={d}><span><CalendarDays size={18}/>{d.split('-').reverse().join('/')}</span><strong>{explicit.get(d)||'วันหยุดบริษัท'}</strong>{draft&&<button type="button" className="hr-text-button" disabled={busy} aria-label={'ลบวันหยุด '+d} onClick={()=>{const next={...draft};delete next[d];setDraft(next);setConfirm(false);}}><Trash2 size={16}/></button>}</div>)}</div>
   {draft&&nextDraft&&<section aria-label={'วันหยุดปี '+nextYear}>
    <h4>วันหยุดปี {Number(nextYear)+543} ({nextYear}) · {Object.keys(nextDraft).length} วัน</h4>
    {!nextCalendar&&<p>ปีนี้ยังไม่เคยยืนยันปฏิทิน กรุณาเพิ่มวันหยุดที่เหลือให้ครบทั้งปีก่อนยืนยัน</p>}
    <div className="hr-holiday-list">{Object.keys(nextDraft).sort().map(d=><div key={d}><span><CalendarDays size={18}/>{d.split('-').reverse().join('/')}</span><strong>{nextDraft[d]}</strong><button type="button" className="hr-text-button" disabled={busy} aria-label={'ลบวันหยุด '+d} onClick={()=>{const next={...nextDraft};delete next[d];setNextDraft(next);setConfirm(false);}}><Trash2 size={16}/></button></div>)}</div>
   </section>}
   {compensation.length>0&&<details className="company-explain"><summary>วันหยุดชดเชยตามตารางงาน ({compensation.length} วัน)</summary>
    <div className="hr-holiday-list">{compensation.map(d=>{
     const office=calculated.office.get(d),field=calculated.field.get(d);
     return <div key={d}><span>{d.split('-').reverse().join('/')}</span><strong>{office===field?office:office&&field?office+' (สำนักงาน) / '+field+' (ภาคสนาม)':office?office+' (เฉพาะสำนักงาน)':field+' (เฉพาะภาคสนาม)'}</strong></div>;
    })}</div>
   </details>}
   {draft?<div className="hr-form" style={{marginTop:16}}>
    <div className="hr-form-grid"><label>วันที่เริ่มต้น<AttendanceDate aria-label="วันที่เริ่มต้น" value={startDate} onChange={e=>changeStart(e.target.value)} disabled={busy}/></label><label>วันที่สิ้นสุด<AttendanceDate aria-label="วันที่สิ้นสุด" value={endDate} onChange={e=>setEndDate(e.target.value)} disabled={busy}/></label><label>ชื่อวันหยุด<input aria-label="ชื่อวันหยุด" value={name} maxLength={150} onChange={e=>setName(e.target.value)} disabled={busy}/></label></div>
    {rangeError?<p role="alert">{rangeError}</p>:pendingNext?<p role="status">{nextError?'โหลดปฏิทินปีถัดไปไม่ได้ กรุณาเปิดหน้าใหม่':'กำลังโหลดปฏิทินปีถัดไป...'}</p>:selectedDays.length>0?<p>ช่วงวันหยุด {selectedDays.length} วัน{touchesNext?' · รวมปี '+nextYear:''}</p>:null}
    <button type="button" className="hr-secondary" onClick={add} disabled={busy||!selectedDays.length||pendingNext||!name.trim()}><Plus size={17}/> เพิ่ม / แก้ไขวันหยุด</button>
    <label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" checked={confirm} disabled={busy} onChange={e=>setConfirm(e.target.checked)}/> ยืนยันว่ารายการนี้ถูกต้องและครบทั้งปี {year} ({Object.keys(draft).length} วัน){nextDraft?' และปี '+nextYear+' ('+Object.keys(nextDraft).length+' วัน)':''}</label>
    <div className="hr-inline-actions"><button type="button" className="hr-secondary" disabled={busy} onClick={()=>{setDraft(null);setNextDraft(null);setNotice('');}}>ยกเลิก</button><button type="button" className="hr-primary" disabled={busy||!confirm} onClick={()=>void save()}>{busy?'กำลังบันทึก...':'บันทึกวันหยุด'}</button></div>
   </div>:<button type="button" className="hr-primary" style={{marginTop:16}} onClick={begin}>{calendar?'แก้ไขวันหยุดบริษัท':'กำหนดวันหยุดบริษัท'}</button>}
   {notice&&<p role="status">{notice}</p>}
  </>}
 </section>;
}
