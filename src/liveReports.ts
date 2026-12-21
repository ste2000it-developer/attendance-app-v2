import { useEffect, useState } from 'react';
import { doc, getDocFromServer, onSnapshot } from 'firebase/firestore';
import { db } from './liveAccount';
import { decodeRecord } from './liveAttendance';
import type { AttendanceRecord } from './domain/attendanceRules';

import {holidayJobs,readHolidayJobs} from './eventHolidays';
import {holidayTitle} from './domain/jobCalendar';
import {COMPANY_HOLIDAYS_2026} from './domain/companyHolidays2026';
import {isScheduledWorkday,type EmployeeWorkPattern} from './domain/attendanceRules';

export function useReportHolidays(year:number,enabled=true){
  const [events,setEvents]=useState<Map<string,Set<string>>|null>();
  useEffect(()=>{
    setEvents(undefined);
    if(enabled)return onSnapshot(holidayJobs(),snap=>setEvents(readHolidayJobs(snap)),()=>setEvents(null));
  },[enabled]);
  const [data,setData]=useState<Record<number,{dates:string[];names?:Record<string,string>;synced:boolean;error:boolean}>>({});
  useEffect(()=>{
    setData({});
    if(!enabled)return;
    const stops=[year-1,year].map(y=>onSnapshot(doc(db,'companyHolidays',String(y)),snap=>{
      const dates=snap.data()?.dates;
      setData(old=>({...old,[y]:{names:snap.data()?.names,dates:Array.isArray(dates)?dates.filter((x:unknown):x is string=>typeof x==='string'):[],synced:snap.exists()&&Array.isArray(dates),error:false}}));
    },()=>setData(old=>({...old,[y]:{dates:[],synced:false,error:true}}))));
    return ()=>stops.forEach(stop=>stop());
  },[year,enabled]);
  const dates=new Set(Object.values(data).flatMap(d=>d.dates));
  for(const date of events?.keys()??[])dates.add(date);
  function reason(date:string,pattern?:EmployeeWorkPattern){
    const calendar=data[Number(date.slice(0,4))];
    const titles=new Set(events?.get(date));
    if(calendar?.dates.includes(date))titles.add(holidayTitle(date,calendar.names??{},COMPANY_HOLIDAYS_2026));
    if(titles.size)return [...titles].join(' / ');
    return pattern&&!isScheduledWorkday(date,pattern,dates)?'วันหยุดประจำสัปดาห์':'';
  }
  return {dates,reason,synced:new Set(Object.keys(data).map(Number).filter(y=>data[y].synced)),ready:events!==undefined&&!!data[year-1]&&!!data[year],error:events===null||Object.values(data).some(d=>d.error)};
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
