import {useState,useRef} from 'react';
import {ShieldCheck} from 'lucide-react';
import {effectiveRoles,employeeRoleSelection,ROLE_LABEL,type EmployeeRole} from './domain/adminAccess';
type Props={account:{role:string;roles?:EmployeeRole[]};allowAdmin:boolean;disabled:boolean;preview:boolean;onSave:(roles:EmployeeRole[],expected:string[])=>Promise<void>};
export default function EmployeeRoleEditor({account,allowAdmin,disabled,preview,onSave}:Props){
 const current=effectiveRoles(account).filter((r):r is EmployeeRole=>r!=='dev');
 const [draft,setDraft]=useState<EmployeeRole[]>(current),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 const changed=JSON.stringify(employeeRoleSelection(draft))!==JSON.stringify(current);
 const toggle=(role:EmployeeRole,checked:boolean)=>{setDraft(old=>employeeRoleSelection(checked?[...old,role]:old.filter(r=>r!==role)));setError('');};
 const save=async()=>{if(lock.current||disabled||!changed)return;lock.current=true;setBusy(true);setError('');try{await onSave(employeeRoleSelection(draft),current);}catch(e){setError(e instanceof Error?e.message:'บันทึกสิทธิ์ไม่สำเร็จ');}finally{lock.current=false;setBusy(false);}};
 return <section className="hr-role-editor" aria-label="จัดการสิทธิ์">
  <div className="hr-role-editor__heading"><ShieldCheck size={19}/><div><h4>จัดการสิทธิ์</h4><small>เลือกได้หลายสิทธิ์ในบัญชีเดียว{preview?' · ทดลองเท่านั้น':''}</small></div></div>
  <div className="hr-role-options">{(['employee','engineer','admin'] as const).map(role=><label key={role} className="hr-role-option"><input type="checkbox" checked={draft.includes(role)} disabled={disabled||busy||role==='employee'||(role==='admin'&&!allowAdmin)} onChange={e=>toggle(role,e.target.checked)}/><span><strong>{ROLE_LABEL[role]}</strong><small>{role==='employee'?'ตอกบัตรและยื่นลา · สิทธิ์พื้นฐาน':role==='engineer'?'ปฏิทินและจัดทีมช่าง':allowAdmin?'จัดการพนักงาน ใบลา วันหยุด และรายงาน':'เฉพาะ Dev กำหนดได้'}</small></span></label>)}</div>
  {changed&&<div className="hr-role-actions"><button type="button" className="hr-secondary" disabled={busy||disabled} onClick={()=>{setDraft(current);setError('');}}>ยกเลิก</button><button type="button" className="hr-primary" disabled={busy||disabled} onClick={()=>void save()}>{busy?'กำลังบันทึก...':'บันทึกสิทธิ์'}</button></div>}
  {error&&<p className="hr-employee-error" role="alert">{error}</p>}
 </section>;
}
