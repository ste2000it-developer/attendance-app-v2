import { useCallback,useEffect,useState } from 'react';
import { CalendarDays,ChevronDown,ChevronRight,Clock3,Search,Users,AlertCircle } from 'lucide-react';
import { collection,onSnapshot,or,query,where, type Timestamp } from 'firebase/firestore';
import { db } from './liveAccount';
import { useAttendance } from './liveAttendance';
import { useReportHolidays,reportDate,reportTime } from './liveReports';
import { dailyAttendanceStatus,toThaiDate,bangkokInstant,nextThaiDay,type AttendanceRecord,type Employee,type LeaveRequest } from './domain/attendanceRules';
import './hr-daily-dashboard.css';

type Source={date:string;records:AttendanceRecord[];openDate?:string;ready:boolean;error:string;manual:AttendanceRecord[];manualReady:boolean;manualError:string};
type Props={employees:Employee[];employeesReady:boolean;employeesError:string;leaves:LeaveRequest[];leavesReady:boolean;leavesError:string;preview:boolean;onReport:(id:string,date:string)=>void};
const label:Record<string,string>={working:'เข้างานแล้ว',finished:'เลิกงานแล้ว',checkout:'ยังไม่ตอกออก',ot:'กำลังทำ OT',incomplete:'เวลาไม่ครบ',holiday:'วันหยุด',leave:'ลา',scheduled:'ยังไม่ถึงเวลางาน',waiting:'ยังไม่ตอกเข้า',unknown:'รอตรวจข้อมูล',inactive:'ยังไม่เริ่มงาน / ปิดบัญชี'};
const filters=[['all','ทั้งหมด'],['arrived','เข้างานแล้ว'],['waiting','ยังไม่ตอกเข้า'],['late','สาย'],['leave','ลา'],['ot','กำลังทำ OT'],['incomplete','ตรวจเวลาเข้า–ออก'],['manual','กรอกย้อนหลัง']] as const;
type Filter=typeof filters[number][0];
function DailySource({uid,date,publish}:{uid:string;date:string;publish:(uid:string,s:Source)=>void}){
  const a=useAttendance(uid,date,false);
  const [manual,setManual]=useState<AttendanceRecord[]>([]);
  const [manualReady,setManualReady]=useState(false);
  const [manualError,setManualError]=useState('');
  useEffect(()=>{
    setManualReady(false);setManualError('');
    // The legacy manual backfill does not always store hrReviewed=false.
    // Query the manual flags rather than assuming that field exists.
    return onSnapshot(query(collection(db,'attendance',uid,'days'),or(where('manualIn','==',true),where('manualOut','==',true))),{includeMetadataChanges:true},snap=>{
      if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
      setManual(snap.docs.flatMap(d=>{
        const v=d.data() as {checkIn?:Timestamp|null;checkOut?:Timestamp|null;manualIn?:boolean;manualOut?:boolean;hrReviewed?:boolean};
        if(v.hrReviewed===true)return [];
        return [{id:d.id,employeeId:uid,date:d.id,checkIn:v.checkIn?.toDate().toISOString()??null,checkOut:v.checkOut?.toDate().toISOString()??null,manualIn:v.manualIn===true,manualOut:v.manualOut===true,hrReviewed:false}];
      }).sort((a,b)=>b.date.localeCompare(a.date)));
      setManualReady(true);setManualError('');
    },()=>{setManualReady(false);setManualError('โหลดรายการกรอกย้อนหลังไม่ได้');});
  },[uid]);
  useEffect(()=>publish(uid,{date,records:a.records,openDate:a.state?.open?a.state.date:undefined,ready:a.ready,error:a.error,manual,manualReady,manualError}),[uid,date,a.records,a.state,a.ready,a.error,manual,manualReady,manualError,publish]);
  return null;
}
function previewSource(e:Employee,date:string,index:number):Source{
  const checkIn=new Date(bangkokInstant(date,index===0?'08:12':'08:00')).toISOString();
  const records=index===0?[{id:date,employeeId:e.id,date,checkIn,checkOut:null}]:[];
  return {date,records,openDate:index===0?date:undefined,ready:true,error:'',manual:index===0?[{id:nextThaiDay(date,-1),employeeId:e.id,date:nextThaiDay(date,-1),checkIn:new Date(bangkokInstant(nextThaiDay(date,-1),'08:00')).toISOString(),checkOut:new Date(bangkokInstant(nextThaiDay(date,-1),'17:00')).toISOString(),manualIn:true}]:[],manualReady:true,manualError:''};
}
export default function DailyAttendanceDashboard({employees,employeesReady,employeesError,leaves,leavesReady,leavesError,preview,onReport}:Props){
  const [now,setNow]=useState(Date.now);
  const [source,setSource]=useState<Record<string,Source>>({});
  const [filter,setFilter]=useState<Filter>('all');
  const [search,setSearch]=useState('');
  const [expanded,setExpanded]=useState<string|null>(null);
  const publish=useCallback((uid:string,value:Source)=>setSource(old=>({...old,[uid]:value})),[]);
  useEffect(()=>{const refresh=()=>setNow(Date.now());const timer=window.setInterval(refresh,15000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};},[]);
  const date=toThaiDate(now),year=Number(date.slice(0,4));
  return <section className="daily-board" aria-label="ตรวจสอบการเข้างานวันนี้">
    {!preview&&employees.map(e=><DailySource key={e.id+':'+date} uid={e.id} date={date} publish={publish}/>)}
    {preview?<DashboardContent {...{employees,employeesReady,employeesError,leaves,leavesReady,leavesError,preview,onReport,now,date,filter,setFilter,search,setSearch,expanded,setExpanded}} sources={Object.fromEntries(employees.map((e,i)=>[e.id,previewSource(e,date,i)]))} holidays={new Set()} synced={new Set([year-1,year])} calendarReady calendarError={false}/>:<LiveContent {...{employees,employeesReady,employeesError,leaves,leavesReady,leavesError,preview,onReport,now,date,filter,setFilter,search,setSearch,expanded,setExpanded}} sources={source}/>}
  </section>;
}
type ContentProps=Props&{sources:Record<string,Source>;now:number;date:string;filter:Filter;setFilter:(f:Filter)=>void;search:string;setSearch:(s:string)=>void;expanded:string|null;setExpanded:(s:string|null)=>void};
function LiveContent(props:ContentProps){
  const calendar=useReportHolidays(Number(props.date.slice(0,4)));
  return <DashboardContent {...props} holidays={calendar.dates} synced={calendar.synced} calendarReady={calendar.ready} calendarError={calendar.error}/>;
}
function DashboardContent({employees,employeesReady,employeesError,leaves,leavesReady,leavesError,preview,onReport,sources,now,date,filter,setFilter,search,setSearch,expanded,setExpanded,holidays,synced,calendarReady,calendarError}:ContentProps&{holidays:ReadonlySet<string>;synced:ReadonlySet<number>;calendarReady:boolean;calendarError:boolean}){
  const rows=employees.map(e=>{
    const s=sources[e.id]?.date===date?sources[e.id]:undefined;
    const ready=!!s?.ready&&!s.error&&leavesReady&&!leavesError&&calendarReady&&!calendarError;
    const value=ready?dailyAttendanceStatus(e,date,s.records,s.openDate,leaves,holidays,synced,now):null;
    return {e,s,value,active:e.active&&(!e.startDate||e.startDate<=date)};
  }).filter(r=>r.active||!!r.s?.manual.length||!r.s?.manualReady);
  const active=rows.filter(r=>r.active);
  const ready=employeesReady&&!employeesError&&active.every(r=>r.value!==null);
  const manualReady=employeesReady&&!employeesError&&rows.every(r=>r.s?.manualReady&&!r.s.manualError);
  const match=(r:typeof rows[number],f:Filter)=>{
    if(f==='manual')return !!r.s?.manual.length;
    if(!r.active)return false;
    if(f==='all')return true;
    const v=r.value;if(!v)return false;
    return f==='arrived'?v.arrived:f==='late'?(v.late??0)>0:f==='leave'?v.leave:f==='ot'?v.ot:f==='incomplete'?v.incomplete||v.status==='checkout':v.status==='waiting';
  };
  const count=(f:Filter)=>f==='manual'?(manualReady?rows.reduce((n,r)=>n+(r.s?.manual.length??0),0):'—'):f==='all'?(employeesReady&&!employeesError?active.length:'—'):ready&&(!['waiting','late','leave','ot'].includes(f)||synced.has(Number(date.slice(0,4))))?active.filter(r=>match(r,f)).length:'—';
  const filtered=rows.filter(r=>match(r,filter)&&[r.e.code,r.e.firstName,r.e.lastName,r.e.nickname,r.e.department].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const pendingRows=rows.flatMap(({e,s})=>(s?.manualReady&&!s.manualError?s.manual:[]).map(m=>({e,m})));
  const manualLabel=(m:AttendanceRecord)=>m.manualIn&&m.manualOut?'กรอกเวลาเข้าและออกย้อนหลัง':m.manualIn?'กรอกเวลาเข้าย้อนหลัง':'กรอกเวลาออกย้อนหลัง';
  return <>
    <div className="daily-title"><div><small>สถานะพนักงานวันนี้</small><h2><CalendarDays size={23}/>{reportDate(date)}</h2></div><span className="daily-live"><i/>{preview?'ตัวอย่าง':'ข้อมูลสด'}</span></div>
    {pendingRows.length>0&&<section className="daily-review-queue" aria-label="เวลาย้อนหลังรอตรวจสอบ">
      <header><AlertCircle size={22}/><div><strong>รอตรวจสอบเวลาย้อนหลัง</strong><small>{pendingRows.length} รายการ · กดเพื่อเปิดวันนั้นโดยตรง</small></div></header>
      {pendingRows.map(({e,m})=><button type="button" className="daily-review-item" key={e.id+':'+m.date} disabled={preview} onClick={()=>onReport(e.id,m.date)}>
        <span className="daily-review-identity"><strong>{e.code||'—'} · {e.firstName} {e.lastName}</strong><small>{reportDate(m.date)}</small><b>{manualLabel(m)}</b></span>
        <span className="daily-review-values">{m.manualIn&&<span>เข้า <strong>{reportTime(m.checkIn)}</strong></span>}{m.manualOut&&<span>ออก <strong>{reportTime(m.checkOut)}</strong></span>}</span><ChevronRight size={18}/>
      </button>)}
    </section>}
    <div className="daily-summary" aria-label="ตัวกรองสถานะ">{filters.map(([key,name])=><button key={key} type="button" aria-pressed={filter===key} className={filter===key?'selected':''} data-kind={key} onClick={()=>setFilter(key)}><strong>{count(key)}</strong><span>{name}</span></button>)}</div>
    {employeesError||leavesError||calendarError||active.some(r=>r.s?.error)||rows.some(r=>r.s?.manualError)?<p className="daily-warning" role="alert">{employeesError||leavesError||(calendarError?'โหลดปฏิทินบริษัทไม่ได้':'โหลดข้อมูลเวลาบางรายการไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อและสิทธิ์')}</p>:!ready||!manualReady?<p className="daily-warning" role="status">กำลังโหลดข้อมูลจากระบบ…</p>:null}
    {calendarReady&&!synced.has(Number(date.slice(0,4)))&&<p className="daily-warning">ยังไม่มีปฏิทินบริษัทที่ยืนยันแล้ว · สถานะสายและ OT ที่ต้องใช้ปฏิทินจะแสดงเป็นรอตรวจข้อมูล</p>}
    <label className="daily-search"><Search size={19}/><input type="search" aria-label="ค้นหาพนักงานวันนี้" placeholder="ค้นหาชื่อ หรือรหัสพนักงาน" value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <div className="daily-list">
    {filtered.length===0?<div className="daily-empty"><Users size={25}/><span>{ready?'ไม่มีรายการในตัวกรองนี้':'กำลังตรวจข้อมูลพนักงาน'}</span></div>:filtered.map(({e,s,value})=>{
      const row=value?.record,open=expanded===e.id;
      const status=s?.error?'โหลดไม่สำเร็จ':!value?'กำลังโหลด…':label[value.status]??'รอตรวจสอบ';
      return <article key={e.id} className="daily-person">
        <button type="button" className="daily-row" aria-expanded={open} onClick={()=>setExpanded(open?null:e.id)}>
          <span className="daily-avatar">{e.firstName.slice(0,1)||'•'}</span><span className="daily-name"><strong>{e.firstName} {e.lastName}</strong><small>{e.code||'ยังไม่มีรหัส'}{e.department?' · '+e.department:''}</small></span>
          <span className="daily-row-end"><span className="daily-badge" data-kind={value?.status}>{status}</span>{(value?.late??0)>0&&<small className="daily-late">สาย {value?.late} นาที</small>}{!!s?.manual.length&&<small className="daily-manual-badge">{s.manual.some(m=>m.manualIn)?'เวลาเข้าย้อนหลัง':'เวลาออกย้อนหลัง'} · รอตรวจ {s.manual.length}</small>}</span><ChevronDown className={open?'daily-chevron open':'daily-chevron'} size={19}/>
        </button>
        {open&&<div className="daily-detail">
          <div className="daily-times"><div><span>เข้างาน</span><strong>{reportTime(row?.checkIn)}{row?.manualIn?' *':''}</strong></div><div><span>เลิกงาน</span><strong>{reportTime(row?.checkOut)}{row?.manualOut?' *':''}</strong></div></div>
          {row&&row.date!==date&&<small>กะเริ่มวันที่ {reportDate(row.date)} · ยังไม่ปิดกะ</small>}
          {!!value?.leaveText&&<small>การลาที่อนุมัติ: {value.leaveText}</small>}
          {value?.ot&&<small>OT กำลังดำเนินการ · ยังไม่สรุปจนตอกออก</small>}
          {s?.manualReady&&s.manual.length>0&&<div className="daily-manual"><strong>เวลาที่กรอกย้อนหลังรอตรวจ</strong>{s.manual.map(m=><button type="button" key={m.date} disabled={preview} onClick={()=>onReport(e.id,m.date)}><span>{reportDate(m.date)} · {manualLabel(m)}<br/>{reportTime(m.checkIn)} – {reportTime(m.checkOut)}</span><ChevronRight size={17}/></button>)}</div>}
          <button type="button" className="daily-report" disabled={preview} onClick={()=>onReport(e.id,row?.date??date)}><Clock3 size={17}/> ดูรายละเอียด / ตรวจสอบเวลา <ChevronRight size={17}/></button>
        </div>}
      </article>;
    })}
    </div>
    <p className="daily-note">จำนวนสถานะอาจซ้อนกันได้ · ไม่ถือว่าขาดงานเพียงเพราะยังไม่ตอกบัตร · รายการย้อนหลังนับเป็นจำนวนรายการ</p>
  </>;
}
