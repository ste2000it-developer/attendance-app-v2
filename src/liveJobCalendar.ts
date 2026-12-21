import {useEffect, useState} from 'react';
import {collection, onSnapshot, query, Timestamp, where} from 'firebase/firestore';
import {auth,firebaseApp} from './firebase';
import {getFunctions,httpsCallable} from 'firebase/functions';
import {db} from './liveAccount';
import {JOB_DAY_MS, MAX_JOB_DAYS, calendarDays, jobInstant, overlaps, validateJob, normalizeJobColor} from './domain/jobCalendar';
import type {CalendarJob, JobDraft} from './domain/jobCalendar';
import type {DayOverview} from './domain/engineerDay';

export const jobAction=httpsCallable(getFunctions(firebaseApp,'asia-southeast1'),'manageCompanyJobs',{timeout:95000});
type JobList = {key:string; rows:CalendarJob[]; ready:boolean; confirmed:boolean; error:string};
const empty = (key:string):JobList => ({key,rows:[],ready:false,confirmed:false,error:''});
const revision = (stamp:Timestamp) => stamp.seconds + ':' + stamp.nanoseconds;
export function useJobCalendar(enabled:boolean, month:string, retry:number) {
  const key = month + ':' + retry;
  const [state,setState] = useState<JobList>(()=>empty(key));
  useEffect(()=>{
    setState(empty(key));
    if(!enabled) return;
    const cells=calendarDays(month);
    const from=jobInstant(cells[0]),until=jobInstant(cells[cells.length-1])+JOB_DAY_MS;
    // The duration is bounded by rules: a job starting earlier cannot overlap this month.
    // Both filters use the same field, so no custom composite index is needed.
    const source=query(collection(db,'companyJobs'),
      where('startsAt','>=',Timestamp.fromMillis(from-MAX_JOB_DAYS*JOB_DAY_MS)),
      where('startsAt','<',Timestamp.fromMillis(until)));
    return onSnapshot(source,{includeMetadataChanges:true},snap=>{
      if(snap.metadata.hasPendingWrites) return;
      const rows = snap.docs.map(d=>{
        const {title,project,location,details,startsAt,endsAt,status,updatedAt,color,holiday}=d.data();
        return {id:d.id,title,project,location,details,startsAt:startsAt.toMillis(),endsAt:endsAt.toMillis(),status,holiday:holiday===true,color:normalizeJobColor(color),revision:revision(updatedAt)} as CalendarJob;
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
export async function saveColoredJob(input:Record<string,unknown>){
 const holidayWrite=(input.fields as JobDraft)?.holiday!==undefined;
 try{return await jobAction(holidayWrite?{...input,op:input.op+'Holiday'}:input);}
 catch(e){
  if(e&&typeof e==='object'&&'code' in e&&e.code==='functions/invalid-argument'&&'message' in e&&e.message==='ข้อมูลคำขอไม่ถูกต้อง')
   throw new Error(holidayWrite?'ยังไม่บันทึก กรุณาอัปเดตระบบวันหยุดบน Firebase ก่อน':'เซิร์ฟเวอร์ยังไม่รองรับการบันทึกสี กรุณาให้ Dev อัปเดตระบบก่อนบันทึกใหม่');
  throw e;
 }
}
export async function saveCompanyJob(draft:JobDraft, existing?:CalendarJob) {
  actor();
  const job=validateJob(draft);
  if(job.status==='cancelled')throw new Error('กรุณาใช้ปุ่มยกเลิกงาน');
  if(existing){await saveColoredJob({op:'editColor',jobId:existing.id,revision:existing.revision,fields:existing.holiday&&!job.holiday?{...job,holiday:false}:job});return;}
  await saveColoredJob({op:'createWithTeamColor',jobId:crypto.randomUUID(),fields:{...job,status:'unassigned'},employeeIds:[],acknowledge:false});
}
export async function cancelCompanyJob(existing:CalendarJob) {
  actor();
  await jobAction({op:'cancel',jobId:existing.id,revision:existing.revision});
}

/** A server-authorized daily projection. No client access to other employees'
 * private leave/user records. Refresh after job/team changes or on demand. */
export function useEngineerDay(enabled:boolean,date:string,revisionKey:string,retry:number){
 const key=date+':'+revisionKey+':'+retry;
 const [state,setState]=useState<{key:string;data:DayOverview|null;error:string}>({key:'',data:null,error:''});
 useEffect(()=>{
  if(!enabled)return;
  let stopped=false;
  setState({key,data:null,error:''});
  void jobAction({op:'dayOverview',date}).then(result=>{if(!stopped)setState({key,data:result.data as DayOverview,error:''});},()=>{if(!stopped)setState({key,data:null,error:'ไม่สามารถโหลดภาพรวมทีมได้ กรุณาตรวจสอบการเชื่อมต่อหรือการอัปเดตระบบ'});});
  return()=>{stopped=true;};
 },[enabled,date,key]);
 return enabled&&state.key===key?state:{key,data:null,error:''};
}
