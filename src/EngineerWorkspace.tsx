import {useEffect,useId,useMemo,useRef,useState,type FormEvent} from 'react';
import {ArrowLeft,CalendarDays,ChevronLeft,ChevronRight,Clock3,MapPin,Plus,RefreshCw,BriefcaseBusiness,ChevronDown,CheckCircle2,Users,ClipboardList} from 'lucide-react';
import type {LiveAccount} from './liveAccount';
import {canAccessEngineer} from './domain/adminAccess';
import {AttendanceDate} from './AttendanceControls';
import {useSheetSwipe} from './useSheetSwipe';
import {blankJob,calendarDays,jobDate,jobTime,jobDraft,jobsOnDay,monthShift,validateJob,JOB_DAY_MS,jobInstant,JOB_STATUS} from './domain/jobCalendar';
import type {CalendarJob,JobDraft,JobStatus} from './domain/jobCalendar';
import {cancelCompanyJob,saveCompanyJob,useJobCalendar,useEngineerDay} from './liveJobCalendar';
import JobTeamEditor,{type TeamSource} from './JobTeamEditor';
import {DaySummary,DayRoster} from './EngineerDayPanel';
import {membersForDay,type DayOverview} from './domain/engineerDay';
import './engineer-workspace.css';

const weekday=['จ.','อ.','พ.','พฤ.','ศ.','ส.','อา.'];
const months=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const dateLabel=(d:string)=>d.split('-').reverse().join('/');
const monthLabel=(m:string)=>months[Number(m.slice(5))-1]+' '+m.slice(0,4);
const jobSpan=(j:CalendarJob)=>dateLabel(jobDate(j.startsAt))+' '+jobTime(j.startsAt)+' – '+(jobDate(j.startsAt)!==jobDate(j.endsAt)?dateLabel(jobDate(j.endsAt))+' ':'')+jobTime(j.endsAt);
function Status({status}:{status:JobStatus}){return <span className={'eng-status eng-'+status}>{JOB_STATUS[status]}</span>;}

