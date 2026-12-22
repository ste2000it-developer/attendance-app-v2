import { useEffect, useMemo, useState } from 'react';
import { doc, getDocFromServer, onSnapshot } from 'firebase/firestore';
import { db } from './liveAccount';
import { decodeRecord } from './liveAttendance';
import type { AttendanceRecord } from './domain/attendanceRules';

import {holidayJobs,readHolidayJobs} from './eventHolidays';
import {resolveCompanyHolidays,type HolidayCalendarSource} from '../functions/company-holidays.mjs';
import {isScheduledWorkday,type EmployeeWorkPattern} from './domain/attendanceRules';

type HolidaySource={calendar:HolidayCalendarSource;synced:boolean;error:boolean};
/** Include the preceding calendar year for substitutes crossing New Year. */
export function useCompanyHolidayCalendar(year:number,enabled=true){
  const [data,setData]=useState<Record<number,HolidaySource>>({});
  useEffect(()=>{
    setData({});
    if(!enabled)return;
    const stops=[year-1,year].map(y=>onSnapshot(doc(db,'companyHolidays',String(y)),{includeMetadataChanges:true},snap=>{
      if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
      const calendar=snap.data();
      setData(old=>({...old,[y]:{calendar,synced:snap.exists()&&Array.isArray(calendar?.dates),error:false}}));
    },()=>setData(old=>({...old,[y]:{calendar:null,synced:false,error:true}}))));
    return ()=>stops.forEach(stop=>stop());
  },[year,enabled]);
  const namesByPattern=useMemo(()=>resolveCompanyHolidays([data[year-1]?.calendar,data[year]?.calendar]),[data,year]);
  const synced=useMemo(()=>new Set([year-1,year].filter(y=>data[y]?.synced)),[data,year]);
  return {namesByPattern,synced,ready:!!data[year-1]&&!!data[year],error:!!(data[year-1]?.error||data[year]?.error)};
}
export function useReportHolidays(year:number,enabled=true){
  const [events,setEvents]=useState<Map<string,Set<string>>|null>();
  useEffect(()=>{
    setEvents(undefined);
    if(enabled)return onSnapshot(holidayJobs(),snap=>setEvents(readHolidayJobs(snap)),()=>setEvents(null));
  },[enabled]);
  const calendar=useCompanyHolidayCalendar(year,enabled);
  const datesByPattern=useMemo(()=>({
    office:new Set([...calendar.namesByPattern.office.keys(),...(events?.keys()??[])]),
    field:new Set([...calendar.namesByPattern.field.keys(),...(events?.keys()??[])]),
  }),[calendar.namesByPattern,events]);
  function reason(date:string,pattern:EmployeeWorkPattern='office'){
    const titles=new Set(events?.get(date));
    const name=calendar.namesByPattern[pattern].get(date);
    if(name)titles.add(name);
    if(titles.size)return [...titles].join(' / ');
    return !isScheduledWorkday(date,pattern,datesByPattern[pattern])?'วันหยุดประจำสัปดาห์':'';
  }
  return {datesByPattern,reason,synced:calendar.synced,ready:events!==undefined&&calendar.ready,error:events===null||calendar.error};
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
export {reportMonth,reportTotals,type ReportRow} from './domain/attendanceRules';
export const reportTime=(iso:string|null|undefined)=>iso?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso)):'—';
export const reportDate=(date:string)=>date.split('-').reverse().join('/');
export const reportMinutes=(n:number)=>Math.floor(n/60)+' ชม. '+n%60+' นาที';
