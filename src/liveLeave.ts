import { useEffect, useState } from 'react';
import {holidayJobs,readHolidayJobs} from './eventHolidays';
import {resolveCompanyHolidays,type HolidayCalendarSource} from '../functions/company-holidays.mjs';
import { getDocs, collection, doc, getDoc, onSnapshot, query, runTransaction, serverTimestamp, setDoc, Timestamp, where } from 'firebase/firestore';
import { db } from './liveAccount';
import { firebaseApp } from './firebase';
import { deleteObject, getBytes, getStorage, ref, uploadBytes } from 'firebase/storage';
import { bangkokInstant, canCancelLeave, leaveDays, type LeaveRequest, type EmployeeWorkPattern } from './domain/attendanceRules';

export type StoredLeave=LeaveRequest & {id:string; reviewedAt?:string; attachmentName?:string};
const storage=getStorage(firebaseApp);
const attachmentRef=(uid:string,id:string)=>ref(storage,'leaveAttachments/'+uid+'/'+id+'/document');
export const attachmentLimitMB=10;
export const attachmentLimit=attachmentLimitMB*1024*1024;
export function attachmentType(file:File){
  const ext=file.name.split('.').pop()?.toLowerCase();
  const type=ext==='pdf'?'application/pdf':ext==='png'?'image/png':ext==='jpg'||ext==='jpeg'?'image/jpeg':'';
  if(!type||(file.type&&file.type!==type))throw new Error('รองรับเฉพาะ JPG, PNG หรือ PDF');
  if(file.size<1||file.size>attachmentLimit)throw new Error(`ไฟล์ต้องมีขนาดไม่เกิน ${attachmentLimitMB} MB และไม่เป็นไฟล์ว่าง`);
  if(file.name.length>240)throw new Error('ชื่อไฟล์ยาวเกินไป');
  return type;
}
export async function readLeaveAttachment(uid:string,id:string){
  // Keep access authenticated. Storage may return generic or missing MIME metadata.
  const buffer=await getBytes(attachmentRef(uid,id),attachmentLimit+1);
  const bytes=new Uint8Array(buffer);
  const starts=(...sig:number[])=>sig.every((v,i)=>bytes[i]===v);
  const type=starts(255,216,255)?'image/jpeg':starts(137,80,78,71,13,10,26,10)?'image/png':
    new TextDecoder().decode(bytes.subarray(0,1024)).includes('%PDF-')?'application/pdf':'';
  if(!type||bytes.length>attachmentLimit)throw new Error('รูปแบบเอกสารไม่รองรับ');
  return new Blob([buffer],{type});
}
export async function downloadLeaveAttachment(uid:string,id:string,name:string){
  const blob=await readLeaveAttachment(uid,id);
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name.replace(/[\\/]/g,'_');document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),10000);
}
export function useLiveLeaves(enabled:boolean,uid?:string){
  const [rows,setRows]=useState<StoredLeave[]>([]);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    setRows([]);setReady(false);setError('');
    if(!enabled)return;
    const ref=collection(db,'leaveRequests');
    const source=uid?query(ref,where('employeeId','==',uid)):ref;
    return onSnapshot(source,{includeMetadataChanges:true},snap=>{
      const next=snap.docs.filter(d=>!d.metadata.hasPendingWrites).map(d=>({...(d.data() as LeaveRequest),id:d.id}));
      setRows(next.sort((a,b)=>b.startDate.localeCompare(a.startDate)));setReady(true);setError('');
    },()=>{setError('ไม่สามารถโหลดคำขอลาได้ กรุณาตรวจสอบการเชื่อมต่อและสิทธิ์');setReady(true);});
  },[enabled,uid]);
  return {rows,ready,error};
}
export async function submitLeave(uid:string,request:Omit<LeaveRequest,'employeeId'|'status'>,file?:File|null){
  const start=bangkokInstant(request.startDate,'00:00'),end=bangkokInstant(request.endDate,'00:00');
  if(end<start|| (request.portion!=='full'&&start!==end))throw new Error('ช่วงวันที่ลาไม่ถูกต้อง');
  const row=doc(collection(db,'leaveRequests'));
  const object=attachmentRef(uid,row.id);
  const attachment=file?{attachmentName:file.name,attachmentType:attachmentType(file),attachmentSize:file.size}:{};
  let uploaded=false;
  try{
    if(file){await uploadBytes(object,file,{contentType:attachmentType(file),contentDisposition:'attachment'});uploaded=true;}
    await setDoc(row,{...request,...attachment,reason:request.reason??'',employeeId:uid,status:'pending',startAt:Timestamp.fromMillis(start),endAt:Timestamp.fromMillis(end),createdAt:serverTimestamp()});
  }catch(e){
    if(uploaded){
      // Never delete an attachment after an ambiguous successful submission.
      try{await deleteObject(object);}catch{/* Rules refuse deletion of linked files; orphan cleanup may require administrator. */}
    }
    throw e;
  }
}
export async function reviewLeave(id:string,uid:string,status:'approved'|'rejected'){
  await runTransaction(db,async tx=>{
    const ref=doc(db,'leaveRequests',id);const row=await tx.get(ref);
    if(!row.exists()||row.data().status!=='pending')throw new Error('คำขอนี้ได้รับการพิจารณาแล้ว');
    tx.update(ref,{status,reviewedAt:serverTimestamp(),reviewedBy:uid});
  });
}
/** Keep the original request, attachments and HR review intact. The transaction
 * records the actual previous status and refuses a duplicate cancellation. */
export async function cancelLeave(id:string,uid:string){
  await runTransaction(db,async tx=>{
    const ref=doc(db,'leaveRequests',id);const row=await tx.get(ref);
    if(!row.exists()||!canCancelLeave(row.data().status))throw new Error('ใบลานี้ไม่สามารถยกเลิกได้แล้ว กรุณาตรวจสอบสถานะล่าสุด');
    tx.update(ref,{status:'cancelled',cancelledFrom:row.data().status,cancelledAt:serverTimestamp(),cancelledBy:uid});
  });
}
export async function countLeaveForExport(request:LeaveRequest,pattern:EmployeeWorkPattern){
  if(request.status==='cancelled')return {days:0,complete:true};
  const from=Number(request.startDate.slice(0,4)),to=Number(request.endDate.slice(0,4));
  if(!Number.isInteger(from)||!Number.isInteger(to)||to<from||to-from>10)throw new Error('ช่วงวันที่ลาไม่ถูกต้อง');
  const events=readHolidayJobs(await getDocs(holidayJobs()));let complete=true;
  const calendars:HolidayCalendarSource[]=[];
  for(let year=from-1;year<=to;year++){
    const snap=await getDoc(doc(db,'companyHolidays',String(year)));
    if(!snap.exists()||!Array.isArray(snap.data().dates)){if(year>=from)complete=false;continue;}
    calendars.push(snap.data());
  }
  const holidays=new Set(resolveCompanyHolidays(calendars,events)[pattern].keys());
  return {days:leaveDays(request,pattern,holidays),complete};
}
