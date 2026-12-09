import {useEffect,useRef,useState} from 'react';
import {CalendarDays,CheckCircle2,Info} from 'lucide-react';
import {doc,onSnapshot,runTransaction,serverTimestamp} from 'firebase/firestore';
import {db} from './liveAccount';
import {COMPANY_HOLIDAYS_2026} from './domain/companyHolidays2026';
import {toThaiDate} from './domain/attendanceRules';
import {AttendanceSelect} from './AttendanceControls';

type CalendarDoc={dates:string[];names?:Record<string,string>;source?:string;coverageFrom?:string;coverageTo?:string;updatedAt?:{toDate:()=>Date}};
const currentYear=Number(toThaiDate(new Date()).slice(0,4));
const years=[...new Set([2026,currentYear,currentYear+1])].sort();
const seedDates=Object.keys(COMPANY_HOLIDAYS_2026).sort();
export default function LiveHolidayPanel(){
 const [year,setYear]=useState('2026');
 const [calendar,setCalendar]=useState<CalendarDoc|null>(null);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const [confirm,setConfirm]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{
   setReady(false);setError('');setCalendar(null);setConfirm(false);setNotice('');
   return onSnapshot(doc(db,'companyHolidays',year),{includeMetadataChanges:true},snap=>{
     if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
     setCalendar(snap.exists()?snap.data() as CalendarDoc:null);setReady(true);setError('');
   },()=>{setError('ไม่สามารถโหลดปฏิทินบริษัทได้');setReady(true);});
 },[year]);
 const save=async()=>{
   if(lock.current||busy||!ready||error||calendar||year!=='2026'||!confirm)return;
   lock.current=true;setBusy(true);setNotice('');
   try{
     const ref=doc(db,'companyHolidays','2026');
     await runTransaction(db,async tx=>{
       const existing=await tx.get(ref);
       if(existing.exists())throw new Error('มีปฏิทินปีนี้แล้ว จึงไม่เขียนทับข้อมูลเดิม');
       tx.set(ref,{dates:seedDates,names:{...COMPANY_HOLIDAYS_2026},source:'company-announcement',coverageFrom:'2026-01-01',coverageTo:'2026-12-31',updatedAt:serverTimestamp()});
     });
     setNotice('นำเข้าวันหยุดบริษัทครบ 21 วันแล้ว');setConfirm(false);
   }catch(e){setNotice(e instanceof Error?e.message:'นำเข้าไม่สำเร็จ');}
   finally{lock.current=false;setBusy(false);}
 };
 const dates=calendar&&Array.isArray(calendar.dates)?[...calendar.dates].sort():year==='2026'&&!calendar?seedDates:[];
 const names=calendar?.names??(!calendar&&year==='2026'?COMPANY_HOLIDAYS_2026:{});
 return <section className="hr-card hr-list-card">
   <div className="hr-card-heading"><div><h3>ปฏิทินวันหยุดบริษัท</h3><p>ข้อมูลสำหรับแจ้งเตือน การลา และรายงาน</p></div></div>
   <label style={{display:'grid',gap:6,maxWidth:260}}>ปี<AttendanceSelect value={year} disabled={busy} onChange={e=>setYear(e.target.value)} aria-label="เลือกปีปฏิทิน">{years.map(y=><option key={y} value={String(y)}>{y+543} ({y})</option>)}</AttendanceSelect></label>
   {!ready?<p role="status">กำลังตรวจสอบปฏิทิน...</p>:error?<p role="alert">{error}</p>:<>
    <p>{calendar?<><CheckCircle2 size={16}/> บันทึกแล้ว · {calendar.source==='company-announcement'?'ประกาศบริษัท':calendar.source==='google-calendar'?'Google Calendar':'ข้อมูลเดิม'} · {dates.length} วัน</>:year==='2026'?<>รายการพร้อมนำเข้า · ประกาศบริษัท 2569 · 21 วัน</>:<>ยังไม่มีข้อมูลวันหยุดปีนี้</>}</p>
    {dates.length>0&&<div className="hr-holiday-list">{dates.map(d=><div key={d}><span><CalendarDays size={18}/>{d.split('-').reverse().join('/')}</span><strong>{names[d]||'วันหยุดบริษัท'}</strong></div>)}</div>}
    {!calendar&&year==='2026'&&<div style={{display:'grid',gap:12,marginTop:16}}>
      <label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" checked={confirm} disabled={busy} onChange={e=>setConfirm(e.target.checked)}/> ยืนยันรายการวันหยุดตามประกาศบริษัท</label>
      <button type="button" className="hr-primary" disabled={!confirm||busy} onClick={()=>void save()}>{busy?'กำลังบันทึก...':'นำเข้าวันหยุด 21 วัน'}</button>
    </div>}
    {notice&&<p role="status">{notice}</p>}
    <p className="hr-helper-note"><Info size={15}/> Google Calendar ยังไม่ได้เชื่อมต่อ ข้อมูลประกาศที่บันทึกแล้วจะใช้ได้ทันทีตามปีที่ครอบคลุม</p>
   </>}
 </section>;
}
