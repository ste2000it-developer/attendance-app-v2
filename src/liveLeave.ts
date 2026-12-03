import { useEffect, useState } from 'react';
import { addDoc, collection, doc, getDoc, onSnapshot, query, runTransaction, serverTimestamp, Timestamp, where } from 'firebase/firestore';
import { db } from './liveAccount';
import { bangkokInstant, leaveDays, type LeaveRequest, type EmployeeWorkPattern } from './domain/attendanceRules';

export type StoredLeave=LeaveRequest & {id:string; reviewedAt?:string};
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
export async function submitLeave(uid:string,request:Omit<LeaveRequest,'employeeId'|'status'>){
  const start=bangkokInstant(request.startDate,'00:00'),end=bangkokInstant(request.endDate,'00:00');
  if(end<start|| (request.portion!=='full'&&start!==end))throw new Error('ช่วงวันที่ลาไม่ถูกต้อง');
  await addDoc(collection(db,'leaveRequests'),{...request,reason:request.reason??'',employeeId:uid,status:'pending',startAt:Timestamp.fromMillis(start),endAt:Timestamp.fromMillis(end),createdAt:serverTimestamp()});
}
export async function reviewLeave(id:string,uid:string,status:'approved'|'rejected'){
  await runTransaction(db,async tx=>{
    const ref=doc(db,'leaveRequests',id);const row=await tx.get(ref);
    if(!row.exists()||row.data().status!=='pending')throw new Error('คำขอนี้ได้รับการพิจารณาแล้ว');
    tx.update(ref,{status,reviewedAt:serverTimestamp(),reviewedBy:uid});
  });
}
export async function countLeaveForExport(request:LeaveRequest,pattern:EmployeeWorkPattern){
  const from=Number(request.startDate.slice(0,4)),to=Number(request.endDate.slice(0,4));
  if(!Number.isInteger(from)||!Number.isInteger(to)||to<from||to-from>10)throw new Error('ช่วงวันที่ลาไม่ถูกต้อง');
  const holidays=new Set<string>();let complete=true;
  for(let year=from;year<=to;year++){
    const snap=await getDoc(doc(db,'companyHolidays',String(year)));
    if(!snap.exists()){complete=false;continue;}
    for(const date of (snap.data().dates as string[]))holidays.add(date);
  }
  return {days:leaveDays(request,pattern,holidays),complete};
}
