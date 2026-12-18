"use strict";
const DAY=86400000,OFFSET=25200000,MAX_ACTIVE=400;
const dateOf=ms=>new Date(ms+OFFSET).toISOString().slice(0,10);
function dayStart(date){
 if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error("วันที่ไม่ถูกต้อง");
 const t=Date.parse(date+"T00:00:00+07:00");
 if(!Number.isFinite(t)||dateOf(t)!==date)throw Error("วันที่ไม่ถูกต้อง");
 return t;
}
const onDay=(job,date)=>job.startsAt.toMillis()<dayStart(date)+DAY&&job.endsAt.toMillis()>dayStart(date);
const revision=t=>t.seconds+":"+t.nanoseconds;
const eligible=p=>p?.active===true&&["employee","engineer","dev"].includes(p.role)&&p.workPattern==="field"&&typeof p.code==="string"&&/^[A-Z0-9_-]{1,50}$/.test(p.code);
function warnings(uid,date,jobId,assignments,leaves){
 const result=[];
 if(assignments.some(a=>a.employeeId===uid&&a.status==="assigned"&&a.date===date&&a.jobId!==jobId))result.push("ติดงานอื่นในวันเดียวกัน");
 const approved=leaves.filter(l=>l.employeeId===uid&&l.status==="approved"&&l.startDate<=date&&l.endDate>=date);
 if(approved.some(l=>l.portion==="full"))result.push("ลาเต็มวัน");
 else{if(approved.some(l=>l.portion==="morning"))result.push("ลาช่วงเช้า");if(approved.some(l=>l.portion==="afternoon"))result.push("ลาช่วงบ่าย");}
 return result;
}
function validateFields(input){
 const fields={};
 for(const [key,max] of Object.entries({title:150,project:150,location:200,details:2000})){
  if(typeof input?.[key]!=="string"||input[key].trim().length>max)throw Error("ข้อมูลกำหนดการไม่ถูกต้อง");
  fields[key]=input[key].trim();
 }
 if(!fields.title)throw Error("กรุณาระบุชื่องาน");
 const {startsAt,endsAt,status}=input;
 if(!Number.isSafeInteger(startsAt)||!Number.isSafeInteger(endsAt)||startsAt%60000!==0||endsAt%60000!==0||startsAt<Date.parse("1900-01-01T00:00:00+07:00")||endsAt>Date.parse("2101-01-01T00:00:00+07:00")||endsAt<=startsAt||endsAt-startsAt>366*DAY)throw Error("ช่วงวันเวลาไม่ถูกต้อง");
 if(!["unassigned","assigned","in_progress","completed"].includes(status))throw Error("สถานะไม่ถูกต้อง");
 return {...fields,startsAt,endsAt,status};
}
function nextStatus(status,count){
 return ["assigned","unassigned"].includes(status)?(count?"assigned":"unassigned"):status;
}
function assignmentDetails(job,date){
 const clock=ms=>new Date(ms+OFFSET).toISOString().slice(11,16);
 const from=dayStart(date),end=from+DAY;
 const time=clock(Math.max(from,job.startsAt.toMillis()))+" – "+(job.endsAt.toMillis()>=end?"24:00":clock(job.endsAt.toMillis()));
 return [time,job.project&&"โครงการ: "+job.project,job.location&&"สถานที่: "+job.location,job.details].filter(Boolean).join("\n").slice(0,2000);
}
module.exports={DAY,MAX_ACTIVE,dateOf,dayStart,onDay,revision,eligible,warnings,validateFields,nextStatus,assignmentDetails};
