import {useRef,useState,type FormEvent} from 'react';
import {AttendanceDate} from './AttendanceControls';
import {correctionClock,prepareAttendanceCorrection,toThaiDate,suggestCheckoutDate,type AttendanceRecord} from './domain/attendanceRules';
import {reportDate,reportTime} from './liveReports';
import {saveAttendanceCorrection,useCorrectionHistory,type CorrectionEntry} from './liveAttendanceCorrection';
import './hr-correction.css';

type Props={uid:string;date:string;record:AttendanceRecord|null;allowed:boolean;preview:boolean;busy:boolean;onSaved:(record:AttendanceRecord,entry?:CorrectionEntry)=>void;previewHistory?:CorrectionEntry[]};
const stamp=(iso:string|null)=>iso?reportDate(toThaiDate(iso))+' '+reportTime(iso):'—';
export default function AttendanceCorrection({uid,date,record,allowed,preview,busy,onSaved,previewHistory=[]}:Props){
  const [editing,setEditing]=useState(false);
  const [base,setBase]=useState<AttendanceRecord|null>(null);
  const [inClock,setInClock]=useState('');
  const [outClock,setOutClock]=useState('');
  const [outDate,setOutDate]=useState(date);
  const [outDateChosen,setOutDateChosen]=useState(false);
  const [reason,setReason]=useState('');
  const [saving,setSaving]=useState(false);
  const [notice,setNotice]=useState('');
  const lock=useRef(false);
  const history=useCorrectionHistory(uid,date,!preview&&!!(record?.hrCorrectedIn||record?.hrCorrectedOut));
  const rows=preview?previewHistory:history.rows;
  const start=()=>{setBase(record);setInClock(correctionClock(record?.checkIn));setOutClock(correctionClock(record?.checkOut));setOutDate(record?.checkOut?toThaiDate(record.checkOut):date);setOutDateChosen(!!record?.checkOut&&toThaiDate(record.checkOut)!==date);setReason('');setNotice('');setEditing(true);};
  const submit=async(e:FormEvent)=>{
    e.preventDefault();if(!allowed||busy||lock.current)return;
    lock.current=true;setSaving(true);setNotice('');
    try{
      const c=prepareAttendanceCorrection(date,base,inClock,outDate,outClock,reason);
      const updated:AttendanceRecord={...base,id:date,employeeId:uid,date,checkIn:c.checkIn,checkOut:c.checkOut,hrReviewed:true,hrCorrectedIn:!!base?.hrCorrectedIn||c.changedIn,hrCorrectedOut:!!base?.hrCorrectedOut||c.changedOut};
      if(preview){
        onSaved(updated,{id:'sample-'+Date.now(),beforeIn:base?.checkIn??null,beforeOut:base?.checkOut??null,afterIn:c.checkIn,afterOut:c.checkOut,actorEmail:'Dev (ตัวอย่าง)',actorUid:'sample',changedAt:new Date().toISOString(),reason:c.reason});
      }else{
        await saveAttendanceCorrection(uid,date,base,inClock,outDate,outClock,reason);
        onSaved(updated);
      }
      setEditing(false);setNotice(preview?'บันทึกตัวอย่างแล้ว · ไม่ได้เขียนข้อมูลจริง':'บันทึกและยืนยันเวลาแล้ว');
    }catch(e){
      const error=e as {code?:string;message?:string};
      setNotice(error.code==='permission-denied'?'ยังไม่มีสิทธิ์แก้ไขเวลา กรุณาตรวจสอบ Firestore Rules':error.message||'บันทึกไม่สำเร็จ');
    }finally{lock.current=false;setSaving(false);}
  };
  return <div className="hr-correction">
    {!editing&&<button type="button" className="hr-secondary" disabled={!allowed||busy||saving} onClick={start}>แก้ไขเวลาเข้า–ออก</button>}
    {editing&&<form className="hr-correction-form hr-form" onSubmit={submit}>
      <h4>แก้ไขเวลาเข้า–ออก</h4>
      <p>เวลาเดิม: {stamp(base?.checkIn??null)} → {stamp(base?.checkOut??null)}</p>
      <div className="hr-correction-fields">
        <label>เวลาเข้า ({reportDate(date)})<input type="time" aria-label="เวลาเข้าใหม่" required value={inClock} disabled={saving} onChange={e=>{setInClock(e.target.value);if(!outDateChosen&&outClock)setOutDate(suggestCheckoutDate(date,e.target.value,outClock));}}/></label>
        <label>วันที่ออก<AttendanceDate aria-label="วันที่ออกใหม่" value={outDate} disabled={saving} onChange={e=>{setOutDateChosen(true);setOutDate(e.target.value);}}/></label>
        <label>เวลาออก<input type="time" aria-label="เวลาออกใหม่" required value={outClock} disabled={saving} onChange={e=>{setOutClock(e.target.value);if(!outDateChosen)setOutDate(suggestCheckoutDate(date,inClock,e.target.value));}}/></label>
      </div>
      <label>เหตุผลการแก้ไข<textarea required maxLength={500} rows={2} value={reason} disabled={saving} onChange={e=>setReason(e.target.value)} placeholder="เช่น พนักงานกรอกเวลาผิด"/></label>
      <p>บันทึกแล้วถือว่ายืนยันเวลานี้ · หากเป็นกะที่เปิดอยู่ ระบบจะปิดกะด้วย · พิกัดเดิมจะไม่ถูกแก้ไข</p>
      <div className="hr-inline-actions"><button type="button" className="hr-secondary" disabled={saving} onClick={()=>{setEditing(false);setNotice('');}}>ยกเลิก</button><button type="submit" className="hr-primary" disabled={saving||!allowed||!reason.trim()}>{saving?'กำลังบันทึก…':'บันทึกและยืนยันเวลา'}</button></div>
    </form>}
    {notice&&<p role="status">{notice}</p>}
    {(record?.hrCorrectedIn||record?.hrCorrectedOut||rows.length>0)&&<details className="hr-correction-history"><summary>ประวัติการแก้ไขเวลา {rows.length?('('+rows.length+')'):''}</summary>
      {!preview&&history.error?<p role="alert">{history.error}</p>:!preview&&!history.ready?<p>กำลังโหลดประวัติ…</p>:rows.length?rows.map(a=><div className="hr-correction-entry" key={a.id}><strong>{stamp(a.changedAt)} · {a.actorEmail||a.actorUid}</strong><span>เดิม: {stamp(a.beforeIn)} → {stamp(a.beforeOut)}</span><span>ใหม่: {stamp(a.afterIn)} → {stamp(a.afterOut)}</span><span>เหตุผล: {a.reason}</span></div>):<p>ยังไม่มีประวัติ</p>}
    </details>}
  </div>;
}
