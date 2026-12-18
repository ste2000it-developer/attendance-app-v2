import {useState,useRef} from 'react';
import {ShieldCheck,LockKeyhole} from 'lucide-react';
import {effectiveRoles,employeeRoleSelection,ROLE_LABEL,roleEditBlockReason,type EmployeeRole,type Role} from './domain/adminAccess';
type Props={account:{role:string;roles?:EmployeeRole[];code?:string};allowAdmin:boolean;disabled:boolean;preview:boolean;onSave:(roles:EmployeeRole[],expected:string[])=>Promise<void>};
const descriptions:Record<Role,string>={employee:'ตอกบัตรและยื่นลา',engineer:'ปฏิทินและจัดทีมช่าง',admin:'จัดการพนักงาน ใบลา วันหยุด และรายงาน',dev:'เครื่องมือ Dev และสิทธิ์ทุกระบบ'};
export default function EmployeeRoleEditor({account,allowAdmin,disabled,preview,onSave}:Props){
 const all=effectiveRoles(account);
 const current=all.filter((r):r is EmployeeRole=>r!=='dev');
 const blocked=roleEditBlockReason(account,allowAdmin);
 const [draft,setDraft]=useState<EmployeeRole[]>(current),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 const changed=!blocked&&JSON.stringify(employeeRoleSelection(draft))!==JSON.stringify(current);
 const toggle=(role:EmployeeRole,checked:boolean)=>{if(blocked||disabled||busy||role==='employee'||(role==='admin'&&!allowAdmin))return;setDraft(old=>employeeRoleSelection(checked?[...old,role]:old.filter(r=>r!==role)));setError('');};
 const save=async()=>{if(lock.current||blocked||disabled||!changed)return;lock.current=true;setBusy(true);setError('');try{await onSave(employeeRoleSelection(draft),current);}catch(e){setError(e instanceof Error?e.message:'บันทึกสิทธิ์ไม่สำเร็จ');}finally{lock.current=false;setBusy(false);}};
 const visible:Role[]=account.role==='dev'?['employee','engineer','admin','dev']:['employee','engineer','admin'];
 return <section className="hr-role-editor" aria-label="จัดการสิทธิ์">
  <div className="hr-role-editor__heading"><ShieldCheck size={20}/><div><h4>จัดการสิทธิ์</h4><small>{blocked?'ดูสิทธิ์ของบัญชีนี้':'เลือกได้หลายสิทธิ์ในบัญชีเดียว'}{preview?' · ทดลองเท่านั้น':''}</small></div></div>
  <div className="hr-role-options">{visible.map(role=>{
   const checked=blocked?all.includes(role):role!=='dev'&&draft.includes(role);
   const fixed=!!blocked||role==='employee'||role==='dev'||(role==='admin'&&!allowAdmin);
   return <label key={role} data-role={role} data-locked={fixed} className="hr-role-option">
    <input type="checkbox" aria-label={ROLE_LABEL[role]} checked={checked} disabled={disabled||busy||fixed} onChange={e=>{if(role!=='dev')toggle(role,e.target.checked);}}/>
    <span className="hr-role-option__text"><strong>{ROLE_LABEL[role]}</strong><small>{descriptions[role]}{role==='admin'&&!allowAdmin&&!blocked?' · เฉพาะ Dev กำหนดได้':''}</small></span>
    {role==='employee'&&checked?<span className="hr-role-tag">พื้นฐาน</span>:fixed?<LockKeyhole className="hr-role-lock" size={15} aria-hidden="true"/>:null}
   </label>;
  })}</div>
  {blocked&&<div className="hr-role-reason" role="status"><LockKeyhole size={16}/><span>{blocked}</span></div>}
  {changed&&<div className="hr-role-actions"><button type="button" className="hr-secondary" disabled={busy||disabled} onClick={()=>{setDraft(current);setError('');}}>ยกเลิก</button><button type="button" className="hr-primary" disabled={busy||disabled} onClick={()=>void save()}>{busy?'กำลังบันทึก...':'บันทึกสิทธิ์'}</button></div>}
  {error&&<p className="hr-employee-error" role="alert">{error}</p>}
 </section>;
}
