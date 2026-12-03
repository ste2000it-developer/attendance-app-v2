import { useRef, useState, type FormEvent } from 'react';
import { MapPin, Plus, LocateFixed, Trash2, ArrowLeft, Building2 } from 'lucide-react';
import { getAuth } from 'firebase/auth';
import { addDoc, collection, doc, GeoPoint, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from './liveAccount';
import { readLocation, useSites, useAttendance } from './liveAttendance';
import { AttendanceSelect } from './AttendanceControls';
import { type DemoEmployee } from './HRPreview';

export function LiveSitesPanel({readOnly=false,compact=false,onBusyChange}:{readOnly?:boolean;compact?:boolean;onBusyChange?:(busy:boolean)=>void}={}){
  const {sites,ready,error}=useSites(true);
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const [adding,setAdding]=useState(false);
  const [notice,setNotice]=useState('');
  const [removeId,setRemoveId]=useState<string|null>(null);
  const [lat,setLat]=useState('');
  const [lng,setLng]=useState('');
  const run=async(work:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);onBusyChange?.(true);setNotice('');try{await work();}catch(e){setNotice(e instanceof Error?e.message:'ดำเนินการไม่สำเร็จ');}finally{lock.current=false;setBusy(false);onBusyChange?.(false);}};
  const submit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(readOnly||busy)return;
    const form=event.currentTarget;const data=new FormData(form);
    const name=String(data.get('name')??'').trim(),kind=String(data.get('kind')??'');
    const latitude=Number(lat),longitude=Number(lng),radiusMeters=Number(data.get('radius'));
    if(!name||!lat.trim()||!lng.trim()||!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180||!Number.isFinite(radiusMeters)||radiusMeters<20||radiusMeters>5000||!['office','site'].includes(kind)){setNotice('กรุณาตรวจสอบชื่อ พิกัด ประเภท และรัศมี 20–5,000 เมตร');return;}
    void run(async()=>{await addDoc(collection(db,'workSites'),{name,kind,point:new GeoPoint(latitude,longitude),radiusMeters,enabled:true});form.reset();setLat('');setLng('');setNotice('บันทึกพื้นที่ตอกบัตรแล้ว');setAdding(false);});
  };
  return <section className={"hr-card"+(compact?" dev-site-panel":"")}>{!compact&&<div className="hr-card-heading"><div><h3>พื้นที่ตอกบัตร</h3><p>{readOnly?'ดูพื้นที่ที่ Dev กำหนด · ไม่สามารถเปลี่ยนแปลงได้':'กำหนดพิกัดสำนักงานและไซต์งาน · พนักงานภาคสนามตอกออกได้เฉพาะไซต์งาน'}</p></div></div>}
    {compact&&!adding&&<div className="dev-site-panel__toolbar"><div><strong>พื้นที่ทั้งหมด</strong><small>{ready&&!error?sites.length+' จุด':'—'}</small></div><button type="button" className="hr-primary" disabled={!ready||!!error||busy} onClick={()=>{setAdding(true);setNotice('');setRemoveId(null);}}><Plus size={18}/> เพิ่มจุด</button></div>}
    {compact&&adding&&<button type="button" className="dev-site-panel__back" disabled={busy} onClick={()=>{setAdding(false);setNotice('');setLat('');setLng('');}}><ArrowLeft size={18}/> กลับรายการจุด</button>}
    {(!compact||!adding)&&(error?<p role="alert">{error}</p>:!ready?<p>กำลังโหลดพื้นที่...</p>:sites.length?<div className="hr-site-list">{sites.map(s=><div className="hr-employee-account" key={s.id}>{compact&&<span className="dev-site-panel__pin">{s.kind==='office'?<Building2 size={20}/>:<MapPin size={20}/>}</span>}<div className="dev-site-panel__identity" style={{flex:1}}><strong>{s.name}</strong><span>{s.kind==='office'?'สำนักงาน':'ไซต์งาน'} · {s.radiusMeters} เมตร</span><small>{s.enabled?'เปิดใช้งาน':'ปิดใช้งาน'}</small></div>{!readOnly&&<div className="dev-site-actions"><button className="hr-secondary" type="button" disabled={busy} onClick={()=>void run(()=>updateDoc(doc(db,'workSites',s.id),{enabled:!s.enabled}))}>{s.enabled?'ปิด':'เปิด'}</button>{removeId===s.id?<><small>ยืนยันลบจุดนี้? พนักงานจะไม่สามารถตอกบัตรที่จุดนี้ได้</small><button className="hr-secondary" type="button" disabled={busy} onClick={()=>void run(async()=>{await updateDoc(doc(db,'workSites',s.id),{enabled:false,archived:true});setRemoveId(null);setNotice('ลบจุดตอกบัตรแล้ว');})}>ยืนยันลบ</button><button className="hr-secondary" type="button" disabled={busy} onClick={()=>setRemoveId(null)}>ยกเลิก</button></>:<button className="hr-secondary" type="button" disabled={busy} onClick={()=>setRemoveId(s.id)}><Trash2 size={16}/> ลบ</button>}</div>}</div>)}</div>:<div className={compact?'dev-site-panel__empty':undefined}>{compact&&<MapPin size={28}/>}<p>ยังไม่มีพื้นที่ที่กำหนด พนักงานจะยังตอกบัตรไม่ได้</p></div>)}
    {!readOnly&&(!compact||adding)&&<form className="hr-form" onSubmit={submit}>{compact&&<h3>เพิ่มจุดตอกบัตร</h3>}<div className="hr-form-grid">
      <label>ชื่อพื้นที่<input name="name" maxLength={150} required/></label>
      <label>ประเภทพื้นที่<AttendanceSelect name="kind" defaultValue="site"><option value="site">ไซต์งาน</option><option value="office">สำนักงาน</option></AttendanceSelect></label>
      {compact&&<button className="hr-secondary dev-site-panel__locate" type="button" disabled={busy} onClick={()=>void run(async()=>{const p=await readLocation();setLat(String(p.latitude));setLng(String(p.longitude));setNotice('ดึงตำแหน่งแล้ว กรุณาตรวจสอบก่อนบันทึก');})}><LocateFixed size={19}/> ใช้ตำแหน่งปัจจุบัน</button>}
      <label>ละติจูด<input inputMode="decimal" value={lat} onChange={e=>setLat(e.target.value)} required/></label>
      <label>ลองจิจูด<input inputMode="decimal" value={lng} onChange={e=>setLng(e.target.value)} required/></label>
      <label>รัศมี (เมตร)<input name="radius" type="number" min={20} max={5000} defaultValue={100} required/></label>
    </div><div className="hr-inline-actions">{!compact&&<button type="button" className="hr-secondary" disabled={busy} onClick={()=>void run(async()=>{const p=await readLocation();setLat(String(p.latitude));setLng(String(p.longitude));setNotice('ดึงตำแหน่งแล้ว กรุณาตรวจสอบก่อนบันทึก');})}>ใช้ตำแหน่งปัจจุบัน</button>}<button className="hr-primary" disabled={busy}>{busy?'กำลังดำเนินการ...':'บันทึกจุดตอกบัตร'}</button></div></form>}
    {notice&&<p className="hr-message" role="status">{notice}</p>}
  </section>;
}
export function LivePunchReport({employees}:{employees:DemoEmployee[]}){
  const [uid,setUid]=useState('');
  const [reviewBusy,setReviewBusy]=useState(false);
  const [reviewError,setReviewError]=useState('');
  const review=async(date:string)=>{const admin=getAuth().currentUser;if(!admin||reviewBusy)return;setReviewBusy(true);setReviewError('');try{await updateDoc(doc(db,'attendance',uid,'days',date),{hrReviewed:true,hrReviewedAt:serverTimestamp(),hrReviewedBy:admin.uid});}catch(e){setReviewError(e instanceof Error?e.message:'ตรวจสอบไม่สำเร็จ');}finally{setReviewBusy(false);}};
  const attendance=useAttendance(uid||undefined);
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const time=(value:string|null)=>value?fmt.format(new Date(value)):'—';
  return <section className="hr-card"><h3>ประวัติตอกบัตรจริง</h3><p>เลือกพนักงานเพื่อดูเวลาเข้า–ออกจาก Firebase · ยังไม่สรุป OT จนกว่าจะเชื่อมวันหยุดบริษัท</p>
    <label>พนักงาน<AttendanceSelect value={uid} onChange={e=>setUid(e.target.value)}><option value="">เลือกพนักงาน</option>{employees.map(e=><option value={e.id} key={e.id}>{e.code} — {e.firstName} {e.lastName}</option>)}</AttendanceSelect></label>
    {!uid?<p>กรุณาเลือกพนักงาน</p>:attendance.error?<p role="alert">{attendance.error}</p>:!attendance.ready?<p>กำลังโหลด...</p>:!attendance.records.length?<p>ยังไม่มีรายการ</p>:<div className="hr-table-wrap"><table><thead><tr><th>วันที่</th><th>เข้า</th><th>ออก</th><th>ตรวจสอบ</th></tr></thead><tbody>{[...attendance.records].sort((a,b)=>b.date.localeCompare(a.date)).map(r=><tr key={r.id}><td>{r.date.split('-').reverse().join('/')}</td><td>{time(r.checkIn)}{r.manualIn?' *':''}</td><td>{time(r.checkOut)}{r.manualOut?' *':''}</td><td>{r.manualIn||r.manualOut?r.hrReviewed?'ตรวจแล้ว':r.checkIn&&r.checkOut?<button type="button" className="hr-secondary" disabled={reviewBusy} onClick={()=>void review(r.date)}>ตรวจสอบแล้ว</button>:'รอกรอกให้ครบ':'GPS'}</td></tr>)}</tbody></table></div>}
    {reviewError&&<p role="alert">{reviewError}</p>}
    <p>* เวลาที่พนักงานกรอกย้อนหลัง</p>
  </section>;
}
