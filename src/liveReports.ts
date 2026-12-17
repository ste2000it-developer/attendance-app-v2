import { useEffect, useState } from 'react';
import { doc, getDocFromServer, onSnapshot } from 'firebase/firestore';
import { db } from './liveAccount';
import { decodeRecord } from './liveAttendance';
import { effectiveShift, latenessMinutes, overtimeMinutes, cycleTimecard, toThaiDate, type AttendanceRecord, type Employee, type LeaveRequest } from './domain/attendanceRules';

export function useReportHolidays(year:number,enabled=true){
  const [data,setData]=useState<Record<number,{dates:string[];synced:boolean;error:boolean}>>({});
  useEffect(()=>{
    setData({});
    if(!enabled)return;
    const stops=[year-1,year].map(y=>onSnapshot(doc(db,'companyHolidays',String(y)),snap=>{
      const dates=snap.data()?.dates;
      setData(old=>({...old,[y]:{dates:Array.isArray(dates)?dates.filter((x:unknown):x is string=>typeof x==='string'):[],synced:snap.exists()&&Array.isArray(dates),error:false}}));
    },()=>setData(old=>({...old,[y]:{dates:[],synced:false,error:true}}))));
    return ()=>stops.forEach(stop=>stop());
  },[year,enabled]);
  return {dates:new Set(Object.values(data).flatMap(d=>d.dates)),synced:new Set(Object.keys(data).map(Number).filter(y=>data[y].synced)),ready:!!data[year-1]&&!!data[year],error:Object.values(data).some(d=>d.error)};
}
/** The dashboard's exact record is displayed immediately while Firestore revalidates it. */
export function useReportDay(uid:string,date:string|undefined,initialRecord?:AttendanceRecord|null,preview=false){
  const key=date?uid+':'+date:'';
  const seeded=!!date&&(initialRecord===null||initialRecord?.employeeId===uid&&initialRecord.date===date);
  const fallback={key,record:seeded?initialRecord??null:null,ready:seeded,confirmed:false,error:''};
  const [state,setState]=useState<{key:string;record:AttendanceRecord|null;ready:boolean;confirmed:boolean;error:string}>({...fallback,confirmed:preview});
  useEffect(()=>{
    if(!date||!uid||preview)return;
    let active=true,confirmed=false;
    const ref=doc(db,'attendance',uid,'days',date);
    const commit=(snap:Awaited<ReturnType<typeof getDocFromServer>>)=>{
      if(!active)return;
      confirmed=true;
      setState({key,record:snap.exists()?decodeRecord(uid,date,snap.data() as Parameters<typeof decodeRecord>[2]):null,ready:true,confirmed:true,error:''});
    };
    const fail=()=>{
      if(!active||confirmed)return;
      setState(old=>({... (old.key===key?old:fallback),confirmed:false,error:'ยังยืนยันข้อมูลล่าสุดกับ Firebase ไม่ได้'}));
    };
    const stop=onSnapshot(ref,{includeMetadataChanges:true},snap=>{
      if(!active||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
      commit(snap);
    },fail);
    // A separate server read ensures the first opening does not depend on a
    // subsequent UI click or a metadata-only listener notification.
    void getDocFromServer(ref).then(snap=>{if(!confirmed&&!snap.metadata.hasPendingWrites)commit(snap);},fail);
    const timer=window.setTimeout(fail,12000);
    return ()=>{active=false;window.clearTimeout(timer);stop();};
  },[uid,date,key,preview]);
  return preview?{...fallback,confirmed:seeded}:state.key===key?state:fallback;
}
export type ReportRow={date:string;record:AttendanceRecord|null;status:string;worked:number;absent:number;leave:number;late:number|null;ot:number|null;leaveType:string;unknown:boolean};
export function reportMonth(employee:Employee,year:number,month:number,records:AttendanceRecord[],leaves:LeaveRequest[],holidays:ReadonlySet<string>,synced:ReadonlySet<number>,today=toThaiDate(new Date())):ReportRow[]{
  return cycleTimecard(year,month,records).map(row=>{
    const {date,record}=row;
    const shift=effectiveShift(date,employee.workPattern,holidays);
    const knownHoliday=synced.has(Number(date.slice(0,4)))||shift.kind==='off'||shift.kind==='holiday';
    const eligible=!!employee.startDate&&date>=employee.startDate&&date<=today;
    const approved=leaves.filter(l=>l.employeeId===employee.id&&l.status==='approved'&&l.startDate<=date&&l.endDate>=date);
    const full=approved.some(l=>l.portion==='full');
    const am=full||approved.some(l=>l.portion==='morning'),pm=full||approved.some(l=>l.portion==='afternoon');
    const portion=Number(am)*.5+Number(pm)*.5;
    const leave=eligible&&shift.kind==='work'&&knownHoliday?portion:0;
    const actual=!!(row.checkIn||row.checkOut);
    const worked=eligible&&!!row.checkIn?1:0;
    const absent=eligible&&date<today&&employee.active&&knownHoliday&&shift.kind==='work'&&!actual?1-leave:0;
    const late=eligible&&knownHoliday&&!am&&row.checkIn?latenessMinutes(row.checkIn,shift,!!record?.lateExemptionReason):null;
    const ot=eligible&&knownHoliday&&record?overtimeMinutes(record,shift.kind!=='work'):null;
    const unknown=eligible&&shift.kind==='work'&&!knownHoliday;
    const status=date>today?'ยังไม่ถึงวัน':!eligible?'นอกช่วงงาน':actual?(!row.checkIn||!row.checkOut?'เวลาไม่ครบ':leave?'เข้างาน / ลา':'เข้างาน'):shift.kind!=='work'?'วันหยุด':unknown?'รอปฏิทินบริษัท':leave===1?'ลา':date===today?'ยังไม่ตอกบัตร':!employee.active?'ไม่ทราบช่วงสิ้นสุดงาน':leave?'ลาครึ่งวัน / ขาดครึ่งวัน':'ขาด';
    return {date,record,status,worked,absent,leave,late,ot,leaveType:approved.map(l=>l.type).join(' / '),unknown};
  });
}
export function reportTotals(rows:ReportRow[]){
  return rows.reduce((s,r)=>({worked:s.worked+r.worked,absent:s.absent+r.absent,leave:s.leave+r.leave,late:s.late+Number((r.late??0)>0),lateMinutes:s.lateMinutes+(r.late??0),ot:s.ot+(r.ot??0),unknown:s.unknown+Number(r.unknown),incomplete:s.incomplete+Number(!!r.record&&(!r.record.checkIn||!r.record.checkOut)),pending:s.pending+Number(!!r.record&&!!(r.record.manualIn||r.record.manualOut)&&!r.record.hrReviewed)}),{worked:0,absent:0,leave:0,late:0,lateMinutes:0,ot:0,unknown:0,incomplete:0,pending:0});
}
export const reportTime=(iso:string|null|undefined)=>iso?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso)):'—';
export const reportDate=(date:string)=>date.split('-').reverse().join('/');
export const reportMinutes=(n:number)=>Math.floor(n/60)+' ชม. '+n%60+' นาที';
