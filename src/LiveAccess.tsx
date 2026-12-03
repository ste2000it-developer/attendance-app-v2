import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { collection, deleteField, doc, onSnapshot, runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, bangkokYear, type LiveAccount } from './liveAccount';
import { AttendanceDate, AttendanceSelect } from './AttendanceControls';
import { readCompanyHolidays } from './companyCalendar';
import App from './App';
import './live-access.css';

type Props = { user: User; onSignOut: () => void; authBusy: boolean };
type AccountRow = LiveAccount & { uid: string };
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
function Admin({ user, onSignOut, authBusy }: Props) {
  const [rows,setRows] = useState<AccountRow[]>([]);
  const [loaded,setLoaded] = useState(false);
  const [loadError,setLoadError] = useState('');
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [query,setQuery] = useState('');
  const [editing,setEditing] = useState<AccountRow|null>(null);
  const validation=useProfileErrors();
  const [busy,setBusy] = useState(false);
  const [year,setYear] = useState(bangkokYear);
  const [published,setPublished] = useState<string[]|null>(null);
  const [draft,setDraft] = useState<{year:number;dates:string[]}|null>(null);
  useEffect(()=>onSnapshot(collection(db,'users'),snapshot=>{
    setRows(snapshot.docs.map(d=>({...d.data() as LiveAccount,uid:d.id})).filter(d=>d.role==='employee'));
    setLoaded(true);setLoadError('');
  },e=>{setLoadError(errorMessage(e));setLoaded(true);}),[]);
  useEffect(()=>{
    setPublished(null);
    return onSnapshot(doc(db,'companyHolidays',String(year)),snapshot=>{
      const data = snapshot.data();
      setPublished(Array.isArray(data?.dates) ? data.dates : null);
    },e=>setError(errorMessage(e)));
  },[year]);
  const perform = async (work:()=>Promise<void>)=>{
    setBusy(true);setNotice('');setError('');
    try { await work(); } catch(e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const save = (event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(!editing || busy) return;
    if(!validateProfile(event.currentTarget,validation.setErrors))return;
    const data=new FormData(event.currentTarget);
    const values=fields(data);
    void perform(async()=>{
      await runTransaction(db,async tx=>{
        const userRef=doc(db,'users',editing.uid);
        const old=await tx.get(userRef);
        if(!old.exists())throw new Error('ไม่พบบัญชีพนักงาน');
        const codeRef=doc(db,'employeeCodes',values.code);
        const claim=await tx.get(codeRef);
        if(claim.exists()&&claim.data().uid!==editing.uid)throw new Error('รหัสพนักงานนี้ถูกใช้งานแล้ว');
        if(!claim.exists())tx.set(codeRef,{uid:editing.uid});
        tx.update(userRef,{...values,...('scheduleType' in old.data()?{scheduleType:deleteField()}: {})});
      });
      setEditing(null);setNotice('บันทึกข้อมูลพนักงานแล้ว');
    });
  };
  const filtered=rows.filter(r=>[r.firstName,r.lastName,r.nickname,r.email,r.code,r.department].join(' ').toLocaleLowerCase('th').includes(query.trim().toLocaleLowerCase('th')));
  return <main className="live-access live-admin">
    <header className="live-top"><div><h1>Attendance · Admin</h1><p>{user.email}</p></div><button type="button" onClick={onSignOut} disabled={authBusy}>ออกจากระบบ</button></header>
    {error && <p className="login-error" role="alert">{error}</p>}{notice && <p className="live-notice" role="status">{notice}</p>}
    <section className="live-panel"><h2>พนักงาน</h2><p>บัญชีที่สมัครเองผ่าน Google · ข้อมูลจริงจาก Firebase</p>
      <input aria-label="ค้นหาพนักงาน" placeholder="ค้นหาพนักงาน" value={query} onChange={e=>setQuery(e.target.value)}/>
      {loadError ? <p role="alert">{loadError}</p> : !loaded ? <p>กำลังโหลดข้อมูล...</p> : !filtered.length ? <p>ยังไม่พบพนักงาน</p> :
        <div className="live-table"><table><thead><tr><th>ชื่อ / บัญชี</th><th>แผนก</th><th>เวลาทำงาน</th><th>สถานะ</th><th>จัดการ</th></tr></thead><tbody>
        {filtered.map(r=><tr key={r.uid}><td><strong>{r.firstName} {r.lastName}</strong><small>{r.code || 'ยังไม่มีรหัส'} · {r.email}</small></td><td>{r.department}</td><td>08:00–17:00</td><td>{r.active?'ใช้งาน':'ระงับ'}</td>
          <td><button type="button" disabled={busy} onClick={()=>{validation.setErrors({});setEditing(r);}}>แก้ไข</button> <button type="button" disabled={busy} onClick={()=>void perform(async()=>{await updateDoc(doc(db,'users',r.uid),{active:!r.active});setNotice('เปลี่ยนสถานะแล้ว');})}>{r.active?'ระงับ':'เปิดใช้'}</button></td></tr>)}
        </tbody></table></div>}
    </section>
    {editing && <section className="live-panel"><h2>แก้ไขข้อมูลพนักงาน</h2><p>{editing.email}</p><form key={editing.uid} noValidate onSubmit={save}>
      <ProfileWarning errors={validation.errors}/><ProfileFields account={editing} errors={validation.errors} onClear={validation.clear}/>
      <div className="live-actions"><button type="button" onClick={()=>setEditing(null)} disabled={busy}>ยกเลิก</button><button className="live-primary" disabled={busy}>บันทึก</button></div>
    </form></section>}
    <section className="live-panel"><h2>ปฏิทินบริษัท</h2><p>อ่านเฉพาะวันที่ของกิจกรรมตลอดวันจาก Google Calendar ชื่อ “ปฏิทินบริษัท” ไม่ส่งชื่อกิจกรรมหรือข้อมูลส่วนตัวไปยังพนักงาน</p>
      <label>ปี ค.ศ.<input type="number" min={2000} max={2100} value={year} disabled={busy} onChange={e=>{setYear(Number(e.target.value));setDraft(null);}}/></label>
      <p>{published===null?'ยังไม่มีข้อมูลวันหยุดที่ซิงก์ในปีนี้':'วันหยุดที่บันทึกแล้ว '+published.length+' วัน'}</p>
      <button className="live-primary" type="button" disabled={busy || !Number.isInteger(year) || year<2000 || year>2100} onClick={()=>{setDraft(null);void perform(async()=>{setDraft({year,dates:await readCompanyHolidays(user,year)});});}}>{busy?'กำลังดำเนินการ...':'ดึงข้อมูลจาก Google Calendar'}</button>
      {draft && <div className="live-calendar-draft"><h3>ตรวจสอบก่อนบันทึก · {draft.year}</h3><p>{draft.dates.length} วัน (จะแทนข้อมูลเดิมทั้งปี)</p><div className="live-date-list">{draft.dates.map(d=><span key={d}>{d.split('-').reverse().join('/')}</span>)}</div>
        <p>ตรวจสอบว่าทุกวันที่นำเข้าเป็นวันหยุดบริษัทจริงก่อนยืนยัน</p>
        <div className="live-actions"><button type="button" disabled={busy} onClick={()=>setDraft(null)}>ยกเลิก</button><button className="live-primary" type="button" disabled={busy} onClick={()=>void perform(async()=>{await setDoc(doc(db,'companyHolidays',String(draft.year)),{dates:draft.dates,source:'google-calendar',updatedAt:serverTimestamp()});setDraft(null);setNotice('บันทึกวันหยุดบริษัทแล้ว');})}>ยืนยันบันทึก</button></div>
      </div>}
    </section>
    <p className="live-muted">ระบบจัดตารางงาน ตอกบัตร ลา และรายงานยังเป็นโหมดสาธิต ไม่ใช่ข้อมูลจริง</p>
  </main>;
}
export default function LiveAccess({user,onSignOut,authBusy}:Props) {
  const [account,setAccount]=useState<LiveAccount|null>(null);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState('');
  const [saveError,setSaveError]=useState('');
  const validation=useProfileErrors();
  const [saving,setSaving]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    setReady(false);setError('');
    return onSnapshot(doc(db,'users',user.uid),snapshot=>{
      setAccount(snapshot.exists()?snapshot.data() as LiveAccount:null);
      setReady(true);setError('');
    },e=>{setError(errorMessage(e));setReady(true);});
  },[user.uid,retry]);
  useEffect(()=>{
    if(!ready || error || !account?.active || !('scheduleType' in account))return;
    // Remove only the obsolete field from an existing account; never rewrite the profile.
    void updateDoc(doc(db,'users',user.uid),{scheduleType:deleteField()}).catch(e=>console.warn('Legacy schedule cleanup:',e));
  },[ready,error,account,user.uid]);
  if(ready && !error && account?.active===true && account.role==='admin') return <Admin user={user} onSignOut={onSignOut} authBusy={authBusy}/>;
  const missingCode=account?.active===true && account.role==='employee' && !account.code;
  if(ready && !error && account?.active===true && account.role==='employee' && !missingCode) return <App account={account}/>;
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(saving||!user.email||!user.emailVerified) return;
    setSaveError('');
    if(!validateProfile(event.currentTarget,validation.setErrors,missingCode))return;
    const values=fields(new FormData(event.currentTarget));
    setSaving(true);setSaveError('');
    try{
      await runTransaction(db,async tx=>{
        const ref=doc(db,'users',user.uid);
        const old=await tx.get(ref);
        if(old.exists() && (old.data().role!=='employee'||old.data().active!==true||old.data().code))return;
        const codeRef=doc(db,'employeeCodes',values.code);
        let claim;
        try { claim=await tx.get(codeRef); }
        catch { throw new Error('ตรวจสอบรหัสไม่ได้: รหัสอาจถูกใช้งานแล้ว หรือยังไม่ได้ Publish Rules ใหม่'); }
        if(claim.exists()&&claim.data().uid!==user.uid)throw new Error('รหัสพนักงานนี้ถูกใช้งานแล้ว');
        if(!claim.exists())tx.set(codeRef,{uid:user.uid});
        if(old.exists())tx.update(ref,{code:values.code});
        else tx.set(ref,{...values,role:'employee',active:true,email:user.email,createdAt:serverTimestamp()});
      });
    }catch(e){setSaveError(errorMessage(e));}finally{setSaving(false);}
  };
  return <main className="live-access"><section className="live-panel live-register">
    <h1>Attendance</h1><p>{user.email}</p>
    {!ready ? <p role="status">กำลังตรวจสอบข้อมูล...</p> : error ? <><p className="login-error" role="alert">{error}</p><button type="button" onClick={()=>setRetry(x=>x+1)}>ลองใหม่</button></> :
      account && !missingCode ? <p role="status">บัญชีนี้ถูกระงับหรือข้อมูลสิทธิ์ไม่ถูกต้อง กรุณาติดต่อแอดมิน</p> :
      !user.emailVerified ? <p>กรุณาใช้บัญชี Google ที่ยืนยันอีเมลแล้ว</p> :
      <form noValidate onSubmit={submit}><h2>{missingCode?'กรอกรหัสพนักงาน':'กรอกข้อมูลครั้งแรก'}</h2><p>{missingCode?'กรอกรหัสพนักงานเพื่อใช้งานบัญชีเดิม ข้อมูลอื่นยังอยู่ครบ':'กรอกข้อมูลแล้วเข้าใช้งานได้ทันที ไม่ต้องรออนุมัติ'}</p><ProfileWarning errors={validation.errors}/>{missingCode?<CodeField errors={validation.errors} onClear={validation.clear}/>:<ProfileFields errors={validation.errors} onClear={validation.clear}/>}{saveError&&<p className="login-error" role="alert">{saveError}</p>}<button type="submit" className="live-primary" disabled={saving}>{saving?'กำลังบันทึก...':'บันทึกและเข้าใช้งาน'}</button></form>}
    <button type="button" onClick={onSignOut} disabled={authBusy||saving}>ออกจากระบบ / เปลี่ยนบัญชี</button>
  </section></main>;
}
