import {useState} from 'react';
import {CalendarDays,ClipboardList,Users,UserCheck,RefreshCw,Search} from 'lucide-react';
import {dayCounts,personStatus,LEAVE_LABEL,type DayOverview,type PersonStatus} from './domain/engineerDay';
export function DaySummary({data,date,jobIds,error,loading,onRefresh,onStaff,onJobs}:{data:DayOverview|null;date:string;jobIds:string[];error:string;loading:boolean;onRefresh:()=>void;onStaff:()=>void;onJobs:()=>void}){
 const counts=data?dayCounts(data,jobIds):null;
 return <section className="eng-card eng-day-summary" aria-label="ภาพรวมวันที่เลือก">
  <div className="eng-summary-heading"><div><h2><CalendarDays size={19}/> ภาพรวมวันที่เลือก</h2><p>{date.split('-').reverse().join('/')}</p></div><button type="button" className="eng-icon" disabled={loading} onClick={onRefresh} aria-label="รีเฟรชภาพรวม"><RefreshCw size={18}/></button></div>
  {error?<p className="eng-day-error" role="alert">{error}</p>:null}
  <div className="eng-summary-metrics">
   <button type="button" onClick={onJobs}><ClipboardList size={19}/><strong>{counts?counts.jobs:'–'}</strong><small>งานทั้งหมด</small></button>
   <button type="button" className="eng-metric-waiting" onClick={onJobs}><Users size={19}/><strong>{counts?counts.waiting:'–'}</strong><small>ยังไม่มีทีมพร้อม</small></button>
   <button type="button" className="eng-metric-free" onClick={onStaff}><UserCheck size={19}/><strong>{counts?counts.free:'–'}</strong><small>ช่างที่ว่าง</small></button>
  </div>
  {loading&&!error&&<p className="eng-day-loading" role="status">กำลังโหลดข้อมูลทีม...</p>}
 </section>;
}
const names:Record<PersonStatus,string>={free:'ว่าง',busy:'มีงาน',leave:'ลา'};
export function DayRoster({data}:{data:DayOverview}){
 const [search,setSearch]=useState(''),[filter,setFilter]=useState<PersonStatus|'all'>('all');
 const list=data.people.filter(p=>(filter==='all'||personStatus(p)===filter)&&[p.name,p.code,p.nickname].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
 return <section className="eng-card eng-roster" aria-label="ความพร้อมของช่าง">
  <div className="eng-agenda-heading"><div><h2><Users size={20}/> ความพร้อมของช่าง</h2><p>เฉพาะพนักงานภาคสนามที่เปิดใช้งาน · {data.people.length} คน</p></div></div>
  <div className="eng-roster-controls"><div className="eng-roster-search"><Search size={18}/><input aria-label="ค้นหาพนักงาน" placeholder="ชื่อ ชื่อเล่น หรือรหัส" value={search} onChange={e=>setSearch(e.target.value)}/></div>
  <div className="eng-roster-filters">{(['all','free','busy','leave'] as const).map(s=><button type="button" key={s} aria-pressed={filter===s} onClick={()=>setFilter(s)}>{s==='all'?'ทั้งหมด':names[s]} <b>{s==='all'?data.people.length:data.people.filter(p=>personStatus(p)===s).length}</b></button>)}</div></div>
  <div className="eng-roster-list">{list.length?list.map(p=><article key={p.id} className="eng-roster-row"><span className="eng-roster-avatar"><Users size={20}/></span><div className="eng-roster-info"><strong>{p.name||p.code}{p.nickname?' ('+p.nickname+')':''}</strong><small>{p.code}</small>{p.jobs.length>0&&<small>{p.jobs.map(j=>j.title).join(' · ')}</small>}{p.leave&&<small className="eng-roster-leave">{LEAVE_LABEL[p.leave]}</small>}</div><span className={'eng-status eng-roster-'+personStatus(p)}>{names[personStatus(p)]}</span></article>):<p className="eng-roster-empty">ไม่พบช่างตามตัวกรอง</p>}</div>
  <p className="eng-roster-foot">สถานะอ้างอิงงานที่มอบหมายและวันลาที่อนุมัติแล้ว ไม่ใช่สถานะตอกบัตร · กดรีเฟรชเพื่อดูข้อมูลล่าสุด</p>
 </section>;
}
