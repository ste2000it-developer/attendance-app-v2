import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {auth} from './firebase';
import {db} from './liveAccount';
import {decodeRecord} from './liveAttendance';
import {canApproveTime,sameReviewTime} from './domain/bulkTimeReview';
import type {AttendanceRecord} from './domain/attendanceRules';
export type BulkReviewResult={approved:number;already:number;changed:number;failed:number};
export async function approveTimeRecords(rows:AttendanceRecord[]):Promise<BulkReviewResult>{
 const uid=auth.currentUser?.uid;
 if(!uid)throw Error('กรุณาเข้าสู่ระบบใหม่');
 const result:BulkReviewResult={approved:0,already:0,changed:0,failed:0};
 let cursor=0;
 // Small independent transactions avoid batch rule access limits and never
 // approve time values that changed after the confirmation was opened.
 const worker=async()=>{
  while(cursor<rows.length){
   const row=rows[cursor++];
   try{
    const outcome=await runTransaction(db,async tx=>{
     if(auth.currentUser?.uid!==uid)throw Error('บัญชีเปลี่ยน');
     const ref=doc(db,'attendance',row.employeeId,'days',row.date);
     const snap=await tx.get(ref);
     const current=snap.exists()?decodeRecord(row.employeeId,row.date,snap.data() as Parameters<typeof decodeRecord>[2]):null;
     if(!current||!sameReviewTime(current,row))return 'changed' as const;
     if(current.hrReviewed)return 'already' as const;
     if(!canApproveTime(current))return 'changed' as const;
     tx.update(ref,{hrReviewed:true,hrReviewedBy:uid,hrReviewedAt:serverTimestamp()});
     return 'approved' as const;
    });
    result[outcome]++;
   }catch{result.failed++;}
  }
 };
 await Promise.all(Array.from({length:Math.min(4,rows.length)},worker));
 return result;
}
