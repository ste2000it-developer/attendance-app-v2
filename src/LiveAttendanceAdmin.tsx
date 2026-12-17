import { useRef, useState, type FormEvent } from 'react';
import { MapPin, Plus, LocateFixed, Trash2, ArrowLeft, Building2, Pencil } from 'lucide-react';
import { getAuth } from 'firebase/auth';
import { addDoc, collection, doc, GeoPoint, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from './liveAccount';
import { readLocation, useSites, useAttendance, type LiveSite } from './liveAttendance';
import { AttendanceSelect } from './AttendanceControls';
import { type DemoEmployee } from './HRPreview';

type SitePanelProps={readOnly?:boolean;compact?:boolean;onBusyChange?:(busy:boolean)=>void};
export function LiveSitesPanel(props:SitePanelProps={}){
  const source=useSites(true);
  return <SitesPanelView {...props} source={source}/>;
}
type SiteDraft=Omit<LiveSite,'id'|'enabled'>;
type SiteSimulation={save:(id:string|null,value:SiteDraft)=>void;toggle:(id:string)=>void;remove:(id:string)=>void};
export function SandboxSitesPanel(props:SitePanelProps){
  const [sites,setSites]=useState<LiveSite[]>([{id:'demo-office',name:'สำนักงานทดสอบ',kind:'office',latitude:13.7,longitude:100.5,radiusMeters:100,enabled:true}]);
  const nextId=useRef(1);
  const simulation:SiteSimulation={
    save:(id,value)=>{const newId='demo-'+nextId.current++;setSites(old=>id?old.map(site=>site.id===id?{...site,...value}:site):[...old,{...value,id:newId,enabled:true}]);},
    toggle:id=>setSites(old=>old.map(site=>site.id===id?{...site,enabled:!site.enabled}:site)),
    remove:id=>setSites(old=>old.filter(site=>site.id!==id)),
  };
  return <SitesPanelView {...props} source={{sites,ready:true,error:''}} simulation={simulation}/>;
}
export function SitesPanelView({readOnly=false,compact=false,onBusyChange,source,simulation}:SitePanelProps&{source:ReturnType<typeof useSites>;simulation?:SiteSimulation}){
  const {sites,ready,error}=source;
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const [adding,setAdding]=useState(false);
  const [editingSite,setEditingSite]=useState<LiveSite|null>(null);
  const [name,setName]=useState('');
  const [kind,setKind]=useState('site');
  const [radius,setRadius]=useState('100');
  const [notice,setNotice]=useState('');
  const [removeId,setRemoveId]=useState<string|null>(null);
  const [lat,setLat]=useState('');
  const [lng,setLng]=useState('');
  const run=async(work:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);onBusyChange?.(true);setNotice('');try{await work();}catch(e){setNotice(e instanceof Error?e.message:'ดำเนินการไม่สำเร็จ');}finally{lock.current=false;setBusy(false);onBusyChange?.(false);}};
  const openForm=(site:LiveSite|null)=>{
    if(readOnly||lock.current)return;
    setEditingSite(site);setName(site?.name??'');setKind(site?.kind??'site');setRadius(String(site?.radiusMeters??100));
    setLat(site?String(site.latitude):'');setLng(site?String(site.longitude):'');setNotice('');setRemoveId(null);setAdding(true);
  };
  const closeForm=()=>{if(lock.current)return;setAdding(false);setEditingSite(null);setNotice('');setName('');setKind('site');setRadius('100');setLat('');setLng('');};
  const submit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(readOnly||busy)return;
    const cleanName=name.trim();
    const latitude=Number(lat),longitude=Number(lng),radiusMeters=Number(radius);
    if(!cleanName||cleanName.length>150||!lat.trim()||!lng.trim()||!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180||!Number.isFinite(radiusMeters)||radiusMeters<20||radiusMeters>5000||!['office','site'].includes(kind)){setNotice('กรุณาตรวจสอบชื่อ พิกัด ประเภท และรัศมี 20–5,000 เมตร');return;}
    void run(async()=>{
      if(simulation)simulation.save(editingSite?.id??null,{name:cleanName,kind:kind as LiveSite['kind'],latitude,longitude,radiusMeters});
      else{
        const values={name:cleanName,kind,point:new GeoPoint(latitude,longitude),radiusMeters};
        if(editingSite)await updateDoc(doc(db,'workSites',editingSite.id),values);
        else await addDoc(collection(db,'workSites'),{...values,enabled:true});
      }
      setNotice(editingSite?'แก้ไขจุดตอกบัตรแล้ว':'บันทึกพื้นที่ตอกบัตรแล้ว');
      setEditingSite(null);setName('');setKind('site');setRadius('100');setLat('');setLng('');setAdding(false);
    });
  };
  return <section className={"hr-card"+(compact?" dev-site-panel":" hr-sites-page")}>{!compact&&<div className="hr-card-heading hr-card-heading--actions"><div><h3>{adding?(editingSite?'แก้ไขพื้นที่':'เพิ่มพื้นที่'): 'พื้นที่ตอกบัตร'}</h3><p>{readOnly?'ดูพื้นที่ที่กำหนด · เฉพาะ Dev เพิ่มและแก้ไขได้':'กำหนดพิกัดสำนักงานและไซต์งานสำหรับเข้างาน'}</p></div>{!readOnly&&!adding&&<button type="button" className="hr-primary" disabled={!ready||!!error||busy} onClick={()=>openForm(null)}><Plus size={18}/> เพิ่มพื้นที่</button>}</div>}
    {compact&&!adding&&<div className="dev-site-panel__toolbar"><div><strong>พื้นที่ทั้งหมด</strong><small>{ready&&!error?sites.length+' จุด':'—'}</small></div><button type="button" className="hr-primary" disabled={!ready||!!error||busy} onClick={()=>openForm(null)}><Plus size={18}/> เพิ่มจุด</button></div>}
    {compact&&adding&&<button type="button" className="dev-site-panel__back" disabled={busy} onClick={closeForm}><ArrowLeft size={18}/> กลับรายการจุด</button>}
    {!adding&&(error?<p role="alert">{error}</p>:!ready?<p>กำลังโหลดพื้นที่...</p>:sites.length?<div className="hr-site-list">{sites.map(s=><div className="hr-employee-account" key={s.id}>{<span className="dev-site-panel__pin">{s.kind==='office'?<Building2 size={20}/>:<MapPin size={20}/>}</span>}<div className="dev-site-panel__identity" style={{flex:1}}><strong>{s.name}</strong><span>{s.kind==='office'?'สำนักงาน':'ไซต์งาน'} · {s.radiusMeters} เมตร</span><small>{s.enabled?'เปิดใช้งาน':'ปิดใช้งาน'}</small></div>{!readOnly&&<div className="dev-site-actions">{removeId!==s.id&&<button className="hr-secondary dev-site-edit" type="button" disabled={busy} onClick={()=>openForm(s)}><Pencil size={16}/> แก้ไข</button>}<button className="hr-secondary" type="button" disabled={busy} onClick={()=>void run(async()=>{if(simulation)simulation.toggle(s.id);else await updateDoc(doc(db,'workSites',s.id),{enabled:!s.enabled});})}>{s.enabled?'ปิด':'เปิด'}</button>{removeId===s.id?<><small>ยืนยันลบจุดนี้? พนักงานจะไม่สามารถตอกบัตรที่จุดนี้ได้</small><button className="hr-secondary" type="button" disabled={busy} onClick={()=>void run(async()=>{if(simulation)simulation.remove(s.id);else await updateDoc(doc(db,'workSites',s.id),{enabled:false,archived:true});setRemoveId(null);setNotice('ลบจุดตอกบัตรแล้ว');})}>ยืนยันลบ</button><button className="hr-secondary" type="button" disabled={busy} onClick={()=>setRemoveId(null)}>ยกเลิก</button></>:<button className="hr-secondary" type="button" disabled={busy} onClick={()=>setRemoveId(s.id)}><Trash2 size={16}/> ลบ</button>}</div>}</div>)}</div>:<div className={compact?'dev-site-panel__empty':undefined}>{compact&&<MapPin size={28}/>}<p>ยังไม่มีพื้นที่ที่กำหนด พนักงานจะยังตอกบัตรไม่ได้</p></div>)}
    {!readOnly&&adding&&<form className="hr-form" onSubmit={submit}>{compact&&<h3>{editingSite?'แก้ไขจุดตอกบัตร':'เพิ่มจุดตอกบัตร'}</h3>}{editingSite&&<p>แก้ไขจุดเดิมโดยไม่เปลี่ยนรหัสหรือสถานะเปิดใช้งาน</p>}<div className="hr-form-grid">
      <label>ชื่อพื้นที่<input name="name" value={name} onChange={e=>setName(e.target.value)} disabled={busy} maxLength={150} required/></label>
      <label>ประเภทพื้นที่<AttendanceSelect name="kind" aria-label="ประเภทพื้นที่" value={kind} onChange={e=>setKind(e.target.value)} disabled={busy}><option value="site">ไซต์งาน</option><option value="office">สำนักงาน</option></AttendanceSelect></label>
      {compact&&<button className="hr-secondary dev-site-panel__locate" type="button" disabled={busy} onClick={()=>void run(async()=>{const p=simulation?{latitude:13.7,longitude:100.5}:await readLocation();setLat(String(p.latitude));setLng(String(p.longitude));setNotice('ดึงตำแหน่งแล้ว กรุณาตรวจสอบก่อนบันทึก');})}><LocateFixed size={19}/> ใช้ตำแหน่งปัจจุบัน</button>}
      <label>ละติจูด<input disabled={busy} inputMode="decimal" value={lat} onChange={e=>setLat(e.target.value)} required/></label>
      <label>ลองจิจูด<input disabled={busy} inputMode="decimal" value={lng} onChange={e=>setLng(e.target.value)} required/></label>
      <label>รัศมี (เมตร)<input name="radius" type="number" min={20} max={5000} value={radius} onChange={e=>setRadius(e.target.value)} disabled={busy} required/></label>
    </div><div className="hr-inline-actions">{!compact&&<button type="button" className="hr-secondary" disabled={busy} onClick={closeForm}>ยกเลิก</button>}{!compact&&<button type="button" className="hr-secondary" disabled={busy} onClick={()=>void run(async()=>{const p=simulation?{latitude:13.7,longitude:100.5}:await readLocation();setLat(String(p.latitude));setLng(String(p.longitude));setNotice('ดึงตำแหน่งแล้ว กรุณาตรวจสอบก่อนบันทึก');})}>ใช้ตำแหน่งปัจจุบัน</button>}<button className="hr-primary" disabled={busy}>{busy?'กำลังดำเนินการ...':editingSite?'บันทึกการแก้ไข':'บันทึกจุดตอกบัตร'}</button></div></form>}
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
