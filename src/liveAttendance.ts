import { collection, doc, GeoPoint, onSnapshot, runTransaction, serverTimestamp, type Timestamp } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './liveAccount';
import { toThaiDate, validateCheckIn, type GeoReading, type Worksite, type AttendanceRecord } from './domain/attendanceRules';

export type LiveSite=Worksite & {kind:'office'|'site'};
type SiteData={name:string;point:GeoPoint;radiusMeters:number;enabled:boolean;kind:'office'|'site'};
type PunchData={checkIn:Timestamp;checkOut:Timestamp|null;inSiteId:string;outSiteId?:string};
type State={date:string;open:boolean};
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
    const stop=onSnapshot(collection(db,'attendance',uid,'days'),snap=>{
      setRecords(snap.docs.filter(d=>!d.metadata.hasPendingWrites).flatMap(d=>{const v=d.data() as PunchData;if(!v.checkIn?.toDate)return [];return [{id:d.id,employeeId:uid,date:d.id,checkIn:v.checkIn.toDate().toISOString(),checkOut:v.checkOut?.toDate().toISOString()??null,checkInSiteId:v.inSiteId}];}));
      setRecordsReady(true);
    },fail);
    const stopState=onSnapshot(doc(db,'attendanceState',uid),snap=>{setState(snap.exists()?snap.data() as State:null);setStateReady(true);},fail);
    return ()=>{stop();stopState();};
  },[uid]);
  return {records,state,ready:recordsReady&&stateReady,error};
}
export function readLocation():Promise<GeoReading>{
  return new Promise((resolve,reject)=>{
    if(!navigator.geolocation){reject(new Error('อุปกรณ์นี้ไม่รองรับ GPS'));return;}
    navigator.geolocation.getCurrentPosition(p=>resolve({latitude:p.coords.latitude,longitude:p.coords.longitude,accuracyMeters:p.coords.accuracy}),e=>reject(new Error(e.code===1?'กรุณาอนุญาตตำแหน่งในเบราว์เซอร์':'ตรวจตำแหน่งไม่สำเร็จ กรุณาลองใหม่')),{enableHighAccuracy:true,maximumAge:0,timeout:18000});
  });
}
export async function punch(uid:string,checkout:boolean,sites:LiveSite[],fieldWorker:boolean){
  const eligible=sites.filter(s=>s.enabled&&(!checkout||!fieldWorker||s.kind==='site'));
  if(!eligible.length)throw new Error('ยังไม่มีพื้นที่ตอกบัตรที่เปิดใช้งาน กรุณาติดต่อแอดมิน');
  const geo=await readLocation();
  const decision=validateCheckIn(geo,eligible);
  if(decision.status!=='allowed'||!decision.site)throw new Error(decision.note);
  const siteId=decision.site.id;
  const point=new GeoPoint(geo.latitude,geo.longitude);
  const today=toThaiDate(new Date());
  await runTransaction(db,async tx=>{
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
    }else{
      if(state?.open)throw new Error('กรุณาตอกออกจากรายการเดิมก่อน');
      const recordRef=doc(db,'attendance',uid,'days',today);
      const old=await tx.get(recordRef);
      if(old.exists())throw new Error('วันนี้มีรายการตอกบัตรแล้ว');
      tx.set(recordRef,{checkIn:serverTimestamp(),checkOut:null,inPoint:point,inAccuracy:geo.accuracyMeters,inSiteId:siteId});
      tx.set(stateRef,{date:today,open:true});
    }
  });
  return siteId;
}