function JobEditor({initial,existing,canWrite,onDismiss,onSaved,previewSave}:{initial:JobDraft;existing?:CalendarJob;canWrite:boolean;onDismiss:()=>void;onSaved:(message:string,date:string)=>void;previewSave?:(draft:JobDraft,existing:CalendarJob|undefined,cancel:boolean)=>void}){
 const [draft,setDraft]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState(''),[confirmCancel,setConfirmCancel]=useState(false),[closing,setClosing]=useState(false);
 const ref=useRef<HTMLDialogElement>(null),lock=useRef(false),heading=useId();
 const closed=existing?.status==='cancelled';
 const disabled=busy||closing||closed||!canWrite;
 const dismiss=()=>{if(!lock.current)setClosing(true);};
 const swipe=useSheetSwipe(dismiss,busy||closing);
 useEffect(()=>{const el=ref.current;el?.showModal();return()=>{if(el?.open)el.close();};},[]);
 useEffect(()=>{if(!closing)return;const timer=window.setTimeout(onDismiss,window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:200);return()=>window.clearTimeout(timer);},[closing,onDismiss]);
 function field<K extends keyof JobDraft>(key:K,value:JobDraft[K]){setDraft(prev=>({...prev,[key]:value}));setError('');setConfirmCancel(false);}
 const run=async(cancel:boolean)=>{
   if(lock.current||disabled)return;
   lock.current=true;setBusy(true);setError('');
   try{
    if(previewSave){previewSave(draft,existing,cancel);onSaved(cancel?'ยกเลิกงานทดลองแล้ว':'บันทึกงานทดลองแล้ว',cancel?initial.startDate:draft.startDate);}
    else if(cancel&&existing){await cancelCompanyJob(existing);onSaved('ยกเลิกกำหนดการแล้ว',initial.startDate);}
    else{await saveCompanyJob(draft,existing);onSaved('บันทึกกำหนดการเรียบร้อย',draft.startDate);}
   }catch(e){setError(e instanceof Error&& !('code' in e)?e.message:'บันทึกไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อและสิทธิ์แล้วลองใหม่');}
   finally{lock.current=false;setBusy(false);}
 };
 const submit=(e:FormEvent)=>{e.preventDefault();void run(false);};
 return <dialog className={'eng-dialog'+(closing?' eng-closing':'')} ref={ref} aria-labelledby={heading} onCancel={e=>{e.preventDefault();dismiss();}} onClick={e=>{if(e.target===e.currentTarget)dismiss();}} {...swipe}>
   <form onSubmit={submit} className="eng-form">
    <div className="eng-dialog-header" data-sheet-drag><div className="eng-handle"/><div><h2 id={heading}>{closed?'กำหนดการที่ยกเลิก':existing?'แก้ไขกำหนดการ':'สร้างกำหนดการ'}</h2><button className="eng-icon" type="button" disabled={busy||closing} onClick={dismiss} aria-label="ปิด"><ChevronDown size={23}/></button></div></div>
    <div className="eng-form-scroll">
     <label>ชื่องาน <span className="eng-required">*</span><input required maxLength={150} value={draft.title} disabled={disabled} onChange={e=>field('title',e.target.value)} placeholder="เช่น ตรวจระบบปรับอากาศ"/></label>
     <label>ลูกค้า / โครงการ<input maxLength={150} value={draft.project} disabled={disabled} onChange={e=>field('project',e.target.value)} placeholder="ชื่อบริษัทหรือโครงการ"/></label>
     <label>สถานที่<input maxLength={200} value={draft.location} disabled={disabled} onChange={e=>field('location',e.target.value)} placeholder="อาคารหรือไซต์งาน"/></label>
     <div className="eng-form-grid">
      <label>วันที่เริ่ม<AttendanceDate aria-label="วันที่เริ่ม" value={draft.startDate} disabled={disabled} onChange={e=>{const startDate=e.target.value;setDraft(old=>({...old,startDate,endDate:old.endDate<startDate?startDate:old.endDate}));setError('');setConfirmCancel(false);}}/></label>
      <label>เวลาเริ่ม<input aria-label="เวลาเริ่ม" type="time" required value={draft.startTime} disabled={disabled} onChange={e=>field('startTime',e.target.value)}/></label>
      <label>วันที่สิ้นสุด<AttendanceDate aria-label="วันที่สิ้นสุด" value={draft.endDate} disabled={disabled} onChange={e=>field('endDate',e.target.value)}/></label>
      <label>เวลาสิ้นสุด<input aria-label="เวลาสิ้นสุด" type="time" required value={draft.endTime} disabled={disabled} onChange={e=>field('endTime',e.target.value)}/></label>
     </div>
     <small className="eng-hint">หากเลิกงานเที่ยงคืน ให้เลือกวันที่ถัดไปและเวลา 00:00</small>
     <label>รายละเอียด<textarea rows={3} maxLength={2000} value={draft.details} disabled={disabled} onChange={e=>field('details',e.target.value)} placeholder="รายละเอียดที่ทีมงานควรทราบ"/></label>
     {existing&&!closed&&<label>สถานะ<select value={draft.status} disabled={disabled} onChange={e=>field('status',e.target.value as JobStatus)}>{(['unassigned','assigned','in_progress','completed'] as const).filter(s=>s!=='assigned'||existing.status==='assigned').map(s=><option key={s} value={s}>{JOB_STATUS[s]}</option>)}</select></label>}
     {closed&&<Status status="cancelled"/>}
     {error&&<p role="alert" className="eng-error">{error}</p>}
     {!canWrite&&!closed&&<p role="status" className="eng-error">ยังไม่ได้ยืนยันข้อมูลกับเซิร์ฟเวอร์ ไม่สามารถบันทึกได้ในขณะนี้</p>}
     {confirmCancel&&<div className="eng-confirm"><strong>ยืนยันยกเลิกกำหนดการนี้?</strong><p>จะเก็บประวัติงานไว้ แต่ไม่สามารถแก้ไขรายการที่ยกเลิกแล้วได้</p><button type="button" disabled={disabled} className="eng-danger" onClick={()=>void run(true)}>ยืนยันยกเลิกงาน</button><button type="button" disabled={busy} onClick={()=>setConfirmCancel(false)}>กลับไปแก้ไข</button></div>}
    </div>
    <footer className="eng-form-footer">{existing&&!closed&&!confirmCancel&&<button type="button" className="eng-cancel-action" disabled={disabled} onClick={()=>setConfirmCancel(true)}>ยกเลิกงาน</button>}<button type="button" disabled={busy||closing} onClick={dismiss}>{closed?'ปิด':'ปิดหน้าต่าง'}</button>{!closed&&!confirmCancel&&<button type="submit" className="eng-primary" disabled={disabled}>{busy?'กำลังบันทึก...':'บันทึกงาน'}</button>}</footer>
   </form>
 </dialog>;
}

