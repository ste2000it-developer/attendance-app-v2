import {useEffect,useRef,useState} from 'react';
import {CalendarDays,CheckCircle2,Plus,Trash2} from 'lucide-react';
import {doc,onSnapshot,runTransaction,serverTimestamp} from 'firebase/firestore';
import {db} from './liveAccount';
import {resolveCompanyHolidays,companyHolidayTitles} from '../functions/company-holidays.mjs';
import {COMPANY_HOLIDAYS_2026} from './domain/companyHolidays2026';
import {toThaiDate,parseDate} from './domain/attendanceRules';
import {AttendanceDate,AttendanceSelect} from './AttendanceControls';

type CalendarDoc={dates:string[];names?:Record<string,string>;source?:string;coverageFrom?:string;coverageTo?:string;updatedAt?:{toMillis:()=>number}};
const currentYear=Number(toThaiDate(new Date()).slice(0,4));
const years=[...new Set([2026,currentYear,currentYear+1])].sort();
const seedDates=Object.keys(COMPANY_HOLIDAYS_2026).sort();
const version=(d:CalendarDoc|null)=>JSON.stringify(d?{dates:d.dates,names:d.names,source:d.source,coverageFrom:d.coverageFrom,coverageTo:d.coverageTo,updatedAt:d.updatedAt?.toMillis()}:null);
export default function LiveHolidayPanel(){
 const [year,setYear]=useState(String(currentYear));
 const [calendar,setCalendar]=useState<CalendarDoc|null>(null);
 const [previousCalendar,setPreviousCalendar]=useState<CalendarDoc|null>(null);
 const [ready,setReady]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const [draft,setDraft]=useState<Record<string,string>|null>(null);
 const [base,setBase]=useState(''),[date,setDate]=useState(''),[name,setName]=useState(''),[confirm,setConfirm]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{
  setReady(false);setCalendar(null);setPreviousCalendar(null);setError('');setDraft(null);setConfirm(false);setNotice('');setDate('');setName('');
  const stopPrevious=onSnapshot(doc(db,'companyHolidays',String(Number(year)-1)),{includeMetadataChanges:true},snap=>{
   if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
   setPreviousCalendar(snap.exists()?snap.data() as CalendarDoc:null);
  },()=>setPreviousCalendar(null));
  const stop=onSnapshot(doc(db,'companyHolidays',year),{includeMetadataChanges:true},snap=>{
   if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
   setCalendar(snap.exists()?snap.data() as CalendarDoc:null);setReady(true);setError('');
  },()=>{setReady(true);setError('ไม่สามารถโหลดวันหยุดบริษัทได้');});
  return ()=>{stop();stopPrevious();};
 },[year]);
 const dates=calendar&&Array.isArray(calendar.dates)?[...calendar.dates].sort():year==='2026'&&!calendar?seedDates:[];
 const names=calendar?.names??(!calendar&&year==='2026'?COMPANY_HOLIDAYS_2026:{});
 const raw={dates:draft?Object.keys(draft):dates,names:draft??names};
 const explicit=companyHolidayTitles([raw]);
 const calculated=resolveCompanyHolidays([previousCalendar,raw]);
 const compensation=[...new Set([...calculated.office.keys(),...calculated.field.keys()])].sort().filter(d=>{
  if(!d.startsWith(year+'-'))return false;
  return !explicit.has(d)||calculated.office.has(d)!==calculated.field.has(d);
 });
 const begin=()=>{setBase(version(calendar));setDraft(Object.fromEntries(dates.map(d=>[d,explicit.get(d)||'วันหยุดบริษัท'])));setConfirm(false);setNotice('');};
 const add=()=>{if(!draft)return;try{parseDate(date);if(!date.startsWith(year+'-')||!name.trim()||name.trim().length>150)throw Error();}catch{setNotice('กรุณาระบุวันที่ในปีที่เลือกและชื่อวันหยุด');return;}setDraft({...draft,[date]:name.trim()});setDate('');setName('');setConfirm(false);setNotice('');};
 const save=async()=>{
  if(lock.current||busy||!ready||error||!draft||!confirm)return;
  lock.current=true;setBusy(true);setNotice('');
  try{
   const ref=doc(db,'companyHolidays',year);
   await runTransaction(db,async tx=>{
    const existing=await tx.get(ref);
    if(version(existing.exists()?existing.data() as CalendarDoc:null)!==base)throw new Error('ข้อมูลวันหยุดเปลี่ยนแปลงแล้ว กรุณายกเลิกและเปิดแก้ไขใหม่');
    tx.set(ref,{dates:Object.keys(draft).sort(),names:draft,source:'company-announcement',coverageFrom:year+'-01-01',coverageTo:year+'-12-31',updatedAt:serverTimestamp()});
   });
   setDraft(null);setConfirm(false);setNotice('บันทึกวันหยุดบริษัทแล้ว');
  }catch(e){setNotice(e instanceof Error?e.message:'บันทึกไม่สำเร็จ');}
  finally{lock.current=false;setBusy(false);}
 };
 return <section className="hr-card hr-list-card">
  <div className="hr-card-heading"><div><h3>ปฏิทินวันหยุดบริษัท</h3><p>กำหนดวันที่หยุดจริง ระบบคำนวณวันหยุดชดเชยตามประเภทพนักงานให้อัตโนมัติ</p></div></div>
  <label style={{display:'grid',gap:6,maxWidth:260}}>ปี<AttendanceSelect value={year} disabled={busy||draft!==null} onChange={e=>setYear(e.target.value)} aria-label="เลือกปีปฏิทิน">{years.map(y=><option key={y} value={String(y)}>{y+543} ({y})</option>)}</AttendanceSelect></label>
  {!ready?<p role="status">กำลังโหลดวันหยุด...</p>:error?<p role="alert">{error}</p>:<>
   <p>{calendar?<><CheckCircle2 size={16}/> บันทึกแล้ว · {dates.length} วัน</>:year==='2026'?'รายการประกาศบริษัทพร้อมนำเข้า · 21 วัน':'ยังไม่มีข้อมูลวันหยุดปีนี้'}</p>
   <div className="hr-holiday-list">{(draft?Object.keys(draft).sort():dates).map(d=><div key={d}><span><CalendarDays size={18}/>{d.split('-').reverse().join('/')}</span><strong>{explicit.get(d)||'วันหยุดบริษัท'}</strong>{draft&&<button type="button" className="hr-text-button" disabled={busy} aria-label={'ลบวันหยุด '+d} onClick={()=>{const next={...draft};delete next[d];setDraft(next);setConfirm(false);}}><Trash2 size={16}/></button>}</div>)}</div>
   {compensation.length>0&&<details className="company-explain"><summary>วันหยุดชดเชยตามตารางงาน ({compensation.length} วัน)</summary>
    <div className="hr-holiday-list">{compensation.map(d=>{
     const office=calculated.office.get(d),field=calculated.field.get(d);
     return <div key={d}><span>{d.split('-').reverse().join('/')}</span><strong>{office===field?office:office&&field?office+' (สำนักงาน) / '+field+' (ภาคสนาม)':office?office+' (เฉพาะสำนักงาน)':field+' (เฉพาะภาคสนาม)'}</strong></div>;
    })}</div>
   </details>}
   {draft?<div className="hr-form" style={{marginTop:16}}>
    <div className="hr-form-grid"><label>วันที่<AttendanceDate value={date} onChange={e=>setDate(e.target.value)} disabled={busy}/></label><label>ชื่อวันหยุด<input value={name} maxLength={150} onChange={e=>setName(e.target.value)} disabled={busy}/></label></div>
    <button type="button" className="hr-secondary" onClick={add} disabled={busy||!date||!name.trim()}><Plus size={17}/> เพิ่ม / แก้ไขวันหยุด</button>
    <label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" checked={confirm} disabled={busy} onChange={e=>setConfirm(e.target.checked)}/> ยืนยันว่ารายการนี้ถูกต้องและครบทั้งปี ({Object.keys(draft).length} วัน)</label>
    <div className="hr-inline-actions"><button type="button" className="hr-secondary" disabled={busy} onClick={()=>{setDraft(null);setNotice('');}}>ยกเลิก</button><button type="button" className="hr-primary" disabled={busy||!confirm} onClick={()=>void save()}>{busy?'กำลังบันทึก...':'บันทึกวันหยุด'}</button></div>
   </div>:<button type="button" className="hr-primary" style={{marginTop:16}} onClick={begin}>{calendar?'แก้ไขวันหยุดบริษัท':'กำหนดวันหยุดบริษัท'}</button>}
   {notice&&<p role="status">{notice}</p>}
  </>}
 </section>;
}
