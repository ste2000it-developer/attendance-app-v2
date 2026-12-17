import {useEffect,useRef,useState} from 'react';
import {CalendarDays,CheckCircle2,Info} from 'lucide-react';
import {doc,onSnapshot,runTransaction,serverTimestamp} from 'firebase/firestore';
import {db} from './liveAccount';
import {getFunctions,httpsCallable} from 'firebase/functions';
import {firebaseApp} from './firebase';
import './hr-calendar-sync.css';
import {COMPANY_HOLIDAYS_2026} from './domain/companyHolidays2026';
import {toThaiDate} from './domain/attendanceRules';
import {AttendanceSelect} from './AttendanceControls';

type CalendarDoc={dates:string[];names?:Record<string,string>;source?:string;coverageFrom?:string;coverageTo?:string;updatedAt?:{toDate:()=>Date}};
const currentYear=Number(toThaiDate(new Date()).slice(0,4));
const years=[...new Set([2026,currentYear,currentYear+1])].sort();
const seedDates=Object.keys(COMPANY_HOLIDAYS_2026).sort();
type SyncMode='holiday'|'all-day';
type SyncPreview={dates:string[];names:Record<string,string>;ignoredTimed:number;ignoredOther:number;hidden:number;previewKey:string;changes:{added:string[];removed:string[];renamed:string[]};autoEnabled:boolean;autoMode:SyncMode|null};
const functions=getFunctions(firebaseApp,'asia-southeast1');
const previewCalendar=httpsCallable<{year:string;mode:SyncMode},SyncPreview>(functions,'previewCompanyCalendar',{timeout:125000});
const syncCalendar=httpsCallable<{year:string;mode:SyncMode;previewKey:string},{count:number;autoEnabled:boolean}>(functions,'syncCompanyCalendar',{timeout:125000});
export default function LiveHolidayPanel(){
 const [year,setYear]=useState(String(currentYear));
 const [calendar,setCalendar]=useState<CalendarDoc|null>(null);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const [confirm,setConfirm]=useState(false);
 const lock=useRef(false);
 const [mode,setMode]=useState<SyncMode>('holiday');
 const [candidate,setCandidate]=useState<SyncPreview|null>(null);
 const [approved,setApproved]=useState(false);
 const [syncNotice,setSyncNotice]=useState('');
 const [syncError,setSyncError]=useState('');
 const runSync=async(apply:boolean)=>{
  if(lock.current||busy)return;
  if(apply&&(!candidate||!approved||!candidate.dates.length||candidate.hidden))return;
  lock.current=true;setBusy(true);setSyncNotice('');setSyncError('');
  try{
   if(apply&&candidate){
    const response=await syncCalendar({year,mode,previewKey:candidate.previewKey});
    setSyncNotice('ซิงค์ '+response.data.count+' วันสำเร็จ · เปิดซิงค์อัตโนมัติทุกชั่วโมงสำหรับปีนี้แล้ว');
    setCandidate(null);setApproved(false);
   }else{
    const response=await previewCalendar({year,mode});
    setCandidate(response.data);setApproved(false);
    if(!response.data.dates.length)setSyncError('ไม่พบวันหยุดในรูปแบบที่เลือก ยังไม่มีการเปลี่ยนข้อมูลเดิม');
    else if(response.data.hidden)setSyncError('มีกิจกรรมที่อ่านชื่อไม่ได้ กรุณาตรวจการแชร์หรือความเป็นส่วนตัวของกิจกรรม');
   }
  }catch(e){setCandidate(null);setApproved(false);const err=e as {code?:string;message?:string};setSyncError(err.code==='functions/not-found'||err.code==='functions/internal'?'เชื่อมต่อระบบซิงค์ไม่ได้ กรุณาตรวจการ Deploy Firebase Functions':err.message||'ซิงค์ไม่สำเร็จ ข้อมูลเดิมยังอยู่');}
  finally{lock.current=false;setBusy(false);}
 };
 useEffect(()=>{
   setReady(false);setError('');setCalendar(null);setConfirm(false);setNotice('');setCandidate(null);setApproved(false);setSyncNotice('');setSyncError('');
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
    <section className="hr-calendar-sync">
      <h3>Google Calendar</h3>
      <p>อ่านจากปฏิทินบริษัทเท่านั้น · ตรวจรายการก่อนนำเข้าและเปิดซิงค์ทุกชั่วโมงแยกตามปี</p>
      <label>รูปแบบวันหยุด<AttendanceSelect aria-label="รูปแบบวันหยุด" value={mode} disabled={busy} onChange={e=>{setMode(e.target.value as SyncMode);setCandidate(null);setApproved(false);setSyncError('');setSyncNotice('');}}><option value="holiday">กิจกรรมตลอดวัน ขึ้นต้นด้วย วันหยุด / หยุด / Holiday</option><option value="all-day">กิจกรรมตลอดวันทั้งหมด (เฉพาะปฏิทินวันหยุด)</option></AttendanceSelect></label>
      <button type="button" className="hr-primary" disabled={busy} onClick={()=>void runSync(false)}>{busy?'กำลังดำเนินการ…':'ดึงรายการจาก Google Calendar'}</button>
      {candidate&&<div className="hr-calendar-candidate">
        <strong>พบวันหยุด {candidate.dates.length} วัน</strong>
        <p>เพิ่ม {candidate.changes.added.length} · ลบ {candidate.changes.removed.length} · เปลี่ยนชื่อ {candidate.changes.renamed.length}</p>
        <p>ไม่นำเข้ากิจกรรมแบบระบุเวลา {candidate.ignoredTimed} รายการ · ไม่ตรงเงื่อนไข {candidate.ignoredOther} รายการ · อ่านรายละเอียดไม่ได้ {candidate.hidden} รายการ</p>
        {candidate.autoEnabled&&<p>เปิดซิงค์อัตโนมัติปีนี้แล้ว ({candidate.autoMode==='all-day'?'กิจกรรมตลอดวันทั้งหมด':'เฉพาะชื่อวันหยุด'})</p>}
        {!!candidate.changes.removed.length&&<p>วันที่จะถูกลบจากวันหยุดเดิม: {candidate.changes.removed.map(d=>d.split('-').reverse().join('/')).join(', ')}</p>}
        {!!candidate.dates.length&&<div className="hr-holiday-list">{candidate.dates.map(d=><div key={d}><span>{d.split('-').reverse().join('/')}</span><strong>{candidate.names[d]}</strong></div>)}</div>}
        <label className="hr-calendar-confirm"><input type="checkbox" checked={approved} disabled={busy||!candidate.dates.length||!!candidate.hidden} onChange={e=>setApproved(e.target.checked)}/> ยืนยันว่ารายการนี้คือวันหยุดบริษัท และให้ซิงค์อัตโนมัติสำหรับปีนี้</label>
        <button type="button" className="hr-primary" disabled={busy||!approved||!candidate.dates.length||!!candidate.hidden} onClick={()=>void runSync(true)}>ยืนยันและซิงค์ปฏิทิน</button>
      </div>}
      {syncNotice&&<p role="status">{syncNotice}</p>}
      {syncError&&<p role="alert">{syncError}</p>}
      <p className="hr-helper-note"><Info size={15}/> หากอ่านไม่ได้หรือไม่พบวันหยุด ระบบจะรักษาข้อมูลเดิมไว้ ไม่เขียนทับด้วยรายการว่าง</p>
    </section>
   </>}
 </section>;
}
