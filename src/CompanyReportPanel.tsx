import { useCallback,useEffect,useState } from 'react';
import { collection,documentId,onSnapshot,query,where } from 'firebase/firestore';
import { ArrowLeft,ArrowRight,ChevronDown,ChevronRight,FileSpreadsheet,Search } from 'lucide-react';
import { db } from './liveAccount';
import { decodeRecord } from './liveAttendance';
import { AttendanceDate } from './AttendanceControls';
import { attendanceCycleBounds,bangkokInstant,nextThaiDay,summarizeAttendanceCycle,toThaiDate,type Employee,type AttendanceRecord,type LeaveRequest } from './domain/attendanceRules';
import { reportDate,reportMinutes,useReportHolidays } from './liveReports';
import { exportCompanyReport,type CompanySummary } from './exportCompanyReport';
import './hr-admin-readable.css';

type Source={key:string;records:AttendanceRecord[];ready:boolean;error:string};
type Props={employees:Employee[];employeesReady:boolean;employeesError:string;leaves:LeaveRequest[];leavesReady:boolean;leavesError:string;period:string;onPeriod:(p:string)=>void;preview:boolean;onEmployee:(id:string,date:string,record?:AttendanceRecord|null)=>void};
function CycleSource({uid,from,through,loadKey,publish}:{uid:string;from:string;through:string;loadKey:string;publish:(id:string,s:Source)=>void}){
  useEffect(()=>{
    let active=true;
    const ref=query(collection(db,'attendance',uid,'days'),where(documentId(),'>=',from),where(documentId(),'<=',through));
    const stop=onSnapshot(ref,{includeMetadataChanges:true},snap=>{
      if(!active||snap.metadata.hasPendingWrites||snap.metadata.fromCache)return;
      const records=snap.docs.flatMap(d=>{const r=decodeRecord(uid,d.id,d.data() as Parameters<typeof decodeRecord>[2]);return r?[r]:[];});
      publish(uid,{key:loadKey,records,ready:true,error:''});
    },()=>{if(active)publish(uid,{key:loadKey,records:[],ready:false,error:'โหลดเวลาไม่สำเร็จ'});});
    return()=>{active=false;stop();};
  },[uid,from,through,loadKey,publish]);
  return null;
}
function sampleRecords(e:Employee,index:number,from:string,through:string,today:string):AttendanceRecord[]{
  const date=nextThaiDay(from,1);
  if(date>today||date>through)return [];
  return [{id:date,employeeId:e.id,date,checkIn:new Date(bangkokInstant(date,'08:00')).toISOString(),checkOut:new Date(bangkokInstant(date,index===0?'21:00':'17:00')).toISOString(),manualIn:index===0,hrReviewed:false}];
}
const num=(v:number|null)=>v===null?'—':String(v);
const ot=(v:number|null)=>v===null?'—':reportMinutes(v);
const shiftPeriod=(period:string,delta:number)=>{const [y,m]=period.split('-').map(Number);return new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7);};
export default function CompanyReportPanel(props:Props){
  const {employees,employeesReady,employeesError,leaves,leavesReady,leavesError,period,onPeriod,preview,onEmployee}=props;
  const [year,month]=period.split('-').map(Number);
  const {from,through}=attendanceCycleBounds(year,month);
  const today=toThaiDate(new Date());
  const [source,setSource]=useState<Record<string,Source>>({});
  const [reload,setReload]=useState(0);
  const [search,setSearch]=useState('');
  const [onlyReview,setOnlyReview]=useState(false);
  const [expanded,setExpanded]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const key=period+':'+reload;
  const publish=useCallback((id:string,s:Source)=>setSource(old=>({...old,[id]:s})),[]);
  const calendar=useReportHolidays(year,!preview);
  const holidays=preview?new Set<string>():calendar.dates;
  const synced=preview?new Set([year-1,year]):calendar.synced;
  const contextReady=preview||(leavesReady&&!leavesError&&calendar.ready&&!calendar.error);
  const data=employees.map((e,i)=>{
    const s=preview?{key,records:sampleRecords(e,i,from,through,today),ready:true,error:''}:source[e.id]?.key===key?source[e.id]:undefined;
    const summary=s?.ready&&contextReady?summarizeAttendanceCycle(e,year,month,s.records,leaves,holidays,synced,today):null;
    return {employee:e,source:s,summary};
  });
  const loaded=employeesReady&&!employeesError&&contextReady&&data.every(r=>r.source?.ready&&!r.source.error);
  const hasError=!!(employeesError||leavesError||(!preview&&calendar.error)||data.some(r=>r.source?.error));
  const calendarMissing=contextReady&&(!synced.has(year)||!synced.has(Number(from.slice(0,4))));
  const visible=data.filter(({employee:e,summary:s})=>(!onlyReview||!s||s.review>0)&&[e.code,e.firstName,e.lastName,e.nickname,e.department].join(' ').toLocaleLowerCase('th').includes(search.trim().toLocaleLowerCase('th')));
  const totalReview=loaded?data.reduce((n,r)=>n+(r.summary?.review??0),0):null;
  const exportFile=async()=>{
    if(!loaded||busy)return;
    setBusy(true);setNotice('');
    try{const rows:CompanySummary[]=data.flatMap(r=>r.summary?[{employee:r.employee,summary:r.summary}]:[]);
      await exportCompanyReport(period,from,through,rows,calendarMissing,preview);setNotice('ส่งออก Excel แล้ว');
    }catch(e){setNotice(e instanceof Error?e.message:'ส่งออกไม่สำเร็จ');}finally{setBusy(false);}
  };
  return <>
    {!preview&&employees.map(e=><CycleSource key={e.id+':'+key} uid={e.id} from={from} through={through} loadKey={key} publish={publish}/>)}
    <section className="hr-card company-report" aria-label="สรุปรอบเดือนทุกคน">
      <div className="company-heading"><div><h3>สรุปเวลาทำงาน</h3><p>{reportDate(from)} – {reportDate(through)}</p></div><button type="button" className="hr-primary" disabled={!loaded||busy||!employees.length} onClick={()=>void exportFile()}><FileSpreadsheet size={19}/> {busy?'กำลังสร้าง…':'Export Excel'}</button></div>
      <div className="company-period"><button type="button" aria-label="รอบก่อนหน้า" className="hr-secondary" onClick={()=>{onPeriod(shiftPeriod(period,-1));setExpanded(null);setNotice('');}}><ArrowLeft size={20}/></button><AttendanceDate mode="month" aria-label="เลือกรอบเดือน" value={period} onChange={e=>{onPeriod(e.target.value);setExpanded(null);setNotice('');}}/><button type="button" aria-label="รอบถัดไป" className="hr-secondary" onClick={()=>{onPeriod(shiftPeriod(period,1));setExpanded(null);setNotice('');}}><ArrowRight size={20}/></button></div>
      <div className="company-overview"><div><strong>{employeesReady&&!employeesError?employees.length:'—'}</strong><span>พนักงาน</span></div><div><strong>{num(totalReview)}</strong><span>รายการต้องตรวจ</span></div></div>
      {hasError?<p role="alert">{employeesError||leavesError||(!preview&&calendar.error?'โหลดปฏิทินบริษัทไม่ได้':'โหลดข้อมูลบางคนไม่สำเร็จ')} <button type="button" className="hr-secondary" onClick={()=>setReload(n=>n+1)}>ลองโหลดเวลาอีกครั้ง</button></p>:!loaded?<p role="status">กำลังโหลด {data.filter(r=>r.source?.ready).length} / {employees.length} คน…</p>:null}
      {calendarMissing&&<p className="company-note">ยังไม่ซิงก์วันหยุดครบ · ช่องที่ยังสรุปไม่ได้แสดง —</p>}
      <div className="company-tools"><label className="company-search"><Search size={19}/><input type="search" aria-label="ค้นหาพนักงานในสรุปรอบเดือน" placeholder="ค้นหาชื่อหรือรหัส" value={search} onChange={e=>setSearch(e.target.value)}/></label><button type="button" className="hr-secondary" aria-pressed={onlyReview} onClick={()=>setOnlyReview(v=>!v)}>เฉพาะรอตรวจ</button></div>
      <div className="company-list">
        {visible.map(({employee:e,source:s,summary:t})=><article className="company-person" key={e.id}>
          <div className="company-person-head"><div className="company-name"><strong>{e.firstName} {e.lastName}</strong><small>{e.code||'ไม่มีรหัส'}{e.department?' · '+e.department:''}{!e.active?' · ปิดใช้งาน':''}</small></div><button type="button" className="company-open" onClick={()=>onEmployee(e.id,from,s?.records[0])}>ดูรายงาน <ChevronRight size={17}/></button></div>
          {t?<><div className="company-metrics">{[['เข้างาน',t.worked],['ขาด',t.absent],['ลา',t.leave],['สาย',t.late]].map(([name,value])=><div key={String(name)}><span>{name} (วัน)</span><strong>{value===null?'—':value}</strong></div>)}</div>
            <button type="button" className="company-detail-toggle" aria-expanded={expanded===e.id} onClick={()=>setExpanded(expanded===e.id?null:e.id)}><span>OT <strong>{ot(t.ot)}</strong></span><span className={t.review?'company-review-text':''}>รอตรวจ {t.review}</span><ChevronDown size={19}/></button>
            {expanded===e.id&&<div className="company-details"><div><span>OT วันทำงาน</span><strong>{ot(t.otWork)}</strong></div><div><span>OT วันหยุด</span><strong>{ot(t.otHoliday)}</strong></div><div><span>สายสะสม</span><strong>{t.lateMinutes===null?'—':t.lateMinutes+' นาที'}</strong></div><div><span>เวลาไม่ครบ</span><strong>{t.incomplete} รายการ</strong></div><div><span>กรอกเองรอ HR ตรวจ</span><strong>{t.pending} รายการ</strong></div></div>}
          </>:<p role={s?.error?'alert':'status'}>{s?.error||'กำลังโหลดข้อมูล…'}</p>}
        </article>)}
        {!visible.length&&<p>{loaded?'ไม่พบรายการ':'กำลังโหลดรายชื่อพนักงาน…'}</p>}
      </div>
      <details className="company-explain"><summary>วิธีอ่านข้อมูล</summary><p>OT รวมเฉพาะเวลาที่ครบและตรวจสอบแล้ว · วันทำงานเริ่ม OT 19:00 น. วันหยุดนับจากเวลาเข้าจริง · วันปัจจุบันไม่ถือว่าขาด · รายการต้องตรวจรวมเวลาที่ยังไม่ครบและกรอกเองรอ HR โดยไม่นับซ้ำ · วันเข้างานอาจซ้อนกับวันลาครึ่งวัน · บัญชีปิดใช้งานไม่มีวันสิ้นสุดงาน จึงไม่สรุปการขาด · Excel ส่งออกทุกคน ไม่ขึ้นกับตัวกรอง</p></details>
      {notice&&<p role="status">{notice}</p>}
    </section>
  </>;
}
