import { collection, doc, documentId, GeoPoint, getDocFromCache, getDocFromServer, onSnapshot, query, runTransaction, serverTimestamp, Timestamp, where } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { db } from './liveAccount';
import { bangkokInstant, toThaiDate, validateCheckIn, validateCheckOut, type BackfillField, type GeoReading, type Worksite, type AttendanceRecord } from './domain/attendanceRules';

export type LiveSite=Worksite & {kind:'office'|'site'};
type SiteData={name:string;point:GeoPoint;radiusMeters:number;enabled:boolean;kind:'office'|'site'};
type PunchData={checkIn:Timestamp|null;checkOut:Timestamp|null;inSiteId?:string;outSiteId?:string|null;manualIn?:boolean;manualOut?:boolean;hrReviewed?:boolean;hrCorrectedIn?:boolean;hrCorrectedOut?:boolean;lateExemptionReason?:string;correctionId?:string};
type State={date:string;open:boolean};
export type CommittedPunch={siteId:string|null;date:string;open:boolean;record:AttendanceRecord|null};
export function decodeRecord(uid:string,date:string,v:PunchData):AttendanceRecord|null{
  if(!v.checkIn?.toDate&&!v.checkOut?.toDate)return null;
  return {id:date,employeeId:uid,date,checkIn:v.checkIn?.toDate().toISOString()??null,checkOut:v.checkOut?.toDate().toISOString()??null,checkInSiteId:v.checkIn?v.inSiteId:undefined,checkOutSiteId:v.checkOut?v.outSiteId:undefined,manualIn:!!v.checkIn&&v.manualIn===true,manualOut:!!v.checkOut&&v.manualOut===true,hrReviewed:v.hrReviewed===true,hrCorrectedIn:v.hrCorrectedIn===true,hrCorrectedOut:v.hrCorrectedOut===true,lateExemptionReason:v.checkIn?v.lateExemptionReason:undefined};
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
export function useAttendance(uid:string|undefined,today:string=toThaiDate(new Date()),history=true){
  const [records,setRecords]=useState<AttendanceRecord[]>([]);
  const [state,setState]=useState<State|null>(null);
  const [stateOwner,setStateOwner]=useState<string|undefined>(undefined);
  const [loadedKey,setLoadedKey]=useState('');
  const [stateError,setStateError]=useState('');
  const [recordError,setRecordError]=useState('');
  const stateReady=!!uid&&stateOwner===uid;
  // Keep the just-closed shift subscribed even when its start date is yesterday.
  const lastDate=stateReady?state?.date:undefined;
  const dates=lastDate&&lastDate!==today?[today,lastDate]:[today];
  const recordKey=uid?uid+':'+(history?'history':dates.join(',')):'';
  useEffect(()=>{
    setState(null);setStateOwner(undefined);setStateError('');
    if(!uid)return;
    return onSnapshot(doc(db,'attendanceState',uid),{includeMetadataChanges:true},snap=>{
      if(snap.metadata.hasPendingWrites||snap.metadata.fromCache)return;
      setState(snap.exists()?snap.data() as State:null);setStateOwner(uid);setStateError('');
    },()=>setStateError('ไม่สามารถโหลดสถานะการตอกบัตรได้ กรุณาตรวจสอบอินเทอร์เน็ตและสิทธิ์'));
  },[uid]);
  useEffect(()=>{
    setLoadedKey('');setRecordError('');
    if(!uid){setRecords([]);return;}
    const all=collection(db,'attendance',uid,'days');
    const source=history?all:query(all,where(documentId(),'in',dates));
    return onSnapshot(source,{includeMetadataChanges:true},snap=>{
      if(snap.metadata.hasPendingWrites||snap.metadata.fromCache)return;
      setRecords(snap.docs.flatMap(d=>{const row=decodeRecord(uid,d.id,d.data() as PunchData);return row?[row]:[];}));
      setLoadedKey(recordKey);setRecordError('');
    },()=>setRecordError('ไม่สามารถโหลดข้อมูลเวลาได้ กรุณาตรวจสอบอินเทอร์เน็ตและสิทธิ์'));
    // recordKey encodes the UID and requested dates (or full history).
  },[recordKey]);
  const confirmPunch=(result:CommittedPunch)=>{
    if(!uid)return;
    setState({date:result.date,open:result.open});setStateOwner(uid);
    // The transaction has committed and the returned record contains resolved
    // server timestamps. Merge immediately; the listener remains authoritative.
    if(result.record){
      const row=result.record;
      setRecords(current=>[...current.filter(r=>r.employeeId===uid&&r.date!==row.date),row]);
    }
  };
  return {records,state:stateReady?state:null,ready:stateReady&&loadedKey===recordKey,error:stateError||recordError,confirmPunch};
}
// Position is held in memory only while the employee app is visible.
// A fresh accurate fix can be reused for the actual punch, never logged continuously.
let foregroundFix:{reading:GeoReading;at:number}|null=null;
export function useForegroundLocation(enabled:boolean){
  const [reading,setReading]=useState<GeoReading|null>(null);
  const [error,setError]=useState('');
  const [checking,setChecking]=useState(enabled);
  const [permissionState,setPermissionState]=useState<PermissionState|'unknown'|'not-checked'>('not-checked');
  const [automaticState,setAutomaticState]=useState('not-started');
  const [lastRequest,setLastRequest]=useState<'none'|'automatic'|'manual'|'punch'>('none');
  const [lastResult,setLastResult]=useState('none');
  const requestRef=useRef<()=>void>(()=>{});
  const publishFixRef=useRef<(reading:GeoReading,at:number)=>void>(()=>{});
  useEffect(()=>{
    setReading(null);setError('');setChecking(enabled);
    setPermissionState('not-checked');setAutomaticState('not-started');setLastRequest('none');setLastResult('none');
    if(!enabled)return;
    if(!navigator.geolocation){setError('อุปกรณ์ไม่รองรับ GPS');setChecking(false);setAutomaticState('unsupported');return;}
    let watch:number|null=null,disposed=false,generation=0,attempted=false,permissionBlocked=false;
    let retryTimer=0,firstFixTimer=0,retries=0,lastHeartbeat=Date.now(),permissionStatus:PermissionStatus|undefined;
    let permissionPending=false,blurredWithFix=false,lastAmbiguousAttempt=0,ambiguousPending=false;
    const stop=()=>{generation++;window.clearTimeout(firstFixTimer);window.clearTimeout(retryTimer);if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null;foregroundFix=null;};
    // Retry a stalled provider once, only after a fresh permission check.
    // Never retry permission denial or request location in the background.
    const retry=()=>{
      if(!visible()||permissionBlocked||retries>=1)return;
      retries++;retryTimer=window.setTimeout(()=>{attempted=false;void startAutomatically();},1000);
    };
    const visible=()=>!disposed&&document.visibilityState==='visible';
    const deniedMessage='กรุณาอนุญาต GPS ในการตั้งค่าอุปกรณ์';
    const startWatch=(source:'automatic'|'manual',confirmedGrant=false)=>{
      if(!visible()||watch!==null)return;
      const ticket=++generation;
      setError('');setChecking(true);setLastRequest(source);setLastResult('waiting');
      try{
        watch=navigator.geolocation.watchPosition(p=>{
          if(!visible()||ticket!==generation)return;
          window.clearTimeout(firstFixTimer);
          permissionBlocked=false;ambiguousPending=false;
          foregroundFix={reading:{latitude:p.coords.latitude,longitude:p.coords.longitude,accuracyMeters:p.coords.accuracy},at:p.timestamp};
          setReading(foregroundFix.reading);setError('');setChecking(false);setLastResult('position-received');
        },e=>{
          if(!visible()||ticket!==generation)return;
          stop();setReading(null);setChecking(false);
          ambiguousPending=false;
          if(e.code===1)permissionBlocked=true;
          setLastResult('error-'+e.code);
          setError(e.code===1?deniedMessage:'ตรวจตำแหน่งไม่สำเร็จ · แตะเพื่อลองใหม่');
          if(e.code!==1&&source==='automatic'&&confirmedGrant)retry();
        },{enableHighAccuracy:true,maximumAge:0,timeout:18000});
        // WebKit may fail to deliver even its timeout callback on resume.
        firstFixTimer=window.setTimeout(()=>{
          if(!visible()||ticket!==generation||foregroundFix)return;
          stop();setReading(null);setChecking(false);setLastResult('first-fix-timeout');
          setError('ตรวจตำแหน่งไม่สำเร็จ · แตะเพื่อลองใหม่');
          ambiguousPending=false;
          if(source==='automatic'&&confirmedGrant)retry();
        },20000);
      }catch{
        ambiguousPending=false;setLastResult('exception');stop();setReading(null);setChecking(false);setError('ตรวจตำแหน่งไม่สำเร็จ · แตะเพื่อลองใหม่');
      }
    };
    const startAutomatically=async()=>{
      if(!visible()||watch!==null||attempted||permissionPending)return;
      attempted=true;setChecking(true);setError('');
      const ticket=generation;
      // Let React StrictMode cancel its initial effect before a permission prompt.
      await Promise.resolve();
      if(!visible()||ticket!==generation)return;
      let permission:PermissionState|undefined;
      // A prompt/unknown state does not reliably indicate whether an installed iOS app has usable access.
      permissionPending=true;
      let timeout=0;
      try{
        if(navigator.permissions?.query){
          permission=await Promise.race([
            navigator.permissions.query({name:'geolocation'}).then(p=>{
              if(visible()&&ticket===generation){
                if(permissionStatus)permissionStatus.removeEventListener?.('change',permissionChanged);
                permissionStatus=p;
                permissionStatus.addEventListener?.('change',permissionChanged);
              }
              return p.state;
            }),
            new Promise<undefined>(resolve=>{timeout=window.setTimeout(()=>resolve(undefined),800);})
          ]);
        }
      }catch{/* Try one real foreground request when the permissions API is unavailable. */}
      finally{window.clearTimeout(timeout);permissionPending=false;}
      if(!visible()||ticket!==generation||watch!==null){
        if(visible()&&!attempted)void startAutomatically();
        return;
      }
      setPermissionState(permission??'unknown');
      if(permission==='granted')permissionBlocked=false;
      if(permission==='denied'||permissionBlocked){
        permissionBlocked=true;setAutomaticState('blocked');setChecking(false);setError(deniedMessage);return;
      }
      if(permission==='granted'){setAutomaticState('started');startWatch('automatic',true);return;}
      // Always attempt GPS on foreground entry, even if WebKit reports prompt
      // or unknown. The OS may ask for permission; don't loop if its prompt
      // temporarily interrupts the foreground request.
      if(ambiguousPending&&Date.now()-lastAmbiguousAttempt<30000){
        setAutomaticState('permission-request-interrupted');setChecking(false);
        setError('แตะเพื่อตรวจตำแหน่งอีกครั้ง');return;
      }
      lastAmbiguousAttempt=Date.now();ambiguousPending=true;
      setAutomaticState('started-with-unconfirmed-permission');startWatch('automatic');
    
    };
    const permissionChanged=()=>{
      if(!visible()||!permissionStatus)return;
      const state=permissionStatus.state;
      setPermissionState(state);
      if(state==='denied'){stop();permissionBlocked=true;setReading(null);setChecking(false);setAutomaticState('blocked');setError(deniedMessage);return;}
      if(state==='granted'&&watch===null){permissionBlocked=false;attempted=false;retries=0;void startAutomatically();}
    };
    requestRef.current=()=>{if(!visible())return;stop();attempted=true;permissionBlocked=false;retries=0;ambiguousPending=false;setReading(null);startWatch('manual');};
    publishFixRef.current=(reading,at)=>{
      if(!visible()||Date.now()-at>5000||at>Date.now()||(foregroundFix&&foregroundFix.at>at))return;
      window.clearTimeout(firstFixTimer);window.clearTimeout(retryTimer);
      ambiguousPending=false;permissionBlocked=false;
      foregroundFix={reading,at};
      setReading(reading);setError('');setChecking(false);setLastRequest('punch');setLastResult('position-received');
    };
    const suspend=()=>{blurredWithFix=false;stop();attempted=false;retries=0;setReading(null);setChecking(false);};
    const resume=()=>{
      if(!visible())return;
      const now=Date.now();
      // A frozen iOS web app can resume without delivering pagehide/visibilitychange.
      // Detect the long timer gap, discard the old fix and restart once.
      if(now-lastHeartbeat>30000){suspend();}
      lastHeartbeat=now;
      void startAutomatically();
    };
    // Some standalone webviews only emit blur/focus when switching apps.
    // Refresh even after a short return, but never interrupt a pending GPS
    // permission dialog (no fix yet). Visibility/pagehide already reset the flag.
    const blur=()=>{blurredWithFix=!!foregroundFix&&watch!==null;};
    const focus=()=>{
      if(!visible())return;
      if(blurredWithFix){suspend();}
      resume();
    };
    const visibility=()=>{if(document.visibilityState==='visible'){blurredWithFix=false;resume();}else suspend();};
    const pageShow=(event:PageTransitionEvent)=>{if(event.persisted&&visible())suspend();visibility();};
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',suspend);window.addEventListener('pageshow',pageShow);
    window.addEventListener('blur',blur);window.addEventListener('focus',focus);
    const heartbeat=window.setInterval(()=>{if(visible())resume();},5000);
    void startAutomatically();
    return()=>{disposed=true;stop();window.clearInterval(heartbeat);permissionStatus?.removeEventListener?.('change',permissionChanged);requestRef.current=()=>{};publishFixRef.current=()=>{};document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',suspend);window.removeEventListener('pageshow',pageShow);window.removeEventListener('blur',blur);window.removeEventListener('focus',focus);};
  },[enabled]);
  return {reading,error,checking,request:()=>requestRef.current(),publishFix:(reading:GeoReading,at:number)=>publishFixRef.current(reading,at),permissionState,automaticState,lastRequest,lastResult};
}
export function readLocation(onLocation?:(reading:GeoReading,at:number)=>void):Promise<GeoReading>{
  return new Promise((resolve,reject)=>{
    if(!navigator.geolocation){reject(new Error('อุปกรณ์นี้ไม่รองรับ GPS'));return;}
    navigator.geolocation.getCurrentPosition(p=>{const reading={latitude:p.coords.latitude,longitude:p.coords.longitude,accuracyMeters:p.coords.accuracy};onLocation?.(reading,p.timestamp);resolve(reading);},e=>reject(new Error(e.code===1?'กรุณาอนุญาตตำแหน่งในเบราว์เซอร์':'ตรวจตำแหน่งไม่สำเร็จ กรุณาลองใหม่')),{enableHighAccuracy:true,maximumAge:0,timeout:12000});
  });
}
export async function punch(uid:string,checkout:boolean,sites:LiveSite[],_fieldWorker:boolean,onProgress:(message:string)=>void=()=>{},onLocation?:(reading:GeoReading,at:number)=>void):Promise<CommittedPunch>{
  const eligible=sites.filter(s=>s.enabled);
  if(!checkout&&!eligible.length)throw new Error('ยังไม่มีพื้นที่ตอกบัตรที่เปิดใช้งาน กรุณาติดต่อแอดมิน');
  const cached=foregroundFix;
  const age=cached?Date.now()-cached.at:Infinity;
  const usable=cached&&document.visibilityState==='visible'&&age>=0&&age<=5000&&(checkout?validateCheckOut(cached.reading).allowed:validateCheckIn(cached.reading,eligible).status==='allowed');
  const geo=usable?cached.reading:await readLocation(onLocation);
  if(usable)onLocation?.(cached.reading,cached.at);
  const decision=validateCheckIn(geo,eligible);
  if(checkout){
    const result=validateCheckOut(geo);
    if(!result.allowed)throw new Error(result.note);
  }else if(decision.status!=='allowed'||!decision.site)throw new Error(decision.note);
  // A site is optional on checkout. Coordinates are always recorded.
  const siteId=decision.status==='allowed'?decision.site?.id??null:null;
  const point=new GeoPoint(geo.latitude,geo.longitude);
  const today=toThaiDate(new Date());
  onProgress('กำลังบันทึกเวลา');
  const result=await runTransaction(db,async tx=>{
    const stateRef=doc(db,'attendanceState',uid);
    const todayRef=doc(db,'attendance',uid,'days',today);
    const [current,todayRow]=await Promise.all([tx.get(stateRef),checkout?Promise.resolve(null):tx.get(todayRef)]);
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
      if(!siteId)throw new Error('ต้องอยู่ในพื้นที่ตอกบัตรที่อนุญาต');
      if(state?.open)throw new Error('กรุณาตอกออกจากรายการเดิมก่อน');
      const recordRef=todayRef;
      const prior=todayRow?.data() as PunchData|undefined;
      const cleared=!!prior&&prior.checkIn===null&&prior.checkOut===null&&!!prior.correctionId&&(prior.hrCorrectedIn===true||prior.hrCorrectedOut===true);
      if(todayRow?.exists()&&!cleared)throw new Error('วันนี้มีรายการตอกบัตรแล้ว');
      const patch={checkIn:serverTimestamp(),checkOut:null,inPoint:point,inAccuracy:geo.accuracyMeters,inSiteId:siteId};
      // HR-cleared rows retain their correction history. A new GPS punch
      // may fill both-empty rows without replacing audit metadata.
      if(cleared)tx.update(recordRef,patch);else tx.set(recordRef,patch);
      tx.set(stateRef,{date:today,open:true});
      return {siteId,date:today,open:true};
    }
  });
  // Prefer the SDK's acknowledged cache (no network round trip). If that
  // snapshot has not caught up, read the exact committed day from the server.
  // Failure to reread must never turn a successful write into a failed punch.
  const recordRef=doc(db,'attendance',uid,'days',result.date);
  const resolved=(snap:Awaited<ReturnType<typeof getDocFromServer>>)=>{
    if(!snap.exists()||snap.metadata.hasPendingWrites)return null;
    const row=decodeRecord(uid,result.date,snap.data() as PunchData);
    return row&&(result.open?row.checkIn:row.checkOut)?row:null;
  };
  let record:AttendanceRecord|null=null;
  try{record=resolved(await getDocFromCache(recordRef));}catch{/* Cache not available yet. */}
  if(!record){
    onProgress('กำลังยืนยันเวลาเซิร์ฟเวอร์');
    let timer=0;
    try{
      record=await Promise.race([getDocFromServer(recordRef).then(resolved),new Promise<null>(resolve=>{timer=window.setTimeout(()=>resolve(null),3000);})]);
    }catch{/* Live listener can finish synchronization after a successful commit. */}
    finally{window.clearTimeout(timer);}
  }
  return {...result,record};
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
    if(other&&(field==='checkIn'?instant>other.toMillis():instant<other.toMillis()))throw new Error(field==='checkOut'&&!nextDay?'เวลาออกก่อนเวลาเข้า หากเลิกงานหลังเที่ยงคืนให้เลือกออกงานวันถัดไป':'เวลาออกงานต้องไม่ก่อนเวลาเข้างาน');
    const opensToday=field==='checkIn'&&date===today&&!old?.checkOut;
    if(opensToday&&state?.open)throw new Error('กรุณาบันทึกเวลาออกของรายการเดิมก่อน');
    const patch=field==='checkIn'?{checkIn:value,manualIn:true,manualInAt:serverTimestamp()}:{checkOut:value,manualOut:true,manualOutAt:serverTimestamp()};
    if(row.exists())tx.update(ref,patch);
    else tx.set(ref,{checkIn:null,checkOut:null,...patch});
    if(opensToday)tx.set(stateRef,{date,open:true});
    if(field==='checkOut'&&state?.open&&state.date===date)tx.set(stateRef,{date,open:false});
  });
}
