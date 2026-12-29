import {useRef,useState,type FormEvent} from 'react';
import {getAuth} from 'firebase/auth';
import {ClipboardList,Plus,Pencil,Trash2} from 'lucide-react';
import {AttendanceDate,AttendanceSelect} from './AttendanceControls';
import {toThaiDate} from './domain/attendanceRules';
import {useAssignments,saveAssignment,cancelAssignment,type Assignment} from './liveAssignments';
import type {DemoEmployee} from './HRPreview';

export default function LiveWorkPanel({employees}:{employees:DemoEmployee[]}){
  const [date,setDate]=useState(()=>toThaiDate(new Date()));
  const [person,setPerson]=useState('');
  const data=useAssignments(true,undefined,date);
  const [form,setForm]=useState<'new'|Assignment|null>(null);
  const [cancelId,setCancelId]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const lock=useRef(false);
  const active=employees.filter(e=>e.active);
  const name=(uid:string)=>{const e=employees.find(x=>x.id===uid);return e?e.firstName+' '+e.lastName:'ไม่พบข้อมูลพนักงาน';};
  const rows=data.rows.filter(r=>!person||r.employeeId===person);
  const execute=async(action:(uid:string)=>Promise<void>)=>{
    const uid=getAuth().currentUser?.uid;
    if(lock.current||!uid)return;
    lock.current=true;setBusy(true);setNotice('');
    try{await action(uid);}catch(e){setNotice(e instanceof Error?e.message:'บันทึกไม่สำเร็จ');}
    finally{lock.current=false;setBusy(false);}
  };
  const submit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();if(!form)return;
    const fd=new FormData(event.currentTarget);
    const employeeId=form==='new'?String(fd.get('employeeId')??''):form.employeeId;
    const day=String(fd.get('date')??'');
    const title=String(fd.get('title')??'');
    const details=String(fd.get('details')??'');
    void execute(async uid=>{
      await saveAssignment(uid,employeeId,day,title,details,form==='new'?undefined:form.id);
      setDate(day);setForm(null);setPerson('');setNotice('บันทึกงานแล้ว');
    });
  };
  return <section className="hr-card hr-list-card">
    <div className="hr-card-heading hr-card-heading--actions"><div><h3>มอบหมายงาน</h3><p>งานที่กำหนดจะแสดงบนหน้าหลักของพนักงานตามวันที่เลือก</p></div>{!form&&<button className="hr-primary" type="button" disabled={!active.length||busy} onClick={()=>{setForm('new');setCancelId('');setNotice('');}}><Plus size={18}/> เพิ่มงาน</button>}</div>
    {form?<form className="hr-form" key={form==='new'?'new':form.id} onSubmit={submit}>
      <div className="hr-form-grid">
      {form==='new'?<label>พนักงาน<AttendanceSelect name="employeeId" defaultValue={person} required aria-label="เลือกพนักงาน"><option value="">เลือกพนักงาน</option>{active.map(e=><option key={e.id} value={e.id}>{e.code} — {e.firstName} {e.lastName}</option>)}</AttendanceSelect></label>:<label>พนักงาน<input value={name(form.employeeId)} readOnly/></label>}
      <label>วันที่ปฏิบัติงาน<AttendanceDate calendar name="date" defaultValue={form==='new'?date:form.date} required/></label>
      <label>ชื่องาน<input name="title" maxLength={150} required defaultValue={form==='new'?'':form.title}/></label>
      <label>รายละเอียด<textarea name="details" maxLength={2000} rows={4} defaultValue={form==='new'?'':form.details}/></label>
      </div><div className="hr-inline-actions"><button className="hr-secondary" type="button" disabled={busy} onClick={()=>setForm(null)}>ยกเลิก</button><button className="hr-primary" type="submit" disabled={busy}>{busy?'กำลังบันทึก...':'บันทึกงาน'}</button></div>
    </form>:<>
      <div className="hr-form-grid"><label>วันที่<AttendanceDate calendar value={date} onChange={e=>{setDate(e.target.value);setCancelId('');}}/></label><label>พนักงาน<AttendanceSelect value={person} onChange={e=>{setPerson(e.target.value);setCancelId('');}}><option value="">ทุกคน</option>{employees.map(e=><option key={e.id} value={e.id}>{e.firstName} {e.lastName}</option>)}</AttendanceSelect></label></div>
      {data.error?<p role="alert">{data.error}</p>:!data.ready?<p>กำลังโหลดงาน...</p>:!rows.length?<div className="hr-empty-state"><ClipboardList size={28}/><strong>ยังไม่มีงานในวันที่เลือก</strong></div>:<div className="hr-table-wrap hr-assignment-table" role="region" aria-label="รายการมอบหมายงาน"><table><thead><tr><th>พนักงาน</th><th>งาน</th><th>สถานะ</th><th>จัดการ</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{name(r.employeeId)}</td><td><strong>{r.title}</strong>{r.details&&<small style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{r.details}</small>}</td><td>{r.status==='assigned'?'มอบหมายแล้ว':'ยกเลิกแล้ว'}</td><td className="hr-table-actions">{r.jobId?<small>จัดการจาก Engineer</small>:r.status==='assigned'&&(cancelId===r.id?<><span>ยืนยันยกเลิกงาน?</span><button type="button" className="hr-text-button" disabled={busy} onClick={()=>void execute(async uid=>{await cancelAssignment(uid,r.id);setCancelId('');setNotice('ยกเลิกงานแล้ว');})}>ยืนยัน</button><button type="button" className="hr-text-button" disabled={busy} onClick={()=>setCancelId('')}>กลับ</button></>:<><button type="button" className="hr-text-button" disabled={busy} onClick={()=>{setForm(r);setNotice('');}}><Pencil size={15}/> แก้ไข</button><button type="button" className="hr-text-button" disabled={busy} onClick={()=>setCancelId(r.id)}><Trash2 size={15}/> ยกเลิกงาน</button></>)}</td></tr>)}</tbody></table></div>}
    </>}
    {notice&&<p className="hr-message" role="status">{notice}</p>}
  </section>;
}
