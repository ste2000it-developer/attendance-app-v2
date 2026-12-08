import { collection, doc, GeoPoint, getDocFromServer, onSnapshot, runTransaction, serverTimestamp, Timestamp } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { db } from './liveAccount';
import { bangkokInstant, toThaiDate, validateCheckIn, type BackfillField, type GeoReading, type Worksite, type AttendanceRecord } from './domain/attendanceRules';

export type LiveSite=Worksite & {kind:'office'|'site'};
type SiteData={name:string;point:GeoPoint;radiusMeters:number;enabled:boolean;kind:'office'|'site'};
type PunchData={checkIn:Timestamp|null;checkOut:Timestamp|null;inSiteId?:string;outSiteId?:string;manualIn?:boolean;manualOut?:boolean;hrReviewed?:boolean;lateExemptionReason?:string};
type State={date:string;open:boolean};
export type CommittedPunch={siteId:string;date:string;open:boolean};
function decodeRecord(uid:string,date:string,v:PunchData):AttendanceRecord|null{
  if(!v.checkIn?.toDate&&!v.checkOut?.toDate)return null;
  return {id:date,employeeId:uid,date,checkIn:v.checkIn?.toDate().toISOString()??null,checkOut:v.checkOut?.toDate().toISOString()??null,checkInSiteId:v.inSiteId,manualIn:v.manualIn===true,manualOut:v.manualOut===true,hrReviewed:v.hrReviewed===true,lateExemptionReason:v.lateExemptionReason};
}
export function useSites(enabled:boolean){
  const [sites,setSites]=useState<LiveSite[]>([]);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!enabled)return;
    return onSnapshot(collection(db,'workSites'),snap=>{
      setSites(snap.docs.filter(d=>d.data().archived!==true).map(d=>{const v=d.data() as SiteData;return {id:d.id,name:v.name,latitude:v.point.latitude,longitude:v.point.longitude,radiusMeters:v.radiusMeters,enabled:v.enabled,kind:v.kind};}));
      setReady(true);setError('');
    },()=>{setError('ไม่สามารถโหลดพื้นที่ตอกบัตรได้');setReady(true);});
  },[enabled]);
  return {sites,ready,error};
}
export function useAttendance(uid:string|undefined){
  const [records,setRecords]=useState<AttendanceRecord[]>([]);
  const [state,setState]=useState<State|null>(null);
  const [recordsReady,setRecordsReady]=useState(false);
  const [stateReady,setStateReady]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    setRecords([]);setState(null);setRecordsReady(false);setStateReady(false);setError('');
    if(!uid)return;
    const fail=()=>setError('ไม่สามารถโหลดข้อมูลเวลาได้ กรุณาตรวจสอบการเชื่อมต่อและสิทธิ์');
    const stop=onSnapshot(collection(db,'attendance',uid,'days'),{includeMetadataChanges:true},snap=>{
      // Keep the last confirmed snapshot while a local write is pending.
      if(snap.metadata.hasPendingWrites||snap.metadata.fromCache)return;
      setRecords(snap.docs.flatMap(d=>{const row=decodeRecord(uid,d.id,d.data() as PunchData);return row?[row]:[];}));
      setRecordsReady(true);
    },fail);
    const stopState=onSnapshot(doc(db,'attendanceState',uid),{includeMetadataChanges:true},snap=>{if(snap.metadata.hasPendingWrites||snap.metadata.fromCache)return;setState(snap.exists()?snap.data() as State:null);setStateReady(true);},fail);
    return ()=>{stop();stopState();};
  },[uid]);
  // Update the action immediately after the transaction is acknowledged.
  // Exact timestamp values still come from Firestore, never from the device clock.
  const confirmPunch=async(result:CommittedPunch)=>{
    if(!uid)return;
    setState({date:result.date,open:result.open});setStateReady(true);
    try{
      const snapshot=await Promise.race([getDocFromServer(doc(db,'attendance',uid,'days',result.date)),new Promise<never>((_,reject)=>window.setTimeout(()=>reject(new Error('sync timeout')),5000))]);
      if(snapshot.exists()){
        const record=decodeRecord(uid,result.date,snapshot.data() as PunchData);
        if(record)setRecords(prev=>[...prev.filter(r=>r.date!==record.date),record]);
      }
    }catch{/* Confirmed write is not a failed punch. The listener will sync the timestamp. */}
  };
  return {records,state,ready:recordsReady&&stateReady,error,confirmPunch};
}
// Position is held in memory only while the employee app is visible.
// A fresh accurate fix can be reused for the actual punch, never logged continuously.
let foregroundFix:{reading:GeoReading;at:number}|null=null;
export function useForegroundLocation(enabled:boolean){
  const [reading,setReading]=useState<GeoReading|null>(null);
  const [error,setError]=useState('');
  const [checking,setChecking]=useState(false);
  const requestRef=useRef<()=>void>(()=>{});
  useEffect(()=>{
    setReading(null);setError('');setChecking(false);
    if(!enabled)return;
    if(!navigator.geolocation){setError('อุปกรณ์ไม่รองรับ GPS');return;}
    let watch:number|null=null,disposed=false,generation=0;
    const stop=()=>{generation++;if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null;foregroundFix=null;};
    const visible=()=>!disposed&&document.visibilityState==='visible';
    const startWatch=()=>{
      if(!visible()||watch!==null)return;
      const ticket=++generation;
      setError('');setChecking(true);
      watch=navigator.geolocation.watchPosition(p=>{
        if(!visible()||ticket!==generation)return;
        foregroundFix={reading:{latitude:p.coords.latitude,longitude:p.coords.longitude,accuracyMeters:p.coords.accuracy},at:p.timestamp};
        setReading(foregroundFix.reading);setError('');setChecking(false);
      },e=>{
        if(!visible()||ticket!==generation)return;
        stop();setReading(null);setChecking(false);
        setError(e.code===1?'แตะเพื่อตรวจตำแหน่ง · กรุณาอนุญาต GPS':'ตรวจตำแหน่งไม่สำเร็จ · แตะเพื่อลองใหม่');
      },{enableHighAccuracy:true,maximumAge:0,timeout:18000});
    };
    const startIfGranted=async()=>{
      if(!visible()||watch!==null)return;
      const ticket=generation;
      let permission:PermissionState|undefined;
      try{permission=(await navigator.permissions?.query({name:'geolocation'}))?.state;}catch{/* No reliable permission API: wait for a user action. */}
      if(!visible()||ticket!==generation||watch!==null)return;
      if(permission==='granted')startWatch();
      // Never initiate a permission prompt on app launch or resume.
    };
    requestRef.current=()=>{if(!visible())return;stop();setReading(null);startWatch();};
    const suspend=()=>{stop();setReading(null);setChecking(false);};
    const visibility=()=>{if(document.visibilityState==='visible')void startIfGranted();else suspend();};
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',suspend);window.addEventListener('pageshow',visibility);
    void startIfGranted();
    return()=>{disposed=true;stop();requestRef.current=()=>{};document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',suspend);window.removeEventListener('pageshow',visibility);};
  },[enabled]);
  return {reading,error,checking,request:()=>requestRef.current()};
}
export function readLocation():Promise<GeoReading>{
  return new Promise((resolve,reject)=>{
    if(!navigator.geolocation){reject(new Error('อุปกรณ์นี้ไม่รองรับ GPS'));return;}
    navigator.geolocation.getCurrentPosition(p=>resolve({latitude:p.coords.latitude,longitude:p.coords.longitude,accuracyMeters:p.coords.accuracy}),e=>reject(new Error(e.code===1?'กรุณาอนุญาตตำแหน่งในเบราว์เซอร์':'ตรวจตำแหน่งไม่สำเร็จ กรุณาลองใหม่')),{enableHighAccuracy:true,maximumAge:0,timeout:18000});
  });
}
export async function punch(uid:string,checkout:boolean,sites:LiveSite[],fieldWorker:boolean,onProgress:(message:string)=>void=()=>{}){
  const eligible=sites.filter(s=>s.enabled&&(!checkout||!fieldWorker||s.kind==='site'));
  if(!eligible.length)throw new Error('ยังไม่มีพื้นที่ตอกบัตรที่เปิดใช้งาน กรุณาติดต่อแอดมิน');
  const cached=foregroundFix;
  const age=cached?Date.now()-cached.at:Infinity;
  const usable=cached&&document.visibilityState==='visible'&&age>=0&&age<=5000&&validateCheckIn(cached.reading,eligible).status==='allowed';
  const geo=usable?cached.reading:await readLocation();
  const decision=validateCheckIn(geo,eligible);
  if(decision.status!=='allowed'||!decision.site)throw new Error(decision.note);
  const siteId=decision.site.id;
  const point=new GeoPoint(geo.latitude,geo.longitude);
  const today=toThaiDate(new Date());
  onProgress('กำลังบันทึกเวลา');
  const result=await runTransaction(db,async tx=>{
    const stateRef=doc(db,'attendanceState',uid);
    const current=await tx.get(stateRef);
    const state=current.data() as State|undefined;
    if(checkout){
      if(!state?.open)throw new Error('ไม่มีรายการเข้างานที่รอตอกออก');
      const recordRef=doc(db,'attendance',uid,'days',state.date);
      const old=await tx.get(recordRef);
      if(!old.exists()||old.data().checkOut!==null)throw new Error('รายการนี้ตอกออกแล้ว');
      tx.update(recordRef,{checkOut:serverTimestamp(),outPoint:point,outAccuracy:geo.accuracyMeters,outSiteId:siteId});
      tx.set(stateRef,{date:state.date,open:false});
      return {siteId,date:state.date,open:false};
    }else{
      if(state?.open)throw new Error('กรุณาตอกออกจากรายการเดิมก่อน');
      const recordRef=doc(db,'attendance',uid,'days',today);
      const old=await tx.get(recordRef);
      if(old.exists())throw new Error('วันนี้มีรายการตอกบัตรแล้ว');
      tx.set(recordRef,{checkIn:serverTimestamp(),checkOut:null,inPoint:point,inAccuracy:geo.accuracyMeters,inSiteId:siteId});
      tx.set(stateRef,{date:today,open:true});
      return {siteId,date:today,open:true};
    }
  });
  return result;
}

/** Only an empty timestamp may be filled; never impersonate a GPS punch. */
export async function saveBackfill(uid:string,date:string,field:BackfillField,clock:string,nextDay=false){
  const instant=bangkokInstant(date,clock,field==='checkOut'&&nextDay);
  if(instant>Date.now())throw new Error('ไม่สามารถกรอกเวลาในอนาคต');
  const value=Timestamp.fromMillis(instant);
  const today=toThaiDate(new Date());
  await runTransaction(db,async tx=>{
    const ref=doc(db,'attendance',uid,'days',date);
    const stateRef=doc(db,'attendanceState',uid);
    const row=await tx.get(ref);
    const current=await tx.get(stateRef);
    const old=row.data() as PunchData|undefined;
    const state=current.data() as State|undefined;
    if(old?.[field])throw new Error('ช่องเวลานี้มีข้อมูลแล้ว ไม่สามารถแก้ไขได้');
    const other=field==='checkIn'?old?.checkOut:old?.checkIn;
    if(other&&(field==='checkIn'?instant>other.toMillis():instant<other.toMillis()))throw new Error('เวลาออกงานต้องไม่ก่อนเวลาเข้างาน');
    const opensToday=field==='checkIn'&&date===today&&!old?.checkOut;
    if(opensToday&&state?.open)throw new Error('กรุณาบันทึกเวลาออกของรายการเดิมก่อน');
    const patch=field==='checkIn'?{checkIn:value,manualIn:true,manualInAt:serverTimestamp()}:{checkOut:value,manualOut:true,manualOutAt:serverTimestamp()};
    if(row.exists())tx.update(ref,patch);
    else tx.set(ref,{checkIn:null,checkOut:null,...patch});
    if(opensToday)tx.set(stateRef,{date,open:true});
    if(field==='checkOut'&&state?.open&&state.date===date)tx.set(stateRef,{date,open:false});
  });
}
