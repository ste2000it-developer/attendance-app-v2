import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { collection, doc, onSnapshot, runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, bangkokYear, scheduleNames, type LiveAccount } from './liveAccount';
import { readCompanyHolidays } from './companyCalendar';
import App from './App';
import './live-access.css';

type Props = { user: User; onSignOut: () => void; authBusy: boolean };
type AccountRow = LiveAccount & { uid: string };
function field(data: FormData, key: string) { return String(data.get(key) ?? '').trim(); }
function fields(data: FormData) {
  return { firstName: field(data, 'firstName'), lastName: field(data, 'lastName'),
    nickname: field(data, 'nickname'), department: field(data, 'department'),
    position: field(data, 'position'), startDate: field(data, 'startDate'),
    workPattern: field(data, 'workPattern'), scheduleType: field(data, 'scheduleType') };
}
function errorMessage(error: unknown) {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
  return code.includes('permission-denied') ? 'Firestore ยังไม่อนุญาตให้เข้าถึงข้อมูล กรุณาติดต่อแอดมินเพื่อตรวจสอบ Rules'
    : error instanceof Error ? error.message : 'ดำเนินการไม่สำเร็จ กรุณาลองใหม่';
}
function ProfileFields({ account }: { account?: LiveAccount }) {
  return <div className="live-fields">
    <label>ชื่อ<input name="firstName" required maxLength={100} defaultValue={account?.firstName ?? ''}/></label>
    <label>นามสกุล<input name="lastName" required maxLength={100} defaultValue={account?.lastName ?? ''}/></label>
    <label>ชื่อเล่น<input name="nickname" maxLength={100} defaultValue={account?.nickname ?? ''}/></label>
    <label>แผนก<input name="department" required maxLength={100} defaultValue={account?.department ?? ''}/></label>
    <label>ตำแหน่ง<input name="position" required maxLength={100} defaultValue={account?.position ?? ''}/></label>
    <label>วันที่เริ่มงาน<input name="startDate" required type="date" defaultValue={account?.startDate ?? ''}/></label>
    <label>ลักษณะงาน<select name="workPattern" defaultValue={account?.workPattern ?? 'office'}><option value="office">สำนักงาน</option><option value="field">ภาคสนาม</option></select></label>
    <label>ตารางงาน<select name="scheduleType" defaultValue={account?.scheduleType ?? 'byJob'}>{Object.entries(scheduleNames).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
  </div>;
}
function Admin({ user, onSignOut, authBusy }: Props) {
  const [rows,setRows] = useState<AccountRow[]>([]);
  const [loaded,setLoaded] = useState(false);
  const [loadError,setLoadError] = useState('');
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [query,setQuery] = useState('');
  const [editing,setEditing] = useState<AccountRow|null>(null);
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
    const data=new FormData(event.currentTarget);
    const values=fields(data);
    void perform(async()=>{
      await updateDoc(doc(db,'users',editing.uid),{...values,code:field(data,'code')});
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
        <div className="live-table"><table><thead><tr><th>ชื่อ / บัญชี</th><th>แผนก</th><th>ตารางงาน</th><th>สถานะ</th><th>จัดการ</th></tr></thead><tbody>
        {filtered.map(r=><tr key={r.uid}><td><strong>{r.firstName} {r.lastName}</strong><small>{r.code || 'ยังไม่มีรหัส'} · {r.email}</small></td><td>{r.department}</td><td>{r.scheduleType ? scheduleNames[r.scheduleType] : '—'}</td><td>{r.active?'ใช้งาน':'ระงับ'}</td>
          <td><button type="button" disabled={busy} onClick={()=>setEditing(r)}>แก้ไข</button> <button type="button" disabled={busy} onClick={()=>void perform(async()=>{await updateDoc(doc(db,'users',r.uid),{active:!r.active});setNotice('เปลี่ยนสถานะแล้ว');})}>{r.active?'ระงับ':'เปิดใช้'}</button></td></tr>)}
        </tbody></table></div>}
    </section>
    {editing && <section className="live-panel"><h2>แก้ไขข้อมูลพนักงาน</h2><p>{editing.email}</p><form key={editing.uid} onSubmit={save}>
      <label>รหัสพนักงาน<input name="code" maxLength={50} defaultValue={editing.code ?? ''}/></label><ProfileFields account={editing}/>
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
  const [saving,setSaving]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    setReady(false);setError('');
    return onSnapshot(doc(db,'users',user.uid),snapshot=>{
      setAccount(snapshot.exists()?snapshot.data() as LiveAccount:null);
      setReady(true);setError('');
    },e=>{setError(errorMessage(e));setReady(true);});
  },[user.uid,retry]);
  if(ready && !error && account?.active===true && account.role==='admin') return <Admin user={user} onSignOut={onSignOut} authBusy={authBusy}/>;
  if(ready && !error && account?.active===true && account.role==='employee') return <App account={account}/>;
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(saving||!user.email||!user.emailVerified) return;
    const values=fields(new FormData(event.currentTarget));
    if(!values.firstName||!values.lastName||!values.department||!values.position||!values.startDate){setSaveError('กรุณากรอกข้อมูลที่จำเป็น');return;}
    setSaving(true);setSaveError('');
    try{
      await runTransaction(db,async tx=>{
        const ref=doc(db,'users',user.uid);
        const old=await tx.get(ref);
        if(!old.exists()) tx.set(ref,{...values,role:'employee',active:true,email:user.email,code:'',createdAt:serverTimestamp()});
      });
    }catch(e){setSaveError(errorMessage(e));}finally{setSaving(false);}
  };
  return <main className="live-access"><section className="live-panel live-register">
    <h1>Attendance</h1><p>{user.email}</p>
    {!ready ? <p role="status">กำลังตรวจสอบข้อมูล...</p> : error ? <><p className="login-error" role="alert">{error}</p><button type="button" onClick={()=>setRetry(x=>x+1)}>ลองใหม่</button></> :
      account ? <p role="status">บัญชีนี้ถูกระงับหรือข้อมูลสิทธิ์ไม่ถูกต้อง กรุณาติดต่อแอดมิน</p> :
      !user.emailVerified ? <p>กรุณาใช้บัญชี Google ที่ยืนยันอีเมลแล้ว</p> :
      <form onSubmit={submit}><h2>กรอกข้อมูลครั้งแรก</h2><p>กรอกข้อมูลแล้วเข้าใช้งานได้ทันที ไม่ต้องรออนุมัติ</p><ProfileFields/>{saveError&&<p className="login-error" role="alert">{saveError}</p>}<button type="submit" className="live-primary" disabled={saving}>{saving?'กำลังบันทึก...':'บันทึกและเข้าใช้งาน'}</button></form>}
    <button type="button" onClick={onSignOut} disabled={authBusy||saving}>ออกจากระบบ / เปลี่ยนบัญชี</button>
  </section></main>;
}
