import { lazy, Suspense, useLayoutEffect, useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { User } from 'firebase/auth';
import { collection, deleteField, doc, onSnapshot, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, type LiveAccount } from './liveAccount';
import { canAccessAdmin, canSwitchToAdmin, canAccessEngineer, effectiveRoles, employeeRoleSelection, canEditEmployeeRoles, type EmployeeRole } from './domain/adminAccess';
import { AttendanceDate, AttendanceSelect } from './AttendanceControls';
import type { DemoEmployee } from './HRPreview';
import App from './App';
import './live-access.css';

const HRPreview=lazy(()=>import('./HRPreview'));
const EngineerWorkspace=lazy(()=>import('./EngineerWorkspace'));
type Props = { user: User; onSignOut: () => void; authBusy: boolean };
function AccessLoading({title,detail,overlay=false}:{title:string;detail:string;overlay?:boolean}){
  const dialogRef=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=dialogRef.current;if(overlay&&el&&!el.open)el.showModal();return()=>{if(el?.open)el.close();};},[overlay]);
  const content=<div className="live-loading-content" role="status" aria-live="polite"><span className="live-loading-spinner" aria-hidden="true"/><strong>{title}</strong><p>{detail}</p></div>;
  return overlay?createPortal(<dialog ref={dialogRef} className="live-loading-dialog" aria-label={title} onCancel={e=>e.preventDefault()}>{content}</dialog>,document.body):content;
}
function field(data: FormData, key: string) { return String(data.get(key) ?? '').trim(); }
const normalizeCode=(value:string)=>value.trim().toUpperCase();
const validCode=(value:string)=>/^[A-Z0-9_-]{1,50}$/.test(value);
function fields(data: FormData) {
  return { code: normalizeCode(field(data,'code')), firstName: field(data, 'firstName'), lastName: field(data, 'lastName'),
    nickname: field(data, 'nickname'), department: field(data, 'department'),
    position: field(data, 'position'), startDate: field(data, 'startDate'),
    workPattern: field(data, 'workPattern') };
}
function errorMessage(error: unknown) {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
  return code.includes('permission-denied') ? 'Firestore ยังไม่อนุญาตให้เข้าถึงข้อมูล กรุณาติดต่อแอดมินเพื่อตรวจสอบ Rules'
    : error instanceof Error ? error.message : 'ดำเนินการไม่สำเร็จ กรุณาลองใหม่';
}
const requiredProfileFields = [
  ['code','รหัสพนักงาน'], ['firstName','ชื่อ'], ['lastName','นามสกุล'], ['department','แผนก'],
  ['position','ตำแหน่ง'], ['startDate','วันที่เริ่มงาน'], ['workPattern','ลักษณะงาน'],
] as const;
type RequiredField = typeof requiredProfileFields[number][0];
type ProfileErrors = Partial<Record<RequiredField,string>>;
function validateProfile(form: HTMLFormElement, setErrors: (errors: ProfileErrors)=>void, codeOnly=false) {
  const data=new FormData(form);
  const errors:ProfileErrors={};
  for(const [name,label] of requiredProfileFields) {
    if(codeOnly && name!=='code')continue;
    const value=field(data,name);
    if(!value) errors[name]=(name==='startDate'||name==='workPattern'?'กรุณาเลือก':'กรุณากรอก')+label;
    else if(name==='code'&&!validCode(normalizeCode(value)))errors.code='ใช้ตัวอักษร A–Z ตัวเลข ขีดกลาง หรือขีดล่างเท่านั้น';
  }
  setErrors(errors);
  const first=requiredProfileFields.find(([name])=>errors[name]);
  if(first) {
    const target=form.querySelector<HTMLElement>('[data-profile-field="'+first[0]+'"]');
    requestAnimationFrame(()=>{
      if(!target?.isConnected)return;
      const control=target.querySelector<HTMLElement>('input:not([type="hidden"]), .attendance-picker-trigger');
      control?.focus({preventScroll:true});
      target.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});
    });
    return false;
  }
  return true;
}
function CodeField({account,errors,onClear}: {account?:LiveAccount;errors:ProfileErrors;onClear:(key:RequiredField)=>void}) {
  return <label data-profile-field="code">รหัสพนักงาน<input name="code" required maxLength={50} autoCapitalize="characters" autoCorrect="off" spellCheck={false} defaultValue={account?.code??''} aria-invalid={!!errors.code} aria-describedby={errors.code?'profile-error-code':undefined} onChange={e=>{if(validCode(normalizeCode(e.target.value)))onClear('code');}}/>{errors.code&&<small className="live-field-error" id="profile-error-code">{errors.code}</small>}</label>;
}
function ProfileFields({account,errors,onClear}: {account?: LiveAccount;errors:ProfileErrors;onClear:(key:RequiredField)=>void}) {
  const errorLabel=(key:RequiredField)=>errors[key] ? <small className="live-field-error" id={'profile-error-'+key}>{errors[key]}</small>:null;
  const accessibility=(key:RequiredField)=>({'aria-invalid':!!errors[key],'aria-describedby':errors[key]?'profile-error-'+key:undefined});
  return <div className="live-fields">
    <CodeField account={account} errors={errors} onClear={onClear}/>
    <label data-profile-field="firstName">ชื่อ<input name="firstName" required maxLength={100} defaultValue={account?.firstName??''} {...accessibility('firstName')} onChange={e=>{if(e.target.value.trim())onClear('firstName');}}/>{errorLabel('firstName')}</label>
    <label data-profile-field="lastName">นามสกุล<input name="lastName" required maxLength={100} defaultValue={account?.lastName??''} {...accessibility('lastName')} onChange={e=>{if(e.target.value.trim())onClear('lastName');}}/>{errorLabel('lastName')}</label>
    <label>ชื่อเล่น<input name="nickname" maxLength={100} defaultValue={account?.nickname??''}/></label>
    <label data-profile-field="department">แผนก<input name="department" required maxLength={100} defaultValue={account?.department??''} {...accessibility('department')} onChange={e=>{if(e.target.value.trim())onClear('department');}}/>{errorLabel('department')}</label>
    <label data-profile-field="position">ตำแหน่ง<input name="position" required maxLength={100} defaultValue={account?.position??''} {...accessibility('position')} onChange={e=>{if(e.target.value.trim())onClear('position');}}/>{errorLabel('position')}</label>
    <label data-profile-field="startDate">วันที่เริ่มงาน<AttendanceDate name="startDate" required defaultValue={account?.startDate??''} aria-label="วันที่เริ่มงาน" {...accessibility('startDate')} onChange={e=>{if(e.target.value)onClear('startDate');}}/>{errorLabel('startDate')}</label>
    <label data-profile-field="workPattern">ลักษณะงาน<AttendanceSelect name="workPattern" required defaultValue={account?.workPattern??'office'} aria-label="ลักษณะงาน" {...accessibility('workPattern')} onChange={e=>{if(e.target.value)onClear('workPattern');}}><option value="office">สำนักงาน</option><option value="field">ภาคสนาม</option></AttendanceSelect>{errorLabel('workPattern')}</label>
    <div className="live-fixed-hours"><strong>เวลาทำงาน</strong><span>08:00–17:00 น.</span></div>
  </div>;
}
function useProfileErrors() {
  const [errors,setErrors]=useState<ProfileErrors>({});
  const clear=(key:RequiredField)=>setErrors(old=>{
    if(!old[key])return old;
    const next={...old};delete next[key];return next;
  });
  return {errors,setErrors,clear};
}
function ProfileWarning({errors}:{errors:ProfileErrors}) {
  return Object.keys(errors).length ? <p className="live-validation-warning" role="alert">กรุณากรอกข้อมูลให้ครบ ({Object.keys(errors).length} ช่อง)</p>:null;
}
function Admin({user,onSignOut,authBusy,onBackToEmployee,canManageSites}:Props & {onBackToEmployee?:()=>void;canManageSites:boolean}){
  const [employees,setEmployees]=useState<DemoEmployee[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>onSnapshot(collection(db,'users'),snapshot=>{
    setEmployees(snapshot.docs.flatMap(d=>{
      const a=d.data() as LiveAccount;
      if(!['employee','engineer','dev'].includes(a.role))return [];
      return [{id:d.id,role:a.role,roles:a.roles,code:a.code??'',firstName:a.firstName??'',lastName:a.lastName??'',nickname:a.nickname??'',department:a.department??'',position:a.position??'',startDate:a.startDate??'',workPattern:a.workPattern==='field'?'field' as const:'office' as const,active:a.active===true,googleEmail:a.email??''}];
    }));setLoaded(true);setError('');
  },e=>{setLoaded(true);setError(errorMessage(e));}),[]);
  const save=async(employee:DemoEmployee)=>{
    const code=normalizeCode(employee.code);
    if(!validCode(code))throw new Error('รหัสพนักงานไม่ถูกต้อง');
    await runTransaction(db,async tx=>{
      const ref=doc(db,'users',employee.id);
      const old=await tx.get(ref);
      if(!old.exists()||!['employee','engineer','dev'].includes(old.data().role))throw new Error('ไม่พบบัญชีพนักงาน');
      const codeRef=doc(db,'employeeCodes',code);
      const claim=await tx.get(codeRef);
      if(claim.exists()&&claim.data().uid!==employee.id)throw new Error('รหัสพนักงานนี้ถูกใช้งานแล้ว');
      if(!claim.exists())tx.set(codeRef,{uid:employee.id});
      tx.update(ref,{code,firstName:employee.firstName,lastName:employee.lastName,nickname:employee.nickname??'',department:employee.department,position:employee.position,startDate:employee.startDate,workPattern:employee.workPattern,...('scheduleType' in old.data()?{scheduleType:deleteField()}: {})});
    });
  };
  const setRoles=async(uid:string,roles:EmployeeRole[],expected:string[])=>{
    const next=employeeRoleSelection(roles);
    await runTransaction(db,async tx=>{
      const ref=doc(db,'users',uid),old=await tx.get(ref);
      if(!old.exists()||!canEditEmployeeRoles(old.data() as LiveAccount,canManageSites))throw new Error('ไม่สามารถเปลี่ยนสิทธิ์บัญชีนี้ได้');
      if(!canManageSites&&next.includes('admin'))throw new Error('เฉพาะ Dev เท่านั้นที่เพิ่มสิทธิ์ Admin ได้');
      if(JSON.stringify(effectiveRoles(old.data() as LiveAccount))!==JSON.stringify(expected))throw new Error('สิทธิ์มีการเปลี่ยนแปลงแล้ว กรุณาเปิดรายการใหม่');
      tx.update(ref,{role:'employee',roles:next});
    });
  };
  return <Suspense fallback={<main className="live-access"><section className="live-panel"><AccessLoading title="กำลังเปิดระบบ Admin" detail="กำลังโหลดหน้าจอจัดการ"/></section></main>}><HRPreview live={{employees,loaded,error,email:user.email??'',busy:authBusy,signOut:onSignOut,onBackToEmployee,canManageSites,save,setRoles,setActive:(uid,active)=>updateDoc(doc(db,'users',uid),{active})}}/></Suspense>;
}
export default function LiveAccess({user,onSignOut,authBusy}:Props) {
  const [account,setAccount]=useState<LiveAccount|null>(null);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState('');
  const [saveError,setSaveError]=useState('');
  const validation=useProfileErrors();
  const [saving,setSaving]=useState(false);
  const [stage,setStage]=useState('');
  const [slow,setSlow]=useState(false);
  const saveLock=useRef(false);
  const [retry,setRetry]=useState(0);
  const [devAdminOpen,setDevAdminOpen]=useState(false);
  const [engineerOpen,setEngineerOpen]=useState(false);
  useEffect(()=>{
    setReady(false);setError('');
    let confirmed=false;
    const timer=window.setTimeout(()=>{if(!confirmed){setError('ยังไม่สามารถตรวจสอบบัญชีกับเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');setReady(true);}},15000);
    const stop=onSnapshot(doc(db,'users',user.uid),{includeMetadataChanges:true},snapshot=>{
      if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
      confirmed=true;window.clearTimeout(timer);
      setAccount(snapshot.exists()?snapshot.data() as LiveAccount:null);
      setReady(true);setError('');
    },e=>{confirmed=true;window.clearTimeout(timer);setError(errorMessage(e));setReady(true);});
    return()=>{window.clearTimeout(timer);stop();};
  },[user.uid,retry]);
  useEffect(()=>{if(!saving){setSlow(false);return;}const timer=window.setTimeout(()=>setSlow(true),7000);return()=>window.clearTimeout(timer);},[saving]);
  useEffect(()=>{
    if(!ready || error || !account?.active || !('scheduleType' in account))return;
    // Remove only the obsolete field from an existing account; never rewrite the profile.
    void updateDoc(doc(db,'users',user.uid),{scheduleType:deleteField()}).catch(e=>console.warn('Legacy schedule cleanup:',e));
  },[ready,error,account,user.uid]);
  const missingCode=account?.active===true && (['employee','engineer','dev'].includes(account.role)) && !account.code;
  const employeeReady=ready&&!error&&account?.active===true&&(['employee','engineer','dev'].includes(account.role))&&!missingCode;
  const adminSwitchAllowed=ready&&!error&&canSwitchToAdmin(account);
  const showAdmin=ready&&!error&&canAccessAdmin(account)&&(account?.role==='admin'||(adminSwitchAllowed&&devAdminOpen));
  const engineerAllowed=employeeReady&&canAccessEngineer(account);
  const showEngineer=engineerAllowed&&engineerOpen&&!showAdmin;
  useEffect(()=>{if(!adminSwitchAllowed)setDevAdminOpen(false);},[adminSwitchAllowed]);
  useEffect(()=>{if(!engineerAllowed)setEngineerOpen(false);},[engineerAllowed]);
  useLayoutEffect(()=>{
    if(!ready||(employeeReady&&!showAdmin&&!showEngineer))return;
    // A completed lookup that stays on registration/error/admin is a light surface.
    const root=document.documentElement;
    delete root.dataset.bootTheme;delete root.dataset.view;delete root.dataset.period;delete root.dataset.calendarOpen;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content','#ffffff');
  },[ready,employeeReady,showAdmin,showEngineer]);
  if(showAdmin) return <Admin user={user} onSignOut={onSignOut} authBusy={authBusy} canManageSites={account?.role==='dev'} onBackToEmployee={adminSwitchAllowed?()=>setDevAdminOpen(false):undefined}/>;
  if(showEngineer&&account)return <Suspense fallback={<main className="live-access"><section className="live-panel"><AccessLoading title="กำลังเปิดระบบ Engineer" detail="กำลังโหลดหน้าจอจัดงาน"/></section></main>}><EngineerWorkspace account={account} onBack={()=>setEngineerOpen(false)}/></Suspense>;
  if(employeeReady&&account) return <App account={account} onOpenAdmin={adminSwitchAllowed?()=>setDevAdminOpen(true):undefined} onOpenEngineer={engineerAllowed?()=>setEngineerOpen(true):undefined}/>;
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(saveLock.current||!user.email||!user.emailVerified) return;
    setSaveError('');
    if(!validateProfile(event.currentTarget,validation.setErrors,missingCode))return;
    const values=fields(new FormData(event.currentTarget));
    saveLock.current=true;setSaving(true);setStage('กำลังตรวจสอบบัญชี');setSaveError('');
    try{
      const confirmed=await runTransaction(db,async tx=>{
        const ref=doc(db,'users',user.uid);
        const old=await tx.get(ref);
        if(old.exists() && (!['employee','engineer','dev'].includes(old.data().role)||old.data().active!==true||old.data().code))return old.data() as LiveAccount;
        setStage('กำลังตรวจสอบรหัสพนักงาน');
        const codeRef=doc(db,'employeeCodes',values.code);
        let claim;
        try { claim=await tx.get(codeRef); }
        catch { throw new Error('ตรวจสอบรหัสไม่ได้: รหัสอาจถูกใช้งานแล้ว หรือยังไม่ได้ Publish Rules ใหม่'); }
        if(claim.exists()&&claim.data().uid!==user.uid)throw new Error('รหัสพนักงานนี้ถูกใช้งานแล้ว');
        if(!claim.exists())tx.set(codeRef,{uid:user.uid});
        setStage('กำลังบันทึกข้อมูลพนักงาน');
        if(old.exists()){tx.update(ref,{code:values.code});return {...old.data(),code:values.code} as LiveAccount;}
        const profile={...values,role:'employee' as const,active:true,email:user.email??'',workPattern:values.workPattern==='field'?'field' as const:'office' as const};
        tx.set(ref,{...profile,createdAt:serverTimestamp()});return profile;
      });
      setStage('บันทึกสำเร็จ กำลังเข้าสู่ระบบ');
      // Transaction is confirmed; do not wait for another listener round trip.
      setAccount(confirmed);setReady(true);setError('');
    }catch(e){setSaveError(errorMessage(e));}finally{saveLock.current=false;setSaving(false);}
  };
  return <main className="live-access"><section className="live-panel live-register">
    <h1>Attendance</h1><p>{user.email}</p>
    {!ready ? <AccessLoading title="กำลังตรวจสอบบัญชี" detail="กำลังเชื่อมต่อ Firebase เพื่อโหลดข้อมูลพนักงาน"/> : error ? <><p className="login-error" role="alert">{error}</p><button type="button" onClick={()=>setRetry(x=>x+1)}>ลองใหม่</button></> :
      account && !missingCode ? <p role="status">บัญชีนี้ถูกระงับหรือข้อมูลสิทธิ์ไม่ถูกต้อง กรุณาติดต่อแอดมิน</p> :
      !user.emailVerified ? <p>กรุณาใช้บัญชี Google ที่ยืนยันอีเมลแล้ว</p> :
      <form noValidate onSubmit={submit}><h2>{missingCode?'กรอกรหัสพนักงาน':'กรอกข้อมูลครั้งแรก'}</h2><p>{missingCode?'กรอกรหัสพนักงานเพื่อใช้งานบัญชีเดิม ข้อมูลอื่นยังอยู่ครบ':'กรอกข้อมูลแล้วเข้าใช้งานได้ทันที ไม่ต้องรออนุมัติ'}</p><ProfileWarning errors={validation.errors}/>{missingCode?<CodeField errors={validation.errors} onClear={validation.clear}/>:<ProfileFields errors={validation.errors} onClear={validation.clear}/>}{saveError&&<p className="login-error" role="alert">{saveError}</p>}<button type="submit" className="live-primary" disabled={saving}>{saving?'กำลังบันทึก...':'บันทึกและเข้าใช้งาน'}</button></form>}
    <button type="button" onClick={onSignOut} disabled={authBusy||saving}>ออกจากระบบ / เปลี่ยนบัญชี</button>
    {saving&&<AccessLoading overlay title={stage||"กำลังบันทึกข้อมูล"} detail={slow?"การเชื่อมต่อใช้เวลานานกว่าปกติ ระบบยังดำเนินการอยู่ ไม่ต้องกดบันทึกซ้ำ":"กำลังเชื่อมต่อกับเซิร์ฟเวอร์ กรุณาอย่าปิดแอป"}/>}
  </section></main>;
}
