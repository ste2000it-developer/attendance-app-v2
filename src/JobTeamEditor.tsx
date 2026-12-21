import SelectAllAssignees from './SelectAllAssignees';
import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Users,ChevronDown,Copy,Search} from 'lucide-react';
import {jobAction} from './liveJobCalendar';
import type {CalendarJob} from './domain/jobCalendar';
import {useSheetSwipe} from './useSheetSwipe';
export type TeamPerson={id:string;code:string;name:string;nickname:string;warnings:string[];unavailable?:boolean};
export type TeamData={revision:string;selected:string[];previous:string[];people:TeamPerson[]};
export type TeamSource={load:(job:CalendarJob,date:string)=>Promise<TeamData>;save:(job:CalendarJob,date:string,revision:string,ids:string[],acknowledge:boolean)=>Promise<void>};
const source:TeamSource={
 load:async(job,date)=>(await jobAction({op:'team',jobId:job.id,date})).data as TeamData,
 save:async(job,date,revision,ids,acknowledge)=>{await jobAction({op:'saveTeam',jobId:job.id,date,revision,employeeIds:ids,acknowledge});}
};
const message=(e:unknown)=>e instanceof Error?e.message:'ดำเนินการไม่สำเร็จ';
export default function JobTeamEditor({job,date,onClose,onSaved,provider=source}:{job:CalendarJob;date:string;onClose:()=>void;onSaved:()=>void;provider?:TeamSource}){
 const ref=useRef<HTMLDialogElement>(null),lock=useRef(false),heading=useId();
 const [data,setData]=useState<TeamData|null>(null),[ids,setIds]=useState<string[]>([]),[search,setSearch]=useState(''),[ack,setAck]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0),[closing,setClosing]=useState(false);
 const dismiss=()=>{if(!lock.current)setClosing(true);};
 const swipe=useSheetSwipe(dismiss,busy||closing);
 useEffect(()=>{ref.current?.showModal();const el=ref.current;return()=>{if(el?.open)el.close();};},[]);
 useEffect(()=>{if(!closing)return;const t=window.setTimeout(onClose,window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:200);return()=>window.clearTimeout(t);},[closing,onClose]);
 useEffect(()=>{let stop=false;setData(null);setAck(false);setError('');void provider.load(job,date).then(v=>{if(!stop){setData(v);setIds(v.selected);}},e=>{if(!stop)setError(message(e));});return()=>{stop=true};},[job,date,retry,provider]);
 const selected=data?.people.filter(p=>ids.includes(p.id))??[];
 const conflict=selected.some(p=>p.warnings.length>0);
 const invalid=selected.some(p=>p.unavailable)||ids.length>100;
 const dirty=!!data&&(ids.length!==data.selected.length||ids.some(id=>!data.selected.includes(id)));
 const filtered=data?.people.filter(p=>[p.name,p.code,p.nickname].join(' ').toLowerCase().includes(search.trim().toLowerCase()))??[];
 const change=(next:string[])=>{setIds(next);setAck(false);setError('');};
 const save=async()=>{if(!data||lock.current||!dirty||invalid||(conflict&&!ack))return;lock.current=true;setBusy(true);setError('');try{await provider.save(job,date,data.revision,ids,ack);onSaved();}catch(e){setError(message(e));}finally{lock.current=false;setBusy(false);}};
 return createPortal(<dialog ref={ref} className={'eng-dialog eng-team-dialog'+(closing?' eng-closing':'')} aria-labelledby={heading} onCancel={e=>{e.preventDefault();dismiss();}} onPointerDown={e=>{e.stopPropagation();swipe.onPointerDown(e);}} onPointerMove={e=>{e.stopPropagation();swipe.onPointerMove(e);}} onPointerUp={e=>{e.stopPropagation();swipe.onPointerUp(e);}} onPointerCancel={e=>{e.stopPropagation();swipe.onPointerCancel(e);}}>
  <div className="eng-form"><div className="eng-dialog-header" data-sheet-drag><div className="eng-handle"/><div><h2 id={heading}>แก้ไขผู้รับผิดชอบ</h2><button className="eng-icon" aria-label="ปิดจัดทีม" disabled={busy} onClick={dismiss}><ChevronDown size={23}/></button></div></div>
  <div className="eng-form-scroll"><div className="eng-team-summary"><Users size={21}/><div><strong>{job.title}</strong><small>{date.split('-').reverse().join('/')} · เลือก {ids.length} คน</small></div></div>
  {data?<><div className="eng-team-search"><Search size={18}/><input aria-label="ค้นหาผู้รับผิดชอบ" placeholder="ชื่อ ชื่อเล่น หรือรหัส" value={search} onChange={e=>setSearch(e.target.value)}/></div>
   <button type="button" disabled={busy||!data.previous.length} onClick={()=>change([...data.previous])}><Copy size={16}/> ใช้ทีมจากวันก่อนหน้า ({data.previous.length} คน)</button>
   <SelectAllAssignees people={filtered} ids={ids} disabled={busy} searching={!!search.trim()} onChange={change}/>
   <div className="eng-team-list">{filtered.length?filtered.map(p=><label key={p.id} className="eng-team-person"><input type="checkbox" disabled={busy||(!!p.unavailable&&!ids.includes(p.id))} checked={ids.includes(p.id)} onChange={e=>change(e.target.checked?[...ids,p.id]:ids.filter(id=>id!==p.id))}/><span><strong>{p.name}{p.nickname?' ('+p.nickname+')':''}</strong><small>{p.code}</small>{p.warnings.length>0?<small className="eng-team-warning">{p.warnings.join(' · ')}</small>:<small className="eng-team-free">ไม่มีงานอื่นหรือวันลาที่พบ</small>}</span></label>):<p>ไม่พบพนักงาน</p>}</div>
   {invalid&&<p className="eng-error">กรุณาเอาบัญชีที่ไม่พร้อมออก และเลือกไม่เกิน 100 คนต่อวัน</p>}
   {conflict&&<label className="eng-team-ack"><input type="checkbox" checked={ack} disabled={busy} onChange={e=>setAck(e.target.checked)}/> ตรวจสอบงานซ้อนและวันลาแล้ว ยืนยันมอบหมาย</label>}
  </>:!error?<p role="status">กำลังโหลดรายชื่อผู้รับผิดชอบ...</p>:null}
  {error&&<div className="eng-error" role="alert">{error}<button disabled={busy} onClick={()=>setRetry(n=>n+1)}>โหลดใหม่</button></div>}
  </div><footer className="eng-form-footer"><button disabled={busy} onClick={dismiss}>ปิดหน้าต่าง</button><button className="eng-primary" disabled={busy||closing||!dirty||invalid||(conflict&&!ack)} onClick={()=>void save()}>{busy?'กำลังบันทึก...':'บันทึกผู้รับผิดชอบ'}</button></footer></div>
 </dialog>,document.body);
}
