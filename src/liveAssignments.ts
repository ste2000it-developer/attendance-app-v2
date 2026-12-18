import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
import { db } from './liveAccount';
import { parseDate } from './domain/attendanceRules';

export type Assignment={id:string;jobId?:string;employeeId:string;date:string;title:string;details:string;status:'assigned'|'cancelled'};
export function useAssignments(enabled:boolean,uid?:string,date?:string){
  const [rows,setRows]=useState<Assignment[]>([]);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    setRows([]);setReady(false);setError('');
    if(!enabled)return;
    const base=collection(db,'assignments');
    const source=uid?query(base,where('employeeId','==',uid)):date?query(base,where('date','==',date)):base;
    return onSnapshot(source,{includeMetadataChanges:true},snap=>{
      setRows(snap.docs.filter(d=>!d.metadata.hasPendingWrites).map(d=>({...d.data(),id:d.id} as Assignment)).filter(r=>!date||r.date===date).sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title,'th')));
      setReady(true);setError('');
    },()=>{setReady(true);setError('ไม่สามารถโหลดงานได้ กรุณาตรวจสอบสิทธิ์และการเชื่อมต่อ');});
  },[enabled,uid,date]);
  return {rows,ready,error};
}
export async function saveAssignment(adminUid:string,employeeId:string,date:string,title:string,details:string,id?:string){
  parseDate(date);
  title=title.trim();details=details.trim();
  if(!employeeId||!title||title.length>150||details.length>2000)throw new Error('กรุณากรอกพนักงาน ชื่องาน และรายละเอียดให้ถูกต้อง');
  const row=id?doc(db,'assignments',id):doc(collection(db,'assignments'));
  await runTransaction(db,async tx=>{
    if(id){
      const old=await tx.get(row);
      if(!old.exists()||old.data().status!=='assigned')throw new Error('ไม่พบงานที่เปิดใช้งาน');
      if(old.data().employeeId!==employeeId)throw new Error('ไม่สามารถเปลี่ยนผู้รับงานเดิม กรุณายกเลิกและสร้างใหม่');
      tx.update(row,{date,title,details,updatedAt:serverTimestamp(),updatedBy:adminUid});
    }else tx.set(row,{employeeId,date,title,details,status:'assigned',createdAt:serverTimestamp(),createdBy:adminUid,updatedAt:serverTimestamp(),updatedBy:adminUid});
  });
}
export async function cancelAssignment(adminUid:string,id:string){
  await runTransaction(db,async tx=>{
    const row=doc(db,'assignments',id);const old=await tx.get(row);
    if(!old.exists()||old.data().status!=='assigned')throw new Error('งานนี้ถูกยกเลิกแล้ว');
    tx.update(row,{status:'cancelled',updatedAt:serverTimestamp(),updatedBy:adminUid});
  });
}
