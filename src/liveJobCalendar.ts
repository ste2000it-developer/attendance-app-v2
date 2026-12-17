import {useEffect, useState} from 'react';
import {collection, doc, onSnapshot, query, runTransaction, serverTimestamp, Timestamp, where} from 'firebase/firestore';
import {auth} from './firebase';
import {db} from './liveAccount';
import {JOB_DAY_MS, MAX_JOB_DAYS, monthRange, overlaps, validateJob} from './domain/jobCalendar';
import type {CalendarJob, JobDraft} from './domain/jobCalendar';

type JobList = {key:string; rows:CalendarJob[]; ready:boolean; confirmed:boolean; error:string};
const empty = (key:string):JobList => ({key,rows:[],ready:false,confirmed:false,error:''});
const revision = (stamp:Timestamp) => stamp.seconds + ':' + stamp.nanoseconds;
export function useJobCalendar(enabled:boolean, month:string, retry:number) {
  const key = month + ':' + retry;
  const [state,setState] = useState<JobList>(()=>empty(key));
  useEffect(()=>{
    setState(empty(key));
    if(!enabled) return;
    const {from,until}=monthRange(month);
    // The duration is bounded by rules: a job starting earlier cannot overlap this month.
    // Both filters use the same field, so no custom composite index is needed.
    const source=query(collection(db,'companyJobs'),
      where('startsAt','>=',Timestamp.fromMillis(from-MAX_JOB_DAYS*JOB_DAY_MS)),
      where('startsAt','<',Timestamp.fromMillis(until)));
    return onSnapshot(source,{includeMetadataChanges:true},snap=>{
      if(snap.metadata.hasPendingWrites) return;
      const rows = snap.docs.map(d=>{
        const {title,project,location,details,startsAt,endsAt,status,updatedAt}=d.data();
        return {id:d.id,title,project,location,details,startsAt:startsAt.toMillis(),endsAt:endsAt.toMillis(),status,revision:revision(updatedAt)} as CalendarJob;
      }).filter(j=>overlaps(j,from,until)).sort((a,b)=>a.startsAt-b.startsAt||a.title.localeCompare(b.title,'th')||a.id.localeCompare(b.id));
      setState({key,rows,ready:true,confirmed:!snap.metadata.fromCache,error:''});
    },()=>setState({...empty(key),ready:true,error:'โหลดปฏิทินงานไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตและสิทธิ์แล้วลองใหม่'}));
  },[enabled,key,month]);
  return state.key===key?state:empty(key);
}
function actor(){
  const uid=auth.currentUser?.uid;
  if(!uid)throw new Error('กรุณาเข้าสู่ระบบใหม่');
  return uid;
}
export async function saveCompanyJob(draft:JobDraft, existing?:CalendarJob) {
  const user=actor();
  const job=validateJob(draft);
  if(job.status==='cancelled')throw new Error('กรุณาใช้ปุ่มยกเลิกงาน');
  const ref=existing?doc(db,'companyJobs',existing.id):doc(collection(db,'companyJobs'));
  const fields={...job,startsAt:Timestamp.fromMillis(job.startsAt),endsAt:Timestamp.fromMillis(job.endsAt),updatedAt:serverTimestamp(),updatedBy:user};
  await runTransaction(db,async tx=>{
    if(existing){
      const current=await tx.get(ref);
      if(!current.exists()||current.data().status==='cancelled'||revision(current.data().updatedAt)!==existing.revision)
        throw new Error('งานนี้มีการเปลี่ยนแปลงแล้ว กรุณาปิดหน้าต่างแล้วเปิดงานใหม่');
      tx.update(ref,fields);
    }else{
      tx.set(ref,{...fields,status:'unassigned',createdAt:serverTimestamp(),createdBy:user});
    }
  });
}
export async function cancelCompanyJob(existing:CalendarJob) {
  const user=actor();
  const ref=doc(db,'companyJobs',existing.id);
  await runTransaction(db,async tx=>{
    const current=await tx.get(ref);
    if(!current.exists()||current.data().status==='cancelled'||revision(current.data().updatedAt)!==existing.revision)
      throw new Error('งานนี้มีการเปลี่ยนแปลงแล้ว กรุณาปิดหน้าต่างแล้วเปิดงานใหม่');
    tx.update(ref,{status:'cancelled',updatedAt:serverTimestamp(),updatedBy:user});
  });
}
