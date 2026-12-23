import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,TriangleAlert} from 'lucide-react';
import {AttendanceDate, AttendanceTime} from './AttendanceControls';
import JobColorPicker from './JobColorPicker';
import {useSheetSwipe} from './useSheetSwipe';
import {JOB_STATUS,type CalendarJob,type JobDraft,type JobStatus} from './domain/jobCalendar';
import {cancelCompanyJob,saveCompanyJob} from './liveJobCalendar';
import './engineer-workspace.css';
import './calendar-delete-confirm.css';

function Status({status}:{status:JobStatus}){return <span className={'eng-status eng-'+status}>{JOB_STATUS[status]}</span>;}

export default function CalendarJobEditor({initial,existing,canWrite,onDismiss,onSaved,previewSave}:{initial:JobDraft;existing?:CalendarJob;canWrite:boolean;onDismiss:()=>void;onSaved:(message:string,date:string)=>void;previewSave?:(draft:JobDraft,existing:CalendarJob|undefined,cancel:boolean)=>void}){
 const [draft,setDraft]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState(''),[confirmCancel,setConfirmCancel]=useState(false),[closing,setClosing]=useState(false);
 const ref=useRef<HTMLDialogElement>(null),confirmRef=useRef<HTMLDialogElement>(null),lock=useRef(false),heading=useId(),confirmHeading=useId();
 const closed=existing?.status==='cancelled';
 const disabled=busy||closing||closed||!canWrite;
 const dismiss=()=>{if(!lock.current&&!confirmCancel)setClosing(true);};
 const swipe=useSheetSwipe(dismiss,busy||closing||confirmCancel);
 const closeConfirm=()=>{if(!lock.current){setConfirmCancel(false);setError('');}};
 useEffect(()=>{if(!confirmCancel)return;const el=confirmRef.current;el?.showModal();return()=>{if(el?.open)el.close();};},[confirmCancel]);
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
   }catch(e){setError(e instanceof Error?e.message:'บันทึกไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อและสิทธิ์แล้วลองใหม่');}
   finally{lock.current=false;setBusy(false);}
 };
 const submit=(e:FormEvent)=>{e.preventDefault();void run(false);};
 return <>{createPortal(<dialog className={'eng-dialog'+(closing?' eng-closing':'')} ref={ref} aria-labelledby={heading} onCancel={e=>{e.preventDefault();dismiss();}} onClick={e=>{if(e.target===e.currentTarget)dismiss();}} onPointerDown={e=>{e.stopPropagation();swipe.onPointerDown(e);}} onPointerMove={e=>{e.stopPropagation();swipe.onPointerMove(e);}} onPointerUp={e=>{e.stopPropagation();swipe.onPointerUp(e);}} onPointerCancel={e=>{e.stopPropagation();swipe.onPointerCancel(e);}}>
   <form onSubmit={submit} className="eng-form">
    <div className="eng-dialog-header" data-sheet-drag><div className="eng-handle"/><div><h2 id={heading}>{closed?'กำหนดการที่ยกเลิก':existing?'แก้ไขกำหนดการ':'สร้างกำหนดการ'}</h2><button className="eng-icon" type="button" disabled={busy||closing} onClick={dismiss} aria-label="ปิด"><ChevronDown size={23}/></button></div></div>
    <div className="eng-form-scroll">
     <label>ชื่องาน <span className="eng-required">*</span><input required maxLength={150} value={draft.title} disabled={disabled} onChange={e=>field('title',e.target.value)} placeholder="เช่น ตรวจระบบปรับอากาศ"/></label>
     <label className="job-holiday-check">
       <input type="checkbox" checked={!!draft.holiday} disabled={disabled} onChange={e=>field('holiday',e.currentTarget.checked)}/>
       <span>วันหยุดบริษัท<small>ทุกคนหยุดเต็มวัน · วันหยุดชดเชยแยกตามประเภทพนักงาน</small></span>
     </label>
     {!draft.holiday&&<JobColorPicker value={draft.color} onChange={color=>field('color',color)} disabled={disabled}/> }
     <label>ลูกค้า / โครงการ<input maxLength={150} value={draft.project} disabled={disabled} onChange={e=>field('project',e.target.value)} placeholder="ชื่อบริษัทหรือโครงการ"/></label>
     <label>สถานที่<input maxLength={200} value={draft.location} disabled={disabled} onChange={e=>field('location',e.target.value)} placeholder="อาคารหรือไซต์งาน"/></label>
     <div className="eng-form-grid">
      <label>วันที่เริ่ม<AttendanceDate aria-label="วันที่เริ่ม" value={draft.startDate} disabled={disabled} onChange={e=>{const startDate=e.target.value;setDraft(old=>({...old,startDate,endDate:old.endDate<startDate?startDate:old.endDate}));setError('');setConfirmCancel(false);}}/></label>
      <label>เวลาเริ่ม<AttendanceTime aria-label="เวลาเริ่ม" required value={draft.startTime} disabled={disabled} onChange={e=>field('startTime',e.target.value)}/></label>
      <label>วันที่สิ้นสุด<AttendanceDate aria-label="วันที่สิ้นสุด" value={draft.endDate} disabled={disabled} onChange={e=>field('endDate',e.target.value)}/></label>
      <label>เวลาสิ้นสุด<AttendanceTime aria-label="เวลาสิ้นสุด" required value={draft.endTime} disabled={disabled} onChange={e=>field('endTime',e.target.value)}/></label>
     </div>
     {!draft.holiday&&draft.endDate>draft.startDate&&draft.startTime<draft.endTime&&<small className="eng-hint">เวลา {draft.startTime} – {draft.endTime} ของทุกวันในช่วงที่เลือก</small>}
     <small className="eng-hint">หากเลิกงานเที่ยงคืน ให้เลือกวันที่ถัดไปและเวลา 00:00</small>
     {existing&&(draft.startDate!==initial.startDate||draft.endDate!==initial.endDate)&&<small className="eng-hint">ถ้าจำนวนวันเท่าเดิม ทีมจะเลื่อนตามงาน หากเพิ่มหรือลดวัน ทีมของวันที่ตัดออกจะถูกยกเลิก และวันใหม่จะได้ทีมเดิมเฉพาะเมื่อทุกวันใช้ทีมเดียวกัน</small>}
     <label>รายละเอียด<textarea rows={3} maxLength={2000} value={draft.details} disabled={disabled} onChange={e=>field('details',e.target.value)} placeholder="รายละเอียดที่ทีมงานควรทราบ"/></label>
     {existing&&!closed&&<label>สถานะ<select value={draft.status} disabled={disabled} onChange={e=>field('status',e.target.value as JobStatus)}>{(['unassigned','assigned','in_progress','completed'] as const).filter(s=>s!=='assigned'||existing.status==='assigned').map(s=><option key={s} value={s}>{JOB_STATUS[s]}</option>)}</select></label>}
     {closed&&<Status status="cancelled"/>}
     {error&&!confirmCancel&&<p role="alert" className="eng-error">{error}</p>}
     {!canWrite&&!closed&&<p role="status" className="eng-error">ยังไม่ได้ยืนยันข้อมูลกับเซิร์ฟเวอร์ ไม่สามารถบันทึกได้ในขณะนี้</p>}

    </div>
    <footer className="eng-form-footer">{existing&&!closed&&!confirmCancel&&<button type="button" className="eng-cancel-action" disabled={disabled} onClick={()=>{setError('');setConfirmCancel(true);}}>ยกเลิกงาน</button>}<button type="button" disabled={busy||closing} onClick={dismiss}>{closed?'ปิด':'ปิดหน้าต่าง'}</button>{!closed&&!confirmCancel&&<button type="submit" className="eng-primary" disabled={disabled}>{busy?'กำลังบันทึก...':'บันทึกงาน'}</button>}</footer>
   </form>
 </dialog>,document.body)}
 {confirmCancel&&createPortal(<dialog ref={confirmRef} className="calendar-delete-confirm" aria-labelledby={confirmHeading} onCancel={e=>{e.preventDefault();closeConfirm();}} onClick={e=>{if(e.target===e.currentTarget)closeConfirm();}} onPointerDown={e=>e.stopPropagation()} onPointerMove={e=>e.stopPropagation()} onPointerUp={e=>e.stopPropagation()} onPointerCancel={e=>e.stopPropagation()}>
   <div className="calendar-delete-content"><div className="calendar-delete-icon"><TriangleAlert size={28}/></div>
    <h2 id={confirmHeading}>ยืนยันลบกำหนดการ?</h2>
    <p className="calendar-delete-title">{existing?.title}</p>
    <p>กำหนดการนี้จะหายจากปฏิทินและงานของผู้รับผิดชอบ โดยเก็บประวัติการยกเลิกไว้</p>
    {error&&<p role="alert" className="calendar-delete-error">{error}</p>}
    <div className="calendar-delete-actions"><button type="button" autoFocus disabled={busy} onClick={closeConfirm}>กลับไปแก้ไข</button><button type="button" className="calendar-delete-danger" disabled={disabled} onClick={()=>void run(true)}>{busy?'กำลังลบ...':'ยืนยันยกเลิกงาน'}</button></div>
   </div>
 </dialog>,document.body)}</>;
}

