import {useRef,useState,type FormEvent} from 'react';
import {AttendanceDate, AttendanceTime} from './AttendanceControls';
import {correctionClock,prepareAttendanceCorrection,prepareAttendanceAddition,prepareAttendanceRemoval,toThaiDate,suggestCheckoutDate,type AttendanceRecord,type BackfillField} from './domain/attendanceRules';
import {reportDate,reportTime} from './liveReports';
import {saveAttendanceCorrection,useCorrectionHistory,type CorrectionEntry} from './liveAttendanceCorrection';
import './hr-correction.css';

type Props={uid:string;date:string;record:AttendanceRecord|null;allowed:boolean;preview:boolean;busy:boolean;onSaved:(record:AttendanceRecord|null,entry?:CorrectionEntry)=>void;previewHistory?:CorrectionEntry[]};
const stamp=(iso:string|null)=>iso?reportDate(toThaiDate(iso))+' '+reportTime(iso):'—';
export default function AttendanceCorrection({uid,date,record,allowed,preview,busy,onSaved,previewHistory=[]}:Props){
  const [editing,setEditing]=useState<'add'|'edit'|'remove'|null>(null);
  const [base,setBase]=useState<AttendanceRecord|null>(null);
  const [inClock,setInClock]=useState('');
  const [outClock,setOutClock]=useState('');
  const [outDate,setOutDate]=useState(date);
  const [outDateChosen,setOutDateChosen]=useState(false);
  const [reason,setReason]=useState('');
  const [removeFields,setRemoveFields]=useState<BackfillField[]>([]);
  const [saving,setSaving]=useState(false);
  const [notice,setNotice]=useState('');
  const lock=useRef(false);
  // The last removal may clear both time fields. History must still be visible.
  const history=useCorrectionHistory(uid,date,!preview&&allowed);
  const rows=preview?previewHistory:history.rows;
  const start=(mode:'add'|'edit'|'remove')=>{setBase(record);setInClock(correctionClock(record?.checkIn));setOutClock(correctionClock(record?.checkOut));setOutDate(record?.checkOut?toThaiDate(record.checkOut):date);setOutDateChosen(!!record?.checkOut&&toThaiDate(record.checkOut)!==date);setRemoveFields(record?.checkIn&&!record.checkOut?['checkIn']:record?.checkOut&&!record.checkIn?['checkOut']:[]);setReason('');setNotice('');setEditing(mode);};
  const submit=async(e:FormEvent)=>{
    e.preventDefault();if(!allowed||busy||lock.current||!editing)return;
    lock.current=true;setSaving(true);setNotice('');
    try{
      if((base?.checkIn??null)!==(record?.checkIn??null)||(base?.checkOut??null)!==(record?.checkOut??null))throw new Error('เวลาเปลี่ยนแปลงแล้ว กรุณาปิดและเปิดรายการใหม่');
      const c=editing==='remove'?prepareAttendanceRemoval(date,base,removeFields,reason):(editing==='add'?prepareAttendanceAddition:prepareAttendanceCorrection)(date,base,inClock,outDate,outClock,reason);
      const updated:AttendanceRecord|null=c.checkIn||c.checkOut?{...base,id:date,employeeId:uid,date,checkIn:c.checkIn,checkOut:c.checkOut,hrReviewed:!!c.checkIn&&!!c.checkOut,hrCorrectedIn:!!base?.hrCorrectedIn||c.changedIn,hrCorrectedOut:!!base?.hrCorrectedOut||c.changedOut,
        ...(!c.checkIn?{manualIn:false,checkInSiteId:undefined,lateExemptionReason:undefined}:{}),...(!c.checkOut?{manualOut:false,checkOutSiteId:undefined}:{})}:null;
      if(preview){
        onSaved(updated,{id:'sample-'+Date.now(),beforeIn:base?.checkIn??null,beforeOut:base?.checkOut??null,afterIn:c.checkIn,afterOut:c.checkOut,actorEmail:'Dev (ตัวอย่าง)',actorUid:'sample',changedAt:new Date().toISOString(),reason:c.reason});
      }else{
        await saveAttendanceCorrection(uid,date,base,inClock,outDate,outClock,reason,editing,removeFields);
        onSaved(updated);
      }
      setEditing(null);setNotice(preview?'บันทึกตัวอย่างแล้ว · ไม่ได้เขียนข้อมูลจริง':editing==='remove'?'ลบเวลาที่เลือกแล้ว · เก็บประวัติไว้':c.checkIn&&c.checkOut?'บันทึกและยืนยันเวลาแล้ว':'เพิ่มเวลาแล้ว · ยังมีช่องเวลาที่ว่าง');
    }catch(e){
      const error=e as {code?:string;message?:string};
      setNotice(error.code==='permission-denied'?'ยังไม่มีสิทธิ์แก้ไขเวลา กรุณาตรวจสอบ Firestore Rules':error.message||'บันทึกไม่สำเร็จ');
    }finally{lock.current=false;setSaving(false);}
  };
  return <div className="hr-correction">
    {!editing&&<div className="hr-inline-actions">
      {(!record?.checkIn||!record?.checkOut)&&<button type="button" className="hr-primary" disabled={!allowed||busy||saving} onClick={()=>start('add')}>เพิ่มเวลาทำงาน</button>}
      {(record?.checkIn||record?.checkOut)&&<button type="button" className="hr-secondary" disabled={!allowed||busy||saving} onClick={()=>start('edit')}>แก้ไขเวลาเข้า–ออก</button>}
      {(record?.checkIn||record?.checkOut)&&<button type="button" className="hr-secondary hr-remove-time" disabled={!allowed||busy||saving} onClick={()=>start('remove')}>ลบเวลาเข้า–ออก</button>}
    </div>}
    {editing==='remove'&&<form className="hr-correction-form hr-form hr-time-removal" onSubmit={submit}>
      <h4>ยืนยันลบเวลาเข้า–ออก</h4>
      <p>วันที่ {reportDate(date)} · เลือกเฉพาะเวลาที่ต้องการลบ</p>
      <div className="hr-remove-options">
        {(['checkIn','checkOut'] as const).map(field=><label key={field}>
          <input type="checkbox" checked={removeFields.includes(field)} disabled={saving||!base?.[field]} onChange={e=>setRemoveFields(old=>e.target.checked?[...old,field]:old.filter(f=>f!==field))}/>
          <span>{field==='checkIn'?'ลบเวลาเข้า':'ลบเวลาออก'}<strong>{stamp(base?.[field]??null)}</strong></span>
        </label>)}
      </div>
      <label>เหตุผลการลบ<textarea required maxLength={500} rows={2} value={reason} disabled={saving} onChange={e=>setReason(e.target.value)} placeholder="เช่น ตอกบัตรผิด"/></label>
      <p>เวลาที่เลือกจะกลายเป็นช่องว่าง รายงานและ OT จะคำนวณใหม่ตามข้อมูลที่เหลือ ประวัติเวลาเดิมจะยังอยู่</p>
      <div className="hr-inline-actions"><button type="button" className="hr-secondary" disabled={saving} onClick={()=>{setEditing(null);setNotice('');}}>ยกเลิก</button><button type="submit" className="hr-primary hr-confirm-remove-time" disabled={saving||busy||!allowed||!reason.trim()||!removeFields.length}>{saving?'กำลังลบ…':'ยืนยันลบเวลา'}</button></div>
    </form>}
    {(editing==='add'||editing==='edit')&&<form className="hr-correction-form hr-form" onSubmit={submit}>
      <h4>{editing==='add'?'เพิ่มเวลาทำงาน':'แก้ไขเวลาเข้า–ออก'}</h4>
      {editing==='add'&&<p>กรอกเฉพาะเวลาที่ขาด ช่องที่ยังไม่ทราบปล่อยว่างได้</p>}
      <p>เวลาเดิม: {stamp(base?.checkIn??null)} → {stamp(base?.checkOut??null)}</p>
      <div className="hr-correction-fields">
        <label>เวลาเข้า ({reportDate(date)})<AttendanceTime aria-label="เวลาเข้าใหม่" required={editing==='edit'} value={inClock} disabled={saving||editing==='add'&&!!base?.checkIn} onChange={e=>{setInClock(e.target.value);if(!outDateChosen&&outClock&&!(editing==='add'&&base?.checkOut))setOutDate(suggestCheckoutDate(date,e.target.value,outClock));}}/></label>
        <label>วันที่ออก<AttendanceDate aria-label="วันที่ออกใหม่" value={outDate} disabled={saving||editing==='add'&&(!!base?.checkOut||!outClock)} onChange={e=>{setOutDateChosen(true);setOutDate(e.target.value);}}/></label>
        <label>เวลาออก<AttendanceTime aria-label="เวลาออกใหม่" required={editing==='edit'} value={outClock} disabled={saving||editing==='add'&&!!base?.checkOut} onChange={e=>{setOutClock(e.target.value);if(!outDateChosen)setOutDate(suggestCheckoutDate(date,inClock,e.target.value));}}/></label>
      </div>
      <label>เหตุผลการแก้ไข<textarea required maxLength={500} rows={2} value={reason} disabled={saving} onChange={e=>setReason(e.target.value)} placeholder={editing==='add'?'เช่น พนักงานลืมตอกบัตร':'เช่น พนักงานกรอกเวลาผิด'}/></label>
      <p>{editing==='add'?'เมื่อเวลาเข้า–ออกครบจะถือว่ายืนยันแล้ว · หากเพิ่มเฉพาะเวลาเข้าของวันนี้ พนักงานตอกออกเองได้':'บันทึกแล้วถือว่ายืนยันเวลานี้ · หากเป็นกะที่เปิดอยู่ ระบบจะปิดกะด้วย'} · พิกัดเดิมจะไม่ถูกแก้ไข</p>
      <div className="hr-inline-actions"><button type="button" className="hr-secondary" disabled={saving} onClick={()=>{setEditing(null);setNotice('');}}>ยกเลิก</button><button type="submit" className="hr-primary" disabled={saving||!allowed||!reason.trim()||editing==='add'&&(!inClock||!!base?.checkIn)&&(!outClock||!!base?.checkOut)}>{saving?'กำลังบันทึก…':editing==='add'?'บันทึกเวลา':'บันทึกและยืนยันเวลา'}</button></div>
    </form>}
    {notice&&<p role="status">{notice}</p>}
    {(record?.hrCorrectedIn||record?.hrCorrectedOut||rows.length>0)&&<details className="hr-correction-history"><summary>ประวัติการแก้ไขเวลา {rows.length?('('+rows.length+')'):''}</summary>
      {!preview&&history.error?<p role="alert">{history.error}</p>:!preview&&!history.ready?<p>กำลังโหลดประวัติ…</p>:rows.length?rows.map(a=><div className="hr-correction-entry" key={a.id}><strong>{stamp(a.changedAt)} · {a.actorEmail||a.actorUid}</strong><span>เดิม: {stamp(a.beforeIn)} → {stamp(a.beforeOut)}</span><span>ใหม่: {stamp(a.afterIn)} → {stamp(a.afterOut)}</span><span>เหตุผล: {a.reason}</span></div>):<p>ยังไม่มีประวัติ</p>}
    </details>}
  </div>;
}
