import {collection,doc,runTransaction,serverTimestamp,Timestamp,onSnapshot,query,orderBy,deleteField} from 'firebase/firestore';
import {useEffect,useState} from 'react';
import {auth} from './firebase';
import {db} from './liveAccount';
import {decodeRecord} from './liveAttendance';
import {prepareAttendanceCorrection,prepareAttendanceAddition,prepareAttendanceRemoval,hrAttendanceStateAction,toThaiDate,type AttendanceRecord,type BackfillField} from './domain/attendanceRules';

export type CorrectionEntry={id:string;beforeIn:string|null;beforeOut:string|null;afterIn:string|null;afterOut:string|null;actorEmail:string;actorUid:string;changedAt:string;reason:string};
const instant=(v:unknown):string|null=>v instanceof Timestamp?v.toDate().toISOString():null;
export async function saveAttendanceCorrection(uid:string,date:string,expected:AttendanceRecord|null,inClock:string,outDate:string,outClock:string,reason:string,mode:'add'|'edit'|'remove'='edit',fields:readonly BackfillField[]=[]){
  const actor=auth.currentUser;
  if(!actor?.email)throw new Error('กรุณาเข้าสู่ระบบใหม่');
  const rowRef=doc(db,'attendance',uid,'days',date);
  const stateRef=doc(db,'attendanceState',uid);
  const auditRef=doc(collection(rowRef,'corrections'));
  await runTransaction(db,async tx=>{
    const [snap,stateSnap]=await Promise.all([tx.get(rowRef),tx.get(stateRef)]);
    const old=snap.exists()?decodeRecord(uid,date,snap.data() as Parameters<typeof decodeRecord>[2]):null;
    if((old?.checkIn??null)!==(expected?.checkIn??null)||(old?.checkOut??null)!==(expected?.checkOut??null))
      throw new Error('เวลาถูกเปลี่ยนจากอุปกรณ์อื่น กรุณาปิดและเปิดแก้ไขใหม่');
    if(auth.currentUser?.uid!==actor.uid)throw new Error('บัญชีเปลี่ยน กรุณาเข้าสู่ระบบใหม่');
    const today=toThaiDate(Date.now());
    const state=stateSnap.data() as {open?:boolean;date?:string}|undefined;
    const c=mode==='remove'?prepareAttendanceRemoval(date,old,fields,reason):(mode==='add'?prepareAttendanceAddition:prepareAttendanceCorrection)(date,old,inClock,outDate,outClock,reason);
    const stateAction=hrAttendanceStateAction(date,today,state,c,mode==='remove');
    const raw=snap.data();
    // Reuse unchanged Timestamp objects rather than rounding server nanoseconds.
    const checkIn=c.changedIn?(c.checkIn?Timestamp.fromDate(new Date(c.checkIn)):null):raw?.checkIn??null;
    const checkOut=c.changedOut?(c.checkOut?Timestamp.fromDate(new Date(c.checkOut)):null):raw?.checkOut??null;
    // A completely cleared day is hidden from reports, but its audit flags
    // remain on the raw document for subsequent additions.
    const patch={checkIn,checkOut,hrCorrectedIn:raw?.hrCorrectedIn===true||c.changedIn,hrCorrectedOut:raw?.hrCorrectedOut===true||c.changedOut,hrReviewed:!!checkIn&&!!checkOut,hrReviewedAt:serverTimestamp(),hrReviewedBy:actor.uid,correctionId:auditRef.id,
      ...(mode==='remove'&&c.changedIn?{manualIn:deleteField(),manualInAt:deleteField(),lateExemptionReason:deleteField(),lateExemptedAt:deleteField(),lateExemptedBy:deleteField()}:{}),
      ...(mode==='remove'&&c.changedOut?{manualOut:deleteField(),manualOutAt:deleteField()}:{}),
    };
    tx.set(auditRef,{beforeIn:raw?.checkIn??null,beforeOut:raw?.checkOut??null,afterIn:checkIn,afterOut:checkOut,actorUid:actor.uid,actorEmail:actor.email,reason:c.reason,changedAt:serverTimestamp()});
    if(snap.exists())tx.update(rowRef,patch);else tx.set(rowRef,patch);
    if(stateAction==='open')tx.set(stateRef,{date,open:true});
    if(stateAction==='close')tx.update(stateRef,{open:false});
  });
}
export function useCorrectionHistory(uid:string,date:string,enabled:boolean){
  const key=uid+':'+date;
  const [state,setState]=useState<{key:string;rows:CorrectionEntry[];ready:boolean;error:string}>({key:'',rows:[],ready:false,error:''});
  useEffect(()=>{
    if(!enabled)return;
    return onSnapshot(query(collection(db,'attendance',uid,'days',date,'corrections'),orderBy('changedAt','desc')),{includeMetadataChanges:true},snap=>{
      if(snap.metadata.hasPendingWrites||snap.metadata.fromCache)return;
      setState({key,rows:snap.docs.flatMap(d=>{const a=d.data(),afterIn=instant(a.afterIn),afterOut=instant(a.afterOut),changedAt=instant(a.changedAt);
        return changedAt&&(afterIn||afterOut||instant(a.beforeIn)||instant(a.beforeOut))?[{id:d.id,beforeIn:instant(a.beforeIn),beforeOut:instant(a.beforeOut),afterIn,afterOut,changedAt,actorUid:String(a.actorUid??''),actorEmail:String(a.actorEmail??''),reason:String(a.reason??'')}]:[];
      }),ready:true,error:''});
    },()=>setState({key,rows:[],ready:false,error:'โหลดประวัติการแก้ไขไม่สำเร็จ'}));
  },[uid,date,key,enabled]);
  return state.key===key?state:{key,rows:[],ready:false,error:''};
}
