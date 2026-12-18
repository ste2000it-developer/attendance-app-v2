import {useEffect,useState} from 'react';
import {CalendarDays,ChevronRight,Clock3,MapPin,BriefcaseBusiness,FileText} from 'lucide-react';
import {doc,onSnapshot} from 'firebase/firestore';
import {db} from './liveAccount';
import type {Assignment} from './liveAssignments';
import {jobInstant,type CalendarJob} from './domain/jobCalendar';
import {todayWorkDetails} from './domain/todayWork';
import './today-work.css';

function useAssignedJob(id?:string){
 const [state,setState]=useState<{id:string;job?:CalendarJob}>({id:''});
 useEffect(()=>{
  if(!id)return;
  setState({id});
  return onSnapshot(doc(db,'companyJobs',id),snap=>{
   const data=snap.data();
   if(!data||typeof data.startsAt?.toMillis!=='function'||typeof data.endsAt?.toMillis!=='function'){setState({id});return;}
   const {title,project,location,details,startsAt,endsAt,status}=data;
   setState({id,job:{id,title,project,location,details,startsAt:startsAt.toMillis(),endsAt:endsAt.toMillis(),status,revision:''}});
  },()=>setState({id}));
 },[id]);
 return state.id===id?state.job:undefined;
}
function WorkRow({row,previewJob}:{row:Assignment;previewJob?:CalendarJob}){
 const liveJob=useAssignedJob(previewJob?undefined:row.jobId);
 const work=todayWorkDetails(row,previewJob??liveJob);
 return <article className="today-work-item">
  <h3>{work.title}</h3>
  {work.time&&<div className="today-work-field"><Clock3 size={15}/><span>{work.time}</span></div>}
  {work.range&&<div className="today-work-field"><CalendarDays size={15}/><span>ช่วงงาน {work.range}</span></div>}
  {work.project&&<div className="today-work-field"><BriefcaseBusiness size={15}/><span>โครงการ: {work.project}</span></div>}
  {work.location&&<div className="today-work-field"><MapPin size={15}/><span>สถานที่: {work.location}</span></div>}
  {work.details&&<div className="today-work-field today-work-description"><FileText size={15}/><span>{work.details}</span></div>}
 </article>;
}
export default function TodayWorkCard({rows,previewJobs,onOpen}:{rows:Assignment[];previewJobs?:CalendarJob[];onOpen:()=>void}){
 return <section className="work-section today-work-expanded" aria-labelledby="work-title">
  <div className="today-work-surface">
   <button className="today-work-heading" type="button" onClick={onOpen} aria-label="งานวันนี้ เปิดปฏิทิน"><span className="today-work-heading-icon"><CalendarDays size={22}/></span><strong id="work-title">งานวันนี้</strong><span className="today-work-count">{rows.length} งาน</span><ChevronRight size={19}/></button>
   <div className="today-work-list" role="region" aria-label="รายละเอียดงานวันนี้" tabIndex={0}>
    {rows.map(row=><WorkRow key={row.id} row={row} previewJob={previewJobs?.find(j=>j.id===row.jobId)}/>)}
   </div>
  </div>
 </section>;
}
export function demoTodayWork(date:string){
 const jobs:CalendarJob[]=[
 {id:'work-demo-1',title:'ตรวจสอบระบบ Chiller',project:'โครงการอาคาร A',location:'ห้องเครื่อง ชั้น 2',details:'ตรวจสอบแรงดันและอุณหภูมิน้ำเย็น\nบันทึกค่าการทำงาน และรายงานผลให้วิศวกร',startsAt:jobInstant(date,'08:00'),endsAt:jobInstant(date,'12:00'),status:'assigned',revision:'demo'},
 {id:'work-demo-2',title:'ซ่อมบำรุง AHU',project:'โครงการอาคาร B',location:'ชั้น 3',details:'ตรวจเช็กแผ่นกรองและสายพาน\nทดสอบระบบหลังซ่อมเสร็จ',startsAt:jobInstant(date,'13:00'),endsAt:jobInstant(date,'17:00'),status:'assigned',revision:'demo'}
 ];
 const rows:Assignment[]=jobs.map(j=>({id:j.id+'-assignment',jobId:j.id,employeeId:'demo',date,title:j.title,details:j.details,status:'assigned'}));
 return {rows,jobs};
}