export default function EngineerWorkspace({account,onBack,preview=false}:{account:LiveAccount;onBack:()=>void;preview?:boolean}){
 const allowed=canAccessEngineer(account);
 const today=jobDate(Date.now());
 const [selected,setSelected]=useState(today),[month,setMonth]=useState(today.slice(0,7)),[retry,setRetry]=useState(0);
 const [editor,setEditor]=useState<{initial:JobDraft;existing?:CalendarJob}|null>(null);
 const [notice,setNotice]=useState('');
 const [view,setView]=useState<'calendar'|'teams'|'staff'>('calendar');
 const [dayRetry,setDayRetry]=useState(0);
 const [team,setTeam]=useState<{job:CalendarJob;date:string}|null>(null);
 const live=useJobCalendar(allowed&&!preview,month,retry);
 const [sample,setSample]=useState<CalendarJob[]>(()=>preview?[{...validateJob({...blankJob(today),title:'ตรวจระบบ Chiller (ทดลอง)',project:'โครงการ A',location:'อาคาร A',details:'ตรวจสอบระบบน้ำเย็น',endDate:jobDate(jobInstant(today)+2*JOB_DAY_MS)}),id:'demo-job-1',revision:'0'},{...validateJob({...blankJob(today),title:'ซ่อม AHU (ทดลอง)',location:'อาคาร B',startTime:'13:00',endTime:'17:00'}),id:'demo-job-2',revision:'0'}]:[]);
 const sampleTeams=useRef<Record<string,string[]>>({});
 const demoPeople=[{id:'qa1',code:'QA001',name:'สมชาย ทดลอง',nickname:'ชาย'},{id:'qa2',code:'QA002',name:'สมศักดิ์ ทดลอง',nickname:'ศักดิ์'},{id:'qa3',code:'QA003',name:'มานะ ทดลอง',nickname:'นะ'},{id:'qa4',code:'QA004',name:'วิชัย ทดลอง',nickname:'ชัย'}];
 const latestSample=useRef(sample);
 latestSample.current=sample;
 const demoRoster=(date:string):DayOverview=>{
  const jobs=jobsOnDay(latestSample.current,date).filter(j=>j.status!=='cancelled');
  const people=demoPeople.map(p=>({...p,leave:p.id==='qa3'?'morning' as const:null,jobs:[...jobs.filter(j=>(sampleTeams.current[j.id+':'+date]??[]).includes(p.id)).map(j=>({jobId:j.id,title:j.title})),...(p.id==='qa2'?[{jobId:null,title:'งานตรวจหน้างาน (ทดลอง)'}]:[])]}));
  return {people,teams:jobs.flatMap(j=>people.filter(p=>p.jobs.some(x=>x.jobId===j.id)).map(p=>({jobId:j.id,employeeId:p.id,name:p.name,code:p.code,available:true})))};
 };
 const demoRosterRef=useRef(demoRoster);demoRosterRef.current=demoRoster;
 const previewSource=useMemo<TeamSource>(()=>({
  load:async(job,date)=>({revision:job.revision,selected:sampleTeams.current[job.id+':'+date]??[],previous:sampleTeams.current[job.id+':'+jobDate(jobInstant(date)-JOB_DAY_MS)]??[],people:demoRosterRef.current(date).people.map(p=>({id:p.id,code:p.code,name:p.name,nickname:p.nickname,warnings:[...(p.jobs.some(x=>x.jobId!==job.id)?['ติดงานอื่นในวันเดียวกัน']:[]),...(p.leave?['ลาช่วงเช้า']:[])]}))}),
  save:async(job,date,_revision,ids)=>{sampleTeams.current[job.id+':'+date]=ids;setSample(old=>old.map(j=>j.id===job.id?{...j,status:j.status==='unassigned'||j.status==='assigned'?(Object.entries(sampleTeams.current).some(([k,v])=>k.startsWith(job.id+':')&&v.length)?'assigned':'unassigned'):j.status,revision:String(Date.now())}:j));}
 }),[]);
 const previewSave=(draft:JobDraft,existing:CalendarJob|undefined,cancel:boolean)=>{
  if(cancel&&existing){for(const k of Object.keys(sampleTeams.current))if(k.startsWith(existing.id+':'))delete sampleTeams.current[k];setSample(old=>old.map(j=>j.id===existing.id?{...j,status:'cancelled'}:j));return;}
  const fields=validateJob(draft);
  if(existing){const staffed=Object.entries(sampleTeams.current).some(([k,v])=>k.startsWith(existing.id+':')&&v.length);if(staffed&&(existing.startsAt!==fields.startsAt||existing.endsAt!==fields.endsAt))throw new Error('งานนี้จัดทีมแล้ว กรุณาเอาทีมออกทุกวันก่อนเปลี่ยนวันหรือเวลา');setSample(old=>old.map(j=>j.id===existing.id?{...j,...fields,status:fields.status==='assigned'||fields.status==='unassigned'?(staffed?'assigned':'unassigned'):fields.status,revision:String(Date.now())}:j));}
  else setSample(old=>[...old,{...fields,id:'demo-'+crypto.randomUUID(),revision:'0'}]);
 };
 const rows=preview?sample:live.rows,ready=preview||live.ready,confirmed=preview||live.confirmed,error=preview?'':live.error;
 const writable=ready&&confirmed&&!error;
 const currentJobs=jobsOnDay(rows,selected);
 const key=currentJobs.map(j=>j.id+':'+j.revision).join('|');
 const day=useEngineerDay(allowed&&!preview&&writable,selected,key,dayRetry);
 const overview=preview?demoRoster(selected):day.data;
 const overviewError=preview?'':day.error;
 const activeJobs=currentJobs.filter(j=>j.status!=='cancelled'&&j.status!=='completed');
 const dayLoading=writable&&!overview&&!overviewError;
 if(!allowed)return null;
 const chooseDay=(date:string)=>{setSelected(date);setMonth(date.slice(0,7));setNotice('');};
 const navigate=(value:string)=>{if(value)chooseDay(value===today.slice(0,7)?today:value+'-01');};
 const showNew=()=>setEditor({initial:blankJob(selected)});
 return <main className="engineer-workspace">
  <header className="eng-header"><button type="button" className="eng-back" onClick={onBack}><ArrowLeft size={20}/><span>หน้าตอกบัตร</span></button><strong>STE</strong><span className="eng-role">{account.role==='dev'?'Dev':'Engineer'}</span></header>
  <section className="engineer-content">
   <div className="eng-title"><div><h1>{view==='calendar'?'ปฏิทินจัดงาน':view==='teams'?'จัดทีมรายวัน':'พนักงานภาคสนาม'}</h1><p>{account.firstName} {account.lastName}</p></div><button type="button" className="eng-primary" onClick={showNew} disabled={!writable}><Plus size={20}/> <span>สร้างงาน</span></button></div>
   {preview&&<div className="eng-loading" role="status">โหมดทดลอง · ข้อมูลจำลองเท่านั้น ไม่เชื่อม Firebase และไม่ส่งแจ้งเตือน</div>}
   {notice&&<div className="eng-notice" role="status"><CheckCircle2 size={19}/>{notice}</div>}
   {error?<div className="eng-error" role="alert">{error}<button type="button" onClick={()=>setRetry(n=>n+1)}><RefreshCw size={16}/> ลองใหม่</button></div>:!ready||!confirmed?<div className="eng-loading" role="status">{ready&&rows.length?'ข้อมูลล่าสุดที่บันทึกไว้ · กำลังเชื่อมต่อ…':'กำลังโหลดปฏิทินงาน…'}</div>:null}
   <nav className="eng-workspace-nav" aria-label="เมนูวิศวกร">{([{id:'calendar',label:'ปฏิทิน',Icon:CalendarDays},{id:'teams',label:'จัดทีม',Icon:ClipboardList},{id:'staff',label:'พนักงาน',Icon:Users}] as const).map(({id,label,Icon})=><button key={id} type="button" aria-pressed={view===id} onClick={()=>setView(id)}><Icon size={19}/>{label}</button>)}</nav>
   {view!=='calendar'&&<div className="eng-date-strip"><button className="eng-icon" type="button" aria-label="วันก่อนหน้า" onClick={()=>chooseDay(jobDate(jobInstant(selected)-JOB_DAY_MS))}><ChevronLeft size={20}/></button><AttendanceDate aria-label="เลือกวันจัดงาน" value={selected} onChange={e=>{if(e.target.value)chooseDay(e.target.value);}}/><button className="eng-icon" type="button" aria-label="วันถัดไป" onClick={()=>chooseDay(jobDate(jobInstant(selected)+JOB_DAY_MS))}><ChevronRight size={20}/></button><button type="button" onClick={()=>chooseDay(today)}>วันนี้</button></div>}
   <DaySummary date={selected} data={overview} jobIds={activeJobs.map(j=>j.id)} error={overviewError} loading={dayLoading} onRefresh={()=>setDayRetry(n=>n+1)} onStaff={()=>setView('staff')} onJobs={()=>setView('teams')}/>
   {view==='staff'?(overview?<DayRoster data={overview}/>:<section className="eng-card eng-roster"><p className="eng-roster-empty">{overviewError||error||'กำลังโหลดรายชื่อช่าง...'}</p></section>):<div className={'eng-layout'+(view==='teams'?' eng-layout--daily':'')}>
    {view==='calendar'&&<section className="eng-card eng-calendar" aria-label="ปฏิทินงานรายเดือน">
     <div className="eng-calendar-toolbar">
      <div className="eng-month-nav"><button className="eng-icon" type="button" aria-label="เดือนก่อนหน้า" disabled={month<='1900-01'} onClick={()=>navigate(monthShift(month,-1))}><ChevronLeft size={22}/></button><AttendanceDate mode="month" aria-label="เลือกเดือน" value={month} onChange={e=>navigate(e.target.value)}/><button className="eng-icon" type="button" aria-label="เดือนถัดไป" disabled={month>='2100-12'} onClick={()=>navigate(monthShift(month,1))}><ChevronRight size={22}/></button></div>
      <button type="button" className="eng-today" onClick={()=>chooseDay(today)}>วันนี้</button>
     </div>
     <h2 className="eng-month-label">{monthLabel(month)}</h2>
     <div className="eng-grid">
      {weekday.map(d=><div key={d} className="eng-weekday">{d}</div>)}
      {calendarDays(month).map(date=>{
        const items=jobsOnDay(rows,date);
        return <button className={'eng-day'+(date.slice(0,7)!==month?' eng-outside':'')+(date===today?' eng-is-today':'')+(selected===date?' eng-selected':'')} type="button" key={date} aria-pressed={selected===date} aria-label={dateLabel(date)+' · '+items.length+' งาน'} onClick={()=>chooseDay(date)}>
         <span className="eng-day-number">{Number(date.slice(8))}</span>
         <span className="eng-day-events" aria-hidden="true">{items.slice(0,2).map(j=><span key={j.id} className={'eng-event eng-'+j.status} title={j.title}><span className="eng-dot"/><span className="eng-event-title">{j.title}</span></span>)}{items.length>2&&<small>+{items.length-2}</small>}</span>
        </button>;
      })}
     </div>
     <div className="eng-legend">{(Object.keys(JOB_STATUS) as JobStatus[]).map(s=><Status key={s} status={s}/>)}</div>
    </section>}
    <section className="eng-card eng-agenda" aria-label="กำหนดการวันที่เลือก">
     <div className="eng-agenda-heading"><div><h2><CalendarDays size={20}/> {dateLabel(selected)}</h2><p>{ready&&!error?currentJobs.length+' กำหนดการ':'กำหนดการ'}</p></div><button type="button" className="eng-icon eng-add-small" onClick={showNew} disabled={!writable} aria-label="สร้างงานในวันที่เลือก"><Plus size={24}/></button></div>
     {ready&&!error&&currentJobs.length>0?<div className="eng-jobs">{currentJobs.map(job=><div key={job.id} className="eng-job-wrap"><button type="button" className="eng-job" onClick={()=>setEditor({initial:jobDraft(job),existing:job})}>
       <div className="eng-job-head"><Status status={job.status}/><ChevronRight size={18}/></div><strong>{job.title}</strong>
       {job.project&&<span><BriefcaseBusiness size={15}/>{job.project}</span>}
       {job.location&&<span><MapPin size={15}/>{job.location}</span>}
       <span><Clock3 size={15}/>{jobSpan(job)}</span>
       {job.details&&<p>{job.details}</p>}
      </button>{job.status!=='cancelled'&&<>{overview&&<div className="eng-job-team"><span><Users size={15}/><strong>{membersForDay(overview,job.id).length?membersForDay(overview,job.id).length+' คนในวันนี้':'ยังไม่ได้จัดทีมวันนี้'}</strong></span>{membersForDay(overview,job.id).length>0&&<small>{membersForDay(overview,job.id).map(p=>p.name+(p.available?'':' (ไม่พร้อมรับงาน)')).join(' · ')}</small>}</div>}<button className="eng-team-button" disabled={!writable} type="button" onClick={()=>setTeam({job,date:selected})}>{overview&&membersForDay(overview,job.id).length?'แก้ไขทีม':'จัดทีม'} วันที่ {dateLabel(selected)}</button></>}</div>)}</div>:writable?<div className="eng-empty"><CalendarDays size={34}/><strong>ยังไม่มีกำหนดการ</strong><button type="button" onClick={showNew}>+ สร้างงานในวันนี้</button></div>:null}
    </section>
   </div>}
  </section>
  {team&&<JobTeamEditor provider={preview?previewSource:undefined} job={team.job} date={team.date} onClose={()=>setTeam(null)} onSaved={()=>{setTeam(null);setDayRetry(n=>n+1);setNotice('บันทึกทีมช่างเรียบร้อย');}}/>}
  {editor&&<JobEditor previewSave={preview?previewSave:undefined} initial={editor.initial} existing={editor.existing} canWrite={writable} onDismiss={()=>setEditor(null)} onSaved={(message,date)=>{setEditor(null);chooseDay(date);setNotice(message);}}/>}
 </main>;
}
