import SelectAllAssignees from './SelectAllAssignees';
import {useEffect,useId,useMemo,useRef,useState,type FormEvent} from 'react';
import {createPortal} from 'react-dom';
import {CalendarDays,ChevronDown,Search,Users,CheckCircle2} from 'lucide-react';
import {AttendanceDate, AttendanceTime} from './AttendanceControls';
import JobColorPicker from './JobColorPicker';
import {useSheetSwipe} from './useSheetSwipe';
import {blankJob,jobInstant,jobAssignmentDates,validateJob,type JobDraft,type JobFields} from './domain/jobCalendar';
import {jobAction,saveColoredJob} from './liveJobCalendar';
import './calendar-compose.css';

export type Assignee={id:string;code:string;name:string;nickname:string;workPattern:'office'|'field';warnings:string[];conflictDays:number};
export type CreateCalendarJob=(fields:JobFields,ids:string[],requestId:string,ack:boolean)=>Promise<void>;
export const demoPeople:Assignee[]=[
 {id:'demo-self',code:'DEMO01',name:'วิศวกร ตัวอย่าง',nickname:'',workPattern:'office',warnings:[],conflictDays:0},
 {id:'demo-tech',code:'DEMO02',name:'สมชาย ตัวอย่าง',nickname:'ชาย',workPattern:'field',warnings:[],conflictDays:0},
 {id:'demo-busy',code:'DEMO03',name:'สมศักดิ์ ตัวอย่าง',nickname:'ศักดิ์',workPattern:'field',warnings:['ติดงานอื่นในวันเดียวกัน'],conflictDays:1},
 {id:'demo-leave',code:'DEMO04',name:'วิชัย ตัวอย่าง',nickname:'ชัย',workPattern:'field',warnings:['ลาช่วงเช้า'],conflictDays:1}
];
export default function CalendarJobComposer({date,onClose,onSaved,preview=false,savePreview,previewRoster}:{date:string;onClose:()=>void;onSaved:()=>void;preview?:boolean;savePreview?:CreateCalendarJob;previewRoster?:(period:{startsAt:number;endsAt:number;dates:string[]})=>Assignee[]}){
 const [draft,setDraft]=useState<JobDraft>(()=>blankJob(date));
 const [ids,setIds]=useState<string[]>([]),[search,setSearch]=useState(''),[ack,setAck]=useState(false);
 const [roster,setRoster]=useState<{key:string;people:Assignee[];error:string}|null>(null),[retry,setRetry]=useState(0);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[closing,setClosing]=useState(false);
 const [requestId]=useState(()=>crypto.randomUUID());
 const ref=useRef<HTMLDialogElement>(null),lock=useRef(false),heading=useId();
 const dismiss=()=>{if(!lock.current)setClosing(true);};
 const swipe=useSheetSwipe(dismiss,busy||closing);
 const period=useMemo(()=>{try{const startsAt=jobInstant(date,draft.startTime),endsAt=jobInstant(draft.endDate,draft.endTime);return {startsAt,endsAt,dates:jobAssignmentDates(startsAt,endsAt)};}catch{return null;}},[date,draft.startTime,draft.endDate,draft.endTime]);
 const dates=period?.dates??[];
 const first=dates[0]??'',last=dates.at(-1)??'',key=period?.startsAt+':'+period?.endsAt+':'+retry;
 useEffect(()=>{const el=ref.current;el?.showModal();return()=>{if(el?.open)el.close();};},[]);
 useEffect(()=>{if(!closing)return;const t=window.setTimeout(onClose,window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:200);return()=>clearTimeout(t);},[closing,onClose]);
 useEffect(()=>{
  let stop=false;
  if(!period||!first||!last)return;
  const timer=window.setTimeout(()=>{
   if(preview){setRoster({key,people:previewRoster?previewRoster(period):demoPeople,error:''});return;}
   void jobAction({op:'creationRoster',date:first,through:last,startsAt:period.startsAt,endsAt:period.endsAt}).then(result=>{
    if(!stop){const resultPeople=(result.data as {people:Assignee[]}).people;setRoster({key,people:resultPeople,error:''});}
   },()=>{if(!stop)setRoster({key,people:[],error:'โหลดรายชื่อผู้รับผิดชอบไม่สำเร็จ กรุณาลองใหม่'});});
  },180);
  return()=>{stop=true;clearTimeout(timer);};
 },[key,first,last,period,preview,previewRoster]);
 const loaded=!!first&&roster?.key===key&&!roster.error;
 const people=loaded?roster!.people:[];
 const selected=people.filter(p=>ids.includes(p.id));
 const conflicts=selected.some(p=>p.warnings.length);
 const tooMany=ids.length>100||dates.length*ids.length>400;
 const filtered=people.filter(p=>[p.code,p.name,p.nickname].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
 const field=<K extends keyof JobDraft>(k:K,v:JobDraft[K])=>{setDraft(old=>({...old,[k]:v}));setError('');setAck(false);};
 const toggle=(id:string)=>{setIds(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);setAck(false);setError('');};
 const save=async(e:FormEvent)=>{e.preventDefault();if(lock.current||!loaded||tooMany||selected.length!==ids.length||(conflicts&&!ack))return;let fields:JobFields;
  try{fields=validateJob({...draft,startDate:date,status:'unassigned'});}catch(e){setError(e instanceof Error?e.message:'ข้อมูลไม่ถูกต้อง');return;}
  lock.current=true;setBusy(true);setError('');
  try{if(preview){if(!savePreview)throw Error('ไม่สามารถบันทึกข้อมูลทดลอง');await savePreview(fields,ids,requestId,ack);}else await saveColoredJob({op:'createWithTeamColor',jobId:requestId,fields,employeeIds:ids,acknowledge:ack});onSaved();}
  catch(e){setError(e instanceof Error?e.message:'บันทึกกำหนดการไม่สำเร็จ');}
  finally{lock.current=false;setBusy(false);}
 };
 return createPortal(<dialog ref={ref} className={'calendar-compose'+(closing?' is-closing':'')} aria-labelledby={heading} onCancel={e=>{e.preventDefault();dismiss();}} onPointerDown={e=>{e.stopPropagation();swipe.onPointerDown(e);}} onPointerMove={e=>{e.stopPropagation();swipe.onPointerMove(e);}} onPointerUp={e=>{e.stopPropagation();swipe.onPointerUp(e);}} onPointerCancel={e=>{e.stopPropagation();swipe.onPointerCancel(e);}}>
  <form className="cal-create-form" onSubmit={save}>
   <header className="cal-create-heading" data-sheet-drag><div className="cal-create-handle"/><div><h2 id={heading}>เพิ่มกำหนดการ</h2><button type="button" className="cal-create-close" onClick={dismiss} disabled={busy} aria-label="ปิดฟอร์มเพิ่มกำหนดการ"><ChevronDown size={24}/></button></div><p><CalendarDays size={16}/>{date.split('-').reverse().join('/')}{preview?' · ทดลองเท่านั้น':''}</p></header>
   <div className="cal-create-scroll">
    <label>ชื่องาน<input required maxLength={150} value={draft.title} disabled={busy} onChange={e=>field('title',e.target.value)} placeholder="ระบุชื่องาน"/></label>
     <label className="job-holiday-check">
       <input type="checkbox" checked={!!draft.holiday} disabled={busy} onChange={e=>field('holiday',e.currentTarget.checked)}/>
       <span>วันหยุดบริษัท<small>ทุกคนหยุดเต็มวัน · วันหยุดชดเชยแยกตามประเภทพนักงาน</small></span>
     </label>
     {!draft.holiday&&<JobColorPicker value={draft.color} onChange={color=>field('color',color)} disabled={busy}/> }
    <label>ลูกค้า / โครงการ<input maxLength={150} value={draft.project} disabled={busy} onChange={e=>field('project',e.target.value)} placeholder="ชื่อโครงการ (ถ้ามี)"/></label>
    <label>สถานที่<input maxLength={200} value={draft.location} disabled={busy} onChange={e=>field('location',e.target.value)} placeholder="ระบุสถานที่"/></label>
    <div className="cal-create-times"><label>เวลาเริ่ม<AttendanceTime required value={draft.startTime} disabled={busy} onChange={e=>field('startTime',e.target.value)}/></label><label>เวลาสิ้นสุด<AttendanceTime required value={draft.endTime} disabled={busy} onChange={e=>field('endTime',e.target.value)}/></label></div>
    <label>วันที่สิ้นสุด<AttendanceDate aria-label="วันที่สิ้นสุด" value={draft.endDate} disabled={busy} onChange={e=>field('endDate',e.target.value)}/></label>
    {!draft.holiday&&draft.endDate>date&&draft.startTime<draft.endTime&&<p className="cal-create-hint">เวลา {draft.startTime} – {draft.endTime} ของทุกวันในช่วงที่เลือก</p>}
    {!dates.length&&<p className="cal-create-error" role="status">กรุณาตรวจสอบช่วงวันที่และเวลา หากข้ามเที่ยงคืนให้เลือกวันถัดไป</p>}
    <label>รายละเอียด<textarea rows={2} maxLength={2000} value={draft.details} disabled={busy} onChange={e=>field('details',e.target.value)} placeholder="รายละเอียดงาน (ถ้ามี)"/></label>
    <section className="cal-create-team" aria-label="ผู้รับผิดชอบ"><div className="cal-create-team-heading"><Users size={21}/><div><h3>ผู้รับผิดชอบ</h3><small>เลือกได้หลายคน · เลือกแล้ว {ids.length} คน</small></div></div>
     {dates.length>1&&<p className="cal-create-hint">ผู้ที่เลือกจะได้รับมอบหมายทุกวันที่งานครอบคลุม ({dates.length} วัน) สามารถแก้ผู้รับผิดชอบแยกรายวันได้ในปฏิทิน</p>}
     <div className="cal-create-search"><Search size={17}/><input aria-label="ค้นหาผู้รับผิดชอบ" placeholder="ชื่อ ชื่อเล่น หรือรหัส" value={search} disabled={busy||!loaded} onChange={e=>setSearch(e.target.value)}/></div>
     {loaded&&<SelectAllAssignees people={filtered} ids={ids} disabled={busy} searching={!!search.trim()} onChange={next=>{setIds(next);setAck(false);setError("");}}/>}
     {loaded?<div className="cal-create-roster">{filtered.length?filtered.map(p=><label className="cal-create-person" key={p.id}><input type="checkbox" checked={ids.includes(p.id)} disabled={busy} onChange={()=>toggle(p.id)}/><span><strong>{p.name||p.code}{p.nickname?' ('+p.nickname+')':''}</strong><small>{p.code} · {p.workPattern==='field'?'ภาคสนาม':'สำนักงาน'}</small>{p.warnings.length>0&&<small className="cal-create-warning">{p.warnings.join(' · ')}{p.conflictDays>1?' ('+p.conflictDays+' วัน)':''}</small>}</span></label>):<p className="cal-create-hint">ไม่พบพนักงาน</p>}</div>:<p className="cal-create-hint" role="status">{roster?.key===key&&roster.error?roster.error:dates.length?'กำลังโหลดรายชื่อ...':'เลือกช่วงวันเวลาก่อน'}</p>}
     {roster?.key===key&&roster.error&&<button type="button" disabled={busy} className="cal-create-secondary" onClick={()=>{setRetry(n=>n+1);setAck(false);}}>ลองโหลดใหม่</button>}
     {ids.length>0&&loaded&&selected.length!==ids.length&&<button type="button" disabled={busy} className="cal-create-secondary" onClick={()=>{setIds(selected.map(p=>p.id));setAck(false);}}>เอาบัญชีที่ไม่พร้อมรับงานออก</button>}
     {conflicts&&<label className="cal-create-ack"><input type="checkbox" checked={ack} disabled={busy} onChange={e=>setAck(e.target.checked)}/>ตรวจสอบงานอื่นและวันลาแล้ว ยืนยันมอบหมาย</label>}
     {tooMany&&<p className="cal-create-error" role="alert">เลือกได้ไม่เกิน 100 คน และรวมไม่เกิน 400 คน-วันต่อกำหนดการ</p>}
    </section>
    <p className="cal-create-hint"><CheckCircle2 size={16}/> เมื่อบันทึก ทุกคนจะเห็นกำหนดการในปฏิทิน ผู้รับผิดชอบจะเห็นงานของตนในงานวันนี้และได้รับแจ้งเตือนตามระบบเดิม</p>
    {error&&<div className="cal-create-error" role="alert">{error}<button type="button" className="cal-create-secondary" disabled={busy} onClick={()=>{setRetry(n=>n+1);setAck(false);}}>โหลดรายชื่อใหม่</button></div>}
   </div>
   <footer className="cal-create-footer"><button type="button" className="cal-create-secondary" disabled={busy} onClick={dismiss}>ยกเลิก</button><button type="submit" className="cal-create-primary" disabled={busy||closing||!loaded||tooMany||selected.length!==ids.length||(conflicts&&!ack)}>{busy?'กำลังบันทึก...':'บันทึกกำหนดการ'}</button></footer>
  </form>
 </dialog>,document.body);
}
