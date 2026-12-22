"use strict";
const {dailyJobWindow,dailyJobLabel,jobsOverlapOnDate}=require("./job-time-windows.mjs");
const DAY=86400000,OFFSET=25200000,MAX_ACTIVE=400;
const dateOf=ms=>new Date(ms+OFFSET).toISOString().slice(0,10);
function dayStart(date){
 if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error("วันที่ไม่ถูกต้อง");
 const t=Date.parse(date+"T00:00:00+07:00");
 if(!Number.isFinite(t)||dateOf(t)!==date)throw Error("วันที่ไม่ถูกต้อง");
 return t;
}
const millis=value=>typeof value==="number"?value:typeof value?.toMillis==="function"?value.toMillis():NaN;
const asRange=job=>({startsAt:millis(job.startsAt),endsAt:millis(job.endsAt)});
const onDay=(job,date)=>!!dailyJobWindow(asRange(job),date);
const revision=t=>t.seconds+":"+t.nanoseconds;
const eligibleAssignee=p=>p?.active===true&&["employee","engineer","dev"].includes(p.role)&&typeof p.code==="string"&&/^[A-Z0-9_-]{1,50}$/.test(p.code);
const eligible=p=>eligibleAssignee(p)&&p.workPattern==="field";
// Parent job timestamps are authoritative, including for old assignments.
// Manual assignments without a known time remain conservative day conflicts.
function conflictingAssignments(uid,date,jobId,assignments,range,jobs=new Map()){
 return assignments.filter(a=>{
  if(a.employeeId!==uid||a.status!=="assigned"||a.date!==date||(jobId!==null&&a.jobId===jobId))return false;
  const other=jobs.get(a.jobId);
  if(!range||!other)return true;
  if(other.status==="cancelled")return false;
  const existing=asRange(other),window=dailyJobWindow(existing,date);
  return !window||jobsOverlapOnDate(asRange(range),existing,date);
 });
}
function warnings(uid,date,jobId,assignments,leaves,range,jobs){
 const result=[];
 if(conflictingAssignments(uid,date,jobId,assignments,range,jobs).length)result.push(range?"เวลาทับซ้อนกับงานอื่น (หรือไม่ระบุเวลา)":"ติดงานอื่นในวันเดียวกัน");
 const approved=leaves.filter(l=>l.employeeId===uid&&l.status==="approved"&&l.startDate<=date&&l.endDate>=date);
 if(approved.some(l=>l.portion==="full"))result.push("ลาเต็มวัน");
 else{if(approved.some(l=>l.portion==="morning"))result.push("ลาช่วงเช้า");if(approved.some(l=>l.portion==="afternoon"))result.push("ลาช่วงบ่าย");}
 return result;
}
const JOB_COLORS=['blue','green','amber','orange','purple','teal'];
function validateRange(startsAt,endsAt){
 if(!Number.isSafeInteger(startsAt)||!Number.isSafeInteger(endsAt)||startsAt%60000!==0||endsAt%60000!==0||startsAt<Date.parse("1900-01-01T00:00:00+07:00")||endsAt>Date.parse("2101-01-01T00:00:00+07:00")||endsAt<=startsAt||endsAt-startsAt>366*DAY)throw Error("ช่วงวันเวลาไม่ถูกต้อง");
 return {startsAt,endsAt};
}
function validateFields(input){
 const fields={};
 for(const [key,max] of Object.entries({title:150,project:150,location:200,details:2000})){
  if(typeof input?.[key]!=="string"||input[key].trim().length>max)throw Error("ข้อมูลกำหนดการไม่ถูกต้อง");
  fields[key]=input[key].trim();
 }
 if(!fields.title)throw Error("กรุณาระบุชื่องาน");
 const {startsAt,endsAt,status}=input;
 validateRange(startsAt,endsAt);
 if(!["unassigned","assigned","in_progress","completed"].includes(status))throw Error("สถานะไม่ถูกต้อง");
 if(input.color!==undefined&&!JOB_COLORS.includes(input.color))throw Error('สีนี้ไม่สามารถใช้กับกำหนดการได้');
 if(input.holiday!==undefined&&typeof input.holiday!=="boolean")throw Error("ข้อมูลวันหยุดไม่ถูกต้อง");
 return {...fields,...(input.holiday!==undefined?{holiday:input.holiday}:{}),startsAt,endsAt,status,...(input.color!==undefined?{color:input.color}:{})};
}
function nextStatus(status,count){
 return ["assigned","unassigned"].includes(status)?(count?"assigned":"unassigned"):status;
}
function assignmentDetails(job,date){
 const time=dailyJobLabel(asRange(job),date);
 return [time,job.project&&"โครงการ: "+job.project,job.location&&"สถานที่: "+job.location,job.details].filter(Boolean).join("\n").slice(0,2000);
}
// Projection only: never return private HR leave reasons, types, files or email.
function dayOverview(date,people,assignments,leaves){
 dayStart(date);
 const rows=assignments.filter(a=>a.date===date&&a.status==="assigned");
 const roster=people.filter(p=>eligible(p)).sort((a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true}));
 const approved=leaves.filter(l=>l.status==="approved"&&l.startDate<=date&&l.endDate>=date);
 const peopleRows=roster.map(p=>{
  const jobs=rows.filter(a=>a.employeeId===p.id).map(a=>({jobId:a.jobId??null,title:a.title}));
  const parts=approved.filter(l=>l.employeeId===p.id).map(l=>l.portion);
  const leave=parts.includes("full")||(parts.includes("morning")&&parts.includes("afternoon"))?"full":parts.includes("morning")?"morning":parts.includes("afternoon")?"afternoon":null;
  return {id:p.id,code:p.code,name:[p.firstName,p.lastName].filter(Boolean).join(" "),nickname:p.nickname??"",jobs,leave};
 });
 const known=new Map(people.map(p=>[p.id,p]));
 const teams=[];
 for(const a of rows){
  if(typeof a.jobId!=="string"||!a.jobId)continue;
  if(teams.some(t=>t.jobId===a.jobId&&t.employeeId===a.employeeId))continue;
  const person=known.get(a.employeeId);
  teams.push({jobId:a.jobId,employeeId:a.employeeId,name:person?[person.firstName,person.lastName].filter(Boolean).join(" "):"บัญชีเดิม",code:person?.code??"",available:eligibleAssignee(person)});
 }
 return {people:peopleRows,teams};
}
function datesBetween(first,last){
 const start=dayStart(first),end=dayStart(last);
 if(end<start||end-start>366*DAY)throw Error("ช่วงวันที่ไม่ถูกต้อง");
 return Array.from({length:(end-start)/DAY+1},(_,i)=>dateOf(start+i*DAY));
}
function creationDates(job){return datesBetween(dateOf(job.startsAt),dateOf(job.endsAt-1));}
function creationRoster(dates,people,assignments,leaves,range,jobs){
 const set=new Set(dates);
 const rows=assignments.filter(a=>set.has(a.date)&&a.status==="assigned");
 return people.filter(eligibleAssignee).map(p=>{
  const days=dates.flatMap(date=>warnings(p.id,date,null,rows,leaves,range,jobs).map(w=>({date,warning:w})));
  return {id:p.id,code:p.code,name:[p.firstName,p.lastName].filter(Boolean).join(" "),nickname:p.nickname??"",workPattern:p.workPattern==="field"?"field":"office",warnings:[...new Set(days.map(x=>x.warning))],conflictDays:new Set(days.map(x=>x.date)).size};
 }).sort((a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true}));
}
module.exports={DAY,MAX_ACTIVE,dateOf,dayStart,onDay,revision,eligible,eligibleAssignee,warnings,conflictingAssignments,validateRange,validateFields,nextStatus,assignmentDetails,dayOverview,datesBetween,creationDates,creationRoster};
