import { useCallback,useEffect,useState } from 'react';
import { CalendarDays,ChevronDown,ChevronRight,Clock3,Search,Users } from 'lucide-react';
import { useAttendance } from './liveAttendance';
import { useReportHolidays,reportDate,reportTime } from './liveReports';
import { dailyAttendanceStatus,toThaiDate,bangkokInstant,type AttendanceRecord,type Employee,type EmployeeWorkPattern,type LeaveRequest } from './domain/attendanceRules';
import './hr-daily-dashboard.css';
import AdminEmployeeAvatar from './AdminEmployeeAvatar';

type Source={date:string;records:AttendanceRecord[];openDate?:string;ready:boolean;error:string};
type Props={employees:Employee[];employeesReady:boolean;employeesError:string;leaves:LeaveRequest[];leavesReady:boolean;leavesError:string;preview:boolean;onReport:(id:string,date:string,record?:AttendanceRecord|null,openDay?:boolean)=>void};
const label:Record<string,string>={working:'เข้างานแล้ว',finished:'เลิกงานแล้ว',checkout:'ยังไม่ตอกออก',ot:'กำลังทำ OT',incomplete:'เวลาไม่ครบ',holiday:'วันหยุด',leave:'ลา',scheduled:'ยังไม่ถึงเวลางาน',waiting:'ยังไม่ตอกเข้า',unknown:'รอตรวจข้อมูล',inactive:'ยังไม่เริ่มงาน / ปิดบัญชี'};
const filters=[['all','ทั้งหมด'],['arrived','เข้างานแล้ว'],['waiting','ยังไม่ตอกเข้า'],['late','สาย'],['leave','ลา'],['ot','กำลังทำ OT'],['incomplete','เวลาไม่ครบ']] as const;
type Filter=typeof filters[number][0];
function DailySource({uid,date,publish}:{uid:string;date:string;publish:(uid:string,s:Source)=>void}){
  const a=useAttendance(uid,date,false);
  useEffect(()=>publish(uid,{date,records:a.records,openDate:a.state?.open?a.state.date:undefined,ready:a.ready,error:a.error}),[uid,date,a.records,a.state,a.ready,a.error,publish]);
  return null;
}
function previewSource(e:Employee,date:string,index:number):Source{
  const checkIn=new Date(bangkokInstant(date,index===0?'08:12':'08:00')).toISOString();
  const records=index===0?[{id:date,employeeId:e.id,date,checkIn,checkOut:null}]:[];
  return {date,records,openDate:index===0?date:undefined,ready:true,error:''};
}
export default function DailyAttendanceDashboard({employees,employeesReady,employeesError,leaves,leavesReady,leavesError,preview,onReport}:Props){
  const [now,setNow]=useState(Date.now);
  const [source,setSource]=useState<Record<string,Source>>({});
  const [filter,setFilter]=useState<Filter>('all');
  const [showMore,setShowMore]=useState(false);
  const [search,setSearch]=useState('');
  const [expanded,setExpanded]=useState<string|null>(null);
  const publish=useCallback((uid:string,value:Source)=>setSource(old=>({...old,[uid]:value})),[]);
  useEffect(()=>{const refresh=()=>setNow(Date.now());const timer=window.setInterval(refresh,15000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};},[]);
  const date=toThaiDate(now),year=Number(date.slice(0,4));
  return <section className="daily-board" aria-label="ตรวจสอบการเข้างานวันนี้">
    {!preview&&employees.map(e=><DailySource key={e.id+':'+date} uid={e.id} date={date} publish={publish}/>)}
    {preview?<DashboardContent {...{employees,employeesReady,employeesError,leaves,leavesReady,leavesError,preview,onReport,now,date,filter,setFilter,showMore,setShowMore,search,setSearch,expanded,setExpanded}} sources={Object.fromEntries(employees.map((e,i)=>[e.id,previewSource(e,date,i)]))} holidays={{office:new Set(),field:new Set()}} synced={new Set([year-1,year])} calendarReady calendarError={false}/>:<LiveContent {...{employees,employeesReady,employeesError,leaves,leavesReady,leavesError,preview,onReport,now,date,filter,setFilter,showMore,setShowMore,search,setSearch,expanded,setExpanded}} sources={source}/>}
  </section>;
}
type ContentProps=Props&{sources:Record<string,Source>;now:number;date:string;filter:Filter;setFilter:(f:Filter)=>void;showMore:boolean;setShowMore:(v:boolean)=>void;search:string;setSearch:(s:string)=>void;expanded:string|null;setExpanded:(s:string|null)=>void};
function LiveContent(props:ContentProps){
  const calendar=useReportHolidays(Number(props.date.slice(0,4)));
  return <DashboardContent {...props} holidays={calendar.datesByPattern} synced={calendar.synced} calendarReady={calendar.ready} calendarError={calendar.error}/>;
}
function DashboardContent({employees,employeesReady,employeesError,leaves,leavesReady,leavesError,preview,onReport,sources,now,date,filter,setFilter,showMore,setShowMore,search,setSearch,expanded,setExpanded,holidays,synced,calendarReady,calendarError}:ContentProps&{holidays:Record<EmployeeWorkPattern,ReadonlySet<string>>;synced:ReadonlySet<number>;calendarReady:boolean;calendarError:boolean}){
  const rows=employees.map(e=>{
    const s=sources[e.id]?.date===date?sources[e.id]:undefined;
    const ready=!!s?.ready&&!s.error&&leavesReady&&!leavesError&&calendarReady&&!calendarError;
    const value=ready?dailyAttendanceStatus(e,date,s.records,s.openDate,leaves,holidays[e.workPattern],synced,now):null;
    return {e,s,value,active:e.active&&(!e.startDate||e.startDate<=date)};
  }).filter(r=>r.active);
  const active=rows.filter(r=>r.active);
  const ready=employeesReady&&!employeesError&&active.every(r=>r.value!==null);
  const match=(r:typeof rows[number],f:Filter)=>{
    if(!r.active)return false;
    if(f==='all')return true;
    const v=r.value;if(!v)return false;
    return f==='arrived'?v.arrived:f==='late'?(v.late??0)>0:f==='leave'?v.leave:f==='ot'?v.ot:f==='incomplete'?v.incomplete||v.status==='checkout':v.status==='waiting';
  };
  const count=(f:Filter)=>f==='all'?(employeesReady&&!employeesError?active.length:'—'):ready&&(!['waiting','late','leave','ot'].includes(f)||synced.has(Number(date.slice(0,4))))?active.filter(r=>match(r,f)).length:'—';
  const filtered=rows.filter(r=>match(r,filter)&&[r.e.code,r.e.firstName,r.e.lastName,r.e.nickname,r.e.department].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <div className="daily-title"><div><small>สถานะพนักงานวันนี้</small><h2><CalendarDays size={23}/>{reportDate(date)}</h2></div><span className="daily-live"><i/>{preview?'ตัวอย่าง':'ข้อมูลสด'}</span></div>
    <div className="daily-summary" aria-label="ตัวกรองสถานะ">{filters.filter(([key])=>showMore||['all','arrived','waiting','incomplete'].includes(key)).map(([key,name])=><button key={key} type="button" aria-pressed={filter===key} className={filter===key?'selected':''} data-kind={key} onClick={()=>setFilter(key)}><strong>{count(key)}</strong><span>{name}</span></button>)}</div>
    <button type="button" className="daily-more" aria-expanded={showMore} onClick={()=>{if(showMore&&!['all','arrived','waiting','incomplete'].includes(filter))setFilter('all');setShowMore(!showMore);}}>{showMore?'แสดงน้อยลง':'ดูสถานะอื่น (สาย · ลา · OT)'} <ChevronDown size={16}/></button>
    {employeesError||leavesError||calendarError||active.some(r=>r.s?.error)?<p className="daily-warning" role="alert">{employeesError||leavesError||(calendarError?'โหลดปฏิทินบริษัทไม่ได้':'โหลดข้อมูลเวลาบางรายการไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อและสิทธิ์')}</p>:!ready?<p className="daily-warning" role="status">กำลังโหลดข้อมูลจากระบบ…</p>:null}
    {calendarReady&&!synced.has(Number(date.slice(0,4)))&&<p className="daily-warning">ยังไม่มีปฏิทินบริษัทที่ยืนยันแล้ว · สถานะสายและ OT ที่ต้องใช้ปฏิทินจะแสดงเป็นรอตรวจข้อมูล</p>}
    <label className="daily-search"><Search size={19}/><input type="search" name="q" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing)e.currentTarget.blur();}} aria-label="ค้นหาพนักงานวันนี้" placeholder="ค้นหาชื่อ หรือรหัสพนักงาน" value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <div className="daily-list">
    {filtered.length===0?<div className="daily-empty"><Users size={25}/><span>{ready?'ไม่มีรายการในตัวกรองนี้':'กำลังตรวจข้อมูลพนักงาน'}</span></div>:filtered.map(({e,s,value})=>{
      const row=value?.record??(s?.ready&&!s.error?s.records.find(r=>r.date===(s.openDate??date))??s.records.find(r=>r.date===date):undefined),open=expanded===e.id;
      const status=s?.error?'โหลดไม่สำเร็จ':!value?'กำลังโหลด…':label[value.status]??'รอตรวจสอบ';
      return <article key={e.id} className="daily-person">
        <button type="button" className="daily-row" aria-expanded={open} onClick={()=>setExpanded(open?null:e.id)}>
          <AdminEmployeeAvatar uid={e.id} enabled={!preview} className="daily-avatar"/><span className="daily-name"><strong>{e.firstName} {e.lastName}</strong><small>{e.code||'ยังไม่มีรหัส'}{e.department?' · '+e.department:''}</small></span>
          <span className="daily-row-end"><span className="daily-badge" data-kind={value?.status}>{status}</span>{(value?.late??0)>0&&<small className="daily-late">สาย {value?.late} นาที</small>}</span><ChevronDown className={open?'daily-chevron open':'daily-chevron'} size={19}/>
        </button>
        {open&&<div className="daily-detail">
          <div className="daily-times"><div><span>เข้างาน</span><strong className={row?.manualIn?'hr-manual-text':undefined}>{reportTime(row?.checkIn)}{row?.manualIn?' *':''}</strong></div><div><span>เลิกงาน</span><strong className={row?.manualOut?'hr-manual-text':undefined}>{reportTime(row?.checkOut)}{row?.manualOut?' *':''}</strong></div></div>
          {row&&row.date!==date&&<small>กะเริ่มวันที่ {reportDate(row.date)} · ยังไม่ปิดกะ</small>}
          {!!value?.leaveText&&<small>การลาที่อนุมัติ: {value.leaveText}</small>}
          {value?.ot&&<small>OT กำลังดำเนินการ · ยังไม่สรุปจนตอกออก</small>}
          <button type="button" className="daily-report" onClick={()=>onReport(e.id,row?.date??date,row??(s?.ready&&!s.error?null:undefined))}><Clock3 size={17}/> ดูรายละเอียด / จัดการเวลา <ChevronRight size={17}/></button>
        </div>}
      </article>;
    })}
    </div>
    <p className="daily-note">จำนวนสถานะอาจซ้อนกันได้ · ไม่ถือว่าขาดงานเพียงเพราะยังไม่ตอกบัตร</p>
  </>;
}
