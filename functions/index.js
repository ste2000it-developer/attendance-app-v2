const {onCall,HttpsError}=require("firebase-functions/v2/https");
const {onSchedule}=require("firebase-functions/v2/scheduler");
const {onDocumentWritten}=require("firebase-functions/v2/firestore");
const {initializeApp}=require("firebase-admin/app");
const {getFirestore,FieldValue}=require("firebase-admin/firestore");
const {getMessaging}=require("firebase-admin/messaging");
const {getStorage}=require("firebase-admin/storage");
const {createHash}=require("node:crypto");
initializeApp();
const db=getFirestore(), region="asia-southeast1";
const home="https://ste2000it-developer.github.io/attendance-app-v2/";
const validAccount=p=>p?.active===true&&["employee","engineer","dev"].includes(p.role);
const dateOf=(ms)=>new Date(ms+7*3600000).toISOString().slice(0,10);
const hash=v=>createHash("sha256").update(v).digest("hex");
async function employee(request){
  const uid=request.auth?.uid;
  if(!uid||request.auth.token.email_verified!==true||request.auth.token.firebase?.sign_in_provider!=="google.com")throw new HttpsError("unauthenticated","กรุณาเข้าสู่ระบบ");
  if(!validAccount((await db.doc("users/"+uid).get()).data()))throw new HttpsError("permission-denied","ไม่มีสิทธิ์");
  return uid;
}
const validFid=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{16,128}$/.test(v);
const validToken=v=>typeof v==="string"&&v.length>=40&&v.length<=2048&&/^[A-Za-z0-9_:\-]+$/.test(v);
exports.registerEmployeeDevice=onCall({region},async request=>{
  const uid=await employee(request);
  const token=request.data?.token,fid=request.data?.fid,previousFid=request.data?.previousFid,previousToken=request.data?.previousToken;
  const type=validToken(token)?"token":validFid(fid)?"fid":null;
  if(!type)throw new HttpsError("invalid-argument","ข้อมูลลงทะเบียนอุปกรณ์ไม่ถูกต้อง");
  const value=type==="token"?token:fid, ref=db.doc("employeePushDevices/"+hash(value));
  const oldValues=[validFid(previousFid)?previousFid:null,validToken(previousToken)?previousToken:null].filter(v=>v&&v!==value);
  const oldRefs=[...new Set(oldValues)].map(v=>db.doc("employeePushDevices/"+hash(v)));
  await db.runTransaction(async tx=>{
    const oldRows=await Promise.all(oldRefs.map(x=>tx.get(x)));
    tx.set(ref,{uid,[type]:value,active:true,updatedAt:FieldValue.serverTimestamp()});
    for(const row of oldRows)if(row.data()?.uid===uid)tx.delete(row.ref);
  });
  return {ok:true};
});
exports.disableEmployeeDevice=onCall({region},async request=>{
  const uid=await employee(request),token=request.data?.token,fid=request.data?.fid;
  const values=[validToken(token)?token:null,validFid(fid)?fid:null].filter(Boolean);
  if(!values.length)throw new HttpsError("invalid-argument","ข้อมูลอุปกรณ์ไม่ถูกต้อง");
  await db.runTransaction(async tx=>{
    const rows=await Promise.all([...new Set(values)].map(v=>tx.get(db.doc("employeePushDevices/"+hash(v)))));
    for(const row of rows)if(row.data()?.uid===uid)tx.delete(row.ref);
  });
  return {ok:true};
});
async function send(uid,title,body,tag,diagnostics=null,onlyToken=null){
  if(!validAccount((await db.doc("users/"+uid).get()).data()))return 0;
  const snap=await db.collection("employeePushDevices").where("uid","==",uid).get();
  const devices=snap.docs.filter(d=>d.data().active===true&&(validToken(d.data().token)||validFid(d.data().fid))&&(onlyToken===null||d.data().token===onlyToken));
  if(diagnostics)diagnostics.devices=devices.length;
  let success=0;
  for(const type of ["token","fid"]){
    const selected=devices.filter(d=>type==="token"?validToken(d.data().token):!validToken(d.data().token)&&validFid(d.data().fid));
    for(let i=0;i<selected.length;i+=500){
      const group=selected.slice(i,i+500);
      const result=await getMessaging().sendEachForMulticast({[type==="token"?"tokens":"fids"]:group.map(d=>d.data()[type]),notification:{title,body},data:{tag,url:home},webpush:{headers:{Urgency:"high",TTL:"300"},notification:{tag},fcmOptions:{link:home}}});
      success+=result.successCount;
      await Promise.all(result.responses.map(async(r,j)=>{
        if(r.success)return;
        const code=r.error?.code||"messaging/unknown-error";
        if(diagnostics&&!diagnostics.errors.includes(code))diagnostics.errors.push(code);
        console.warn("FCM delivery rejected",code);
        if(!/(registration-token-not-registered|invalid-registration-token|installation-id-not-registered)/.test(code))return;
        const row=group[j];
        await db.runTransaction(async tx=>{const fresh=await tx.get(row.ref);if(fresh.data()?.uid===uid&&fresh.data()?.[type]===row.data()[type]&&fresh.data()?.updatedAt?.isEqual(row.data().updatedAt))tx.delete(row.ref);});
      }));
    }
  }
  return success;
}
exports.testEmployeePush=onCall({region},async request=>{
  const uid=await employee(request);
  const ref=db.doc("employeePushTest/"+uid);
  await db.runTransaction(async tx=>{const row=await tx.get(ref);if(Date.now()-(row.data()?.at?.toMillis()||0)<60000)throw new HttpsError("resource-exhausted","ทดสอบได้หนึ่งครั้งต่อนาที");tx.set(ref,{at:FieldValue.serverTimestamp()});});
  const diagnostics={devices:0,errors:[]};
  const sent=await send(uid,"Attendance","ทดสอบการแจ้งเตือนสำเร็จ","test-"+Date.now(),diagnostics);
  return {sent,...diagnostics};
});
function newYearGreeting(year){
  return {title:"🎉 สวัสดีปีใหม่ "+year+"!",body:"ขอให้ปีนี้เต็มไปด้วยรอยยิ้ม สุขภาพแข็งแรง และเดินทางปลอดภัย ขอบคุณที่เป็นส่วนหนึ่งของทีม STE 💙"};
}
// A Dev-only test of the real greeting, addressed strictly to the caller's
// current registered device. Never claims a production New Year push event.
exports.testNewYearPush=onCall({region},async request=>{
  const uid=await employee(request);
  const token=request.data?.token;
  const profile=db.doc("users/"+uid),ref=db.doc("employeePushTest/"+uid+":new-year");
  await db.runTransaction(async tx=>{
    const account=(await tx.get(profile)).data();
    if(account?.active!==true||account.role!=="dev")throw new HttpsError("permission-denied","เฉพาะ Dev เท่านั้น");
    if(!validToken(token))throw new HttpsError("invalid-argument","กรุณาเปิดแจ้งเตือนบนอุปกรณ์นี้ก่อน");
    const row=await tx.get(ref);
    if(Date.now()-(row.data()?.at?.toMillis()||0)<60000)throw new HttpsError("resource-exhausted","ทดสอบได้หนึ่งครั้งต่อนาที");
    tx.set(ref,{at:FieldValue.serverTimestamp()});
  });
  const date=dateOf(Date.now()),year=Number(date.slice(0,4))+(date.endsWith("-01-01")?0:1);
  const {title,body}=newYearGreeting(year);
  const diagnostics={devices:0,errors:[]};
  const sent=await send(uid,title,body,"test-new-year-"+Date.now(),diagnostics,token);
  return {sent,...diagnostics};
});
// At-most-once claim prevents duplicate notifications when scheduler or event retries.
async function once(uid,id,title,body){
  const ref=db.doc("employeePushEvents/"+hash(uid+":"+id));
  try{await ref.create({uid,createdAt:FieldValue.serverTimestamp()});}
  catch(e){if(e.code===6||e.code==="already-exists")return;throw e;}
  try{await send(uid,title,body,id);}catch(e){console.error("Push send failed",id,e.code||"unknown");}
}
exports.notifyAssignment=onDocumentWritten({region,document:"assignments/{id}"},async event=>{
  const after=event.data?.after.data(),before=event.data?.before.data();
  if(!after||!after.employeeId)return;
  if(before&&["date","title","details","status"].every(k=>before[k]===after[k]))return;
  const text=after.status==="cancelled"?"มีงานถูกยกเลิก":before?"มีการเปลี่ยนแปลงงาน":"คุณได้รับมอบหมายงานใหม่";
  await once(after.employeeId,"assignment-"+event.id,"งานของคุณ",text+" เปิดแอปเพื่อดูรายละเอียด");
});
exports.employeeAttendanceReminders=onSchedule({region,schedule:"*/5 * * * *",timeZone:"Asia/Bangkok",timeoutSeconds:240},async event=>{
  const scheduled=Date.parse(event.scheduleTime);
  const now=Number.isFinite(scheduled)?scheduled:Date.now();
  if(Date.now()-now>10*60000)return;
  const local=new Date(now+7*3600000),date=dateOf(now),minute=local.getUTCHours()*60+local.getUTCMinutes();
  const timeSlots={450:"in30",475:"in5",485:"late5",1020:"out",1025:"out5"};
  const slot=timeSlots[minute],hourly=minute%60===0;
  if(!slot&&!hourly)return;
  const users=await db.collection("users").where("active","==",true).get();
  const year=Number(date.slice(0,4));
  // The existing Bangkok scheduler already runs at midnight. Keep the greeting
  // independent of the holiday calendar, leave and open attendance records.
  if(minute===0&&date.endsWith("-01-01")){
    const {title,body}=newYearGreeting(year);
    const recipients=users.docs.filter(user=>validAccount(user.data()));
    for(let i=0;i<recipients.length;i+=10){
      await Promise.all(recipients.slice(i,i+10).map(async user=>{
        try{
          await once(user.id,"new-year-"+year,title,body);
        }catch(e){console.error("New Year greeting failed",e.code||"unknown");}
      }));
    }
  }
  const {resolveCompanyHolidays,weeklyDayOff}=await import("./company-holidays.mjs");
  const [previous,current]=await Promise.all([year-1,year].map(y=>db.doc("companyHolidays/"+y).get()));
  const known=Array.isArray(current.data()?.dates);
  const events=new Map();
  if(slot&&known){
    const rows=(await db.collection("companyJobs").where("holiday","==",true).get()).docs;
    for(const row of rows){
      const job=row.data();
      if(job.status==="cancelled"||typeof job.title!=="string")continue;
      let dates;
      try{dates=jt.creationDates({startsAt:job.startsAt.toMillis(),endsAt:job.endsAt.toMillis()});}
      catch(e){console.warn("Invalid holiday job dates",row.id);continue;}
      for(const day of dates){
        if(!events.has(day))events.set(day,new Set());
        events.get(day).add(job.title);
      }
    }
  }
  const holidays=resolveCompanyHolidays([previous.data(),current.data()],events);
  for(const user of users.docs){
    const person=user.data(),uid=user.id;
    if(!validAccount(person))continue;
    const state=(await db.doc("attendanceState/"+uid).get()).data();
    if(hourly&&state?.open){
      const workDate=state.date;
      if(typeof workDate==="string"&&now>=Date.parse(workDate+"T19:00:00+07:00")){
        const row=(await db.doc("attendance/"+uid+"/days/"+workDate).get()).data();
        if(row?.checkIn&&!row.checkOut)await once(uid,"ot-"+date+"-"+minute,"เตือนตอกบัตรออก","หากทำงานเสร็จแล้ว กรุณาตอกบัตรออก");
      }
    }
    const pattern=person.workPattern==="field"?"field":"office";
    if(!slot||!known||holidays[pattern].has(date)||weeklyDayOff(date,pattern)||person.startDate>date)continue;
    const leave=await db.collection("leaveRequests").where("employeeId","==",uid).get();
    const approved=leave.docs.map(d=>d.data()).filter(l=>l.status==="approved"&&l.startDate<=date&&l.endDate>=date);
    if(approved.some(l=>l.portion==="full"))continue;
    const row=(await db.doc("attendance/"+uid+"/days/"+date).get()).data();
    if(["in30","in5","late5"].includes(slot)){
      if(row?.checkIn||approved.some(l=>l.portion==="morning"))continue;
      const body=slot==="in30"?"อีก 30 นาทีถึงเวลาเข้างาน":slot==="in5"?"อีก 5 นาทีถึงเวลาเข้างาน":"ยังไม่ได้ตอกบัตรเข้า กรุณาตรวจสอบ";
      await once(uid,date+"-"+slot,"เตือนตอกบัตรเข้า",body);
    }else if(row?.checkIn&&!row.checkOut&&!approved.some(l=>l.portion==="afternoon")){
      await once(uid,date+"-"+slot,"เตือนตอกบัตรออก",slot==="out"?"ถึงเวลาออกงานแล้ว":"ยังไม่ได้ตอกบัตรออก กรุณาตรวจสอบ");
    }
  }
});

// Dev-only destructive test reset. No arbitrary collection names or target UIDs.
exports.resetDevTestData=onCall({region,timeoutSeconds:60},async request=>{
  const uid=await employee(request);
  const scope=request.data?.scope??"self";
  const expected=scope==="all"?"RESET ALL":scope==="self"?"RESET_MY_TEST_DATA":null;
  if(!expected||request.data?.confirm!==expected)throw new HttpsError("invalid-argument","กรุณายืนยันขอบเขตการล้างข้อมูล");
  const all=scope==="all";
  const cleared=await db.runTransaction(async tx=>{
    const profile=await tx.get(db.doc("users/"+uid));
    if(profile.data()?.active!==true||profile.data()?.role!=="dev")throw new HttpsError("permission-denied","เฉพาะ Dev เท่านั้น");
    const [days,leaves,states,assignments,roots,tests]=await Promise.all([
      tx.get((all?db.collectionGroup("days"):db.collection("attendance/"+uid+"/days")).limit(451)),
      tx.get((all?db.collection("leaveRequests"):db.collection("leaveRequests").where("employeeId","==",uid)).limit(451)),
      tx.get(all?db.collection("attendanceState").limit(451):db.doc("attendanceState/"+uid)),
      all?tx.get(db.collection("assignments").limit(451)):Promise.resolve(null),
      all?tx.get(db.collection("attendance").limit(451)):Promise.resolve(null),
      all?tx.get(db.collection("employeePushTest").limit(451)):Promise.resolve(null)
    ]);
    if(days.docs.some(row=>!/^attendance\/[^/]+\/days\/[^/]+$/.test(row.ref.path)))throw new HttpsError("failed-precondition","พบโครงสร้างข้อมูลนอกขอบเขต กรุณาติดต่อผู้ดูแลระบบ");
    const stateRows=all?states.docs:states.exists?[states]:[];
    const rows=[...days.docs,...leaves.docs,...stateRows,...(assignments?.docs??[]),...(roots?.docs??[]),...(tests?.docs??[])];
    if(rows.length>450)throw new HttpsError("failed-precondition","ข้อมูลเกิน 450 รายการ ระบบยังไม่ได้ลบข้อมูลใด กรุณาให้ผู้ดูแลสำรองข้อมูลและล้างผ่าน Console");
    for(const row of rows)tx.delete(row.ref);
    return {attendance:days.size,leaves:leaves.size,states:stateRows.length,assignments:assignments?.size??0,tests:tests?.size??0,attachments:leaves.docs.filter(row=>typeof row.data().attachmentName==="string"&&typeof row.data().employeeId==="string").map(row=>({uid:row.data().employeeId,id:row.id}))};
  });
  const bucket=getStorage().bucket("attendance-app-v2-b0133.firebasestorage.app");
  let attachmentErrors=0;
  // Firestore deletion is atomic; attachment cleanup is separately reported.
  for(let offset=0;offset<cleared.attachments.length;offset+=10){
    await Promise.all(cleared.attachments.slice(offset,offset+10).map(async ({uid:owner,id})=>{
      try{await bucket.file("leaveAttachments/"+owner+"/"+id+"/document").delete({ignoreNotFound:true});}
      catch(e){attachmentErrors++;console.warn("Dev reset attachment cleanup failed",e.code||"unknown");}
    }));
  }
  return {attendance:cleared.attendance,leaves:cleared.leaves,states:cleared.states,assignments:cleared.assignments,tests:cleared.tests,attachmentErrors};
});

/* Engineer job management. Server-side only: no HR document access for engineers. */
const {Timestamp}=require("firebase-admin/firestore");
const jt=require("./job-teams");
// Fetch each linked job once in the same transaction. Old assignments need
// no migration; their parent timestamps are used instead of flattened details.
async function readAssignmentJobs(tx,assignments,exclude){
 const ids=[...new Set(assignments.filter(a=>a.status==="assigned"&&a.jobId!==exclude&&typeof a.jobId==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(a.jobId)).map(a=>a.jobId))];
 if(!ids.length)return new Map();
 const snapshots=await tx.getAll(...ids.map(id=>db.doc("companyJobs/"+id)));
 return new Map(snapshots.filter(s=>s.exists).map(s=>[s.id,s.data()]));
}
exports.manageCompanyJobs=onCall({region,timeoutSeconds:90},async request=>{
 const uid=request.auth?.uid;
 if(!uid||request.auth.token.email_verified!==true||request.auth.token.firebase?.sign_in_provider!=="google.com")throw new HttpsError("unauthenticated","กรุณาเข้าสู่ระบบ");
 const {op:requestedOp,jobId,date,through,startsAt,endsAt,revision:expected,employeeIds,acknowledge,fields}=request.data??{};
 // Explicit versioned operations prevent an older deployed function from
 // accepting a color-bearing write while silently discarding the color.
 const holidayWrite=["createWithTeamColorHoliday","editColorHoliday"].includes(requestedOp);
 if(holidayWrite&&typeof fields?.holiday!=="boolean")throw new HttpsError("invalid-argument","ข้อมูลวันหยุดไม่ถูกต้อง");
 const action=holidayWrite?requestedOp.slice(0,-7):requestedOp;
 const op=action==="createWithTeamColor"?"createWithTeam":action==="editColor"?"edit":action;
 if(["createWithTeamColor","editColor"].includes(action)&&fields?.color===undefined)throw new HttpsError("invalid-argument","กรุณาเลือกสีกำหนดการ");
 if(!["dayOverview","creationRoster","createWithTeam","team","saveTeam","edit","cancel"].includes(op)||(!["dayOverview","creationRoster"].includes(op)&&(typeof jobId!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(jobId))))throw new HttpsError("invalid-argument","ข้อมูลคำขอไม่ถูกต้อง");
 const invalid=e=>new HttpsError("invalid-argument",e.message);
 if(op==="dayOverview"||op==="team"||op==="saveTeam"){try{jt.dayStart(date);}catch(e){throw invalid(e);}}
 let changes;
 if(op==="edit"||op==="createWithTeam"){try{changes=jt.validateFields(fields);}catch(e){throw invalid(e);}}
 let dates,proposed=changes;
 if(op==="creationRoster"||op==="createWithTeam"){
  try{
   if(op==="creationRoster"&&(startsAt!==undefined||endsAt!==undefined))proposed=jt.validateRange(startsAt,endsAt);
   dates=proposed?jt.creationDates(proposed):jt.datesBetween(date,through);
   if(op==="creationRoster"&&proposed&&(dates[0]!==date||dates.at(-1)!==through))throw Error("ช่วงวันเวลาไม่ถูกต้อง");
  }catch(e){throw invalid(e);}
 }
 if(["saveTeam","createWithTeam"].includes(op)&&(!Array.isArray(employeeIds)||employeeIds.length>100||employeeIds.some(x=>typeof x!=="string"||!x||x.length>128||x.includes("/"))||new Set(employeeIds).size!==employeeIds.length))throw new HttpsError("invalid-argument","เลือกช่างไม่ถูกต้อง");
 return db.runTransaction(async tx=>{
  const actor=(await tx.get(db.doc("users/"+uid))).data();
  if(actor?.active!==true||!require('./account-roles').canEngineer(actor)||typeof actor.code!=="string"||! /^[A-Z0-9_-]{1,50}$/.test(actor.code))throw new HttpsError("permission-denied","เฉพาะ Engineer และ Dev");
  if(op==="creationRoster"||op==="createWithTeam"){
   const creating=op==="createWithTeam";
   const ref=creating?db.doc("companyJobs/"+jobId):null;
   let fingerprint;
   if(creating){
    if(changes.status!=="unassigned"||employeeIds.length*dates.length>jt.MAX_ACTIVE)throw new HttpsError("invalid-argument","งานหนึ่งมอบหมายได้สูงสุด 400 คน-วัน");
    fingerprint=hash(JSON.stringify({fields:changes,employeeIds:[...employeeIds].sort()}));
    const old=await tx.get(ref);
    if(old.exists){
     if(old.data().createdBy===uid&&old.data().creationFingerprint===fingerprint)return {ok:true,jobId};
     throw new HttpsError("already-exists","กำหนดการนี้เคยถูกบันทึกแล้ว กรุณาเปิดดูปฏิทินก่อนสร้างใหม่");
    }
   }
   let roster=[];
   if(!creating||employeeIds.length){
    const [people,dayRows,leaveRows]=await Promise.all([
     tx.get(db.collection("users").where("active","==",true)),
     tx.get(db.collection("assignments").where("date",">=",dates[0]).where("date","<=",dates[dates.length-1])),
     tx.get(db.collection("leaveRequests").where("endDate",">=",dates[0]))
    ]);
    const work=dayRows.docs.map(a=>a.data());
    const jobs=proposed?await readAssignmentJobs(tx,work):new Map();
    roster=jt.creationRoster(dates,people.docs.map(p=>({...p.data(),id:p.id})),work,leaveRows.docs.map(l=>l.data()),proposed,jobs);
   }
   if(!creating)return {people:roster};
   const byId=new Map(roster.map(p=>[p.id,p]));
   if(employeeIds.some(id=>!byId.has(id)))throw new HttpsError("failed-precondition","มีพนักงานที่ไม่พร้อมรับงาน กรุณาโหลดรายชื่อใหม่");
   if(employeeIds.some(id=>byId.get(id).warnings.length)&&acknowledge!==true)throw new HttpsError("failed-precondition","พบงานอื่นหรือวันลา กรุณาโหลดรายชื่อและตรวจสอบก่อนยืนยัน");
   const meta={createdAt:FieldValue.serverTimestamp(),createdBy:uid,updatedAt:FieldValue.serverTimestamp(),updatedBy:uid};
   const job={...changes,startsAt:Timestamp.fromMillis(changes.startsAt),endsAt:Timestamp.fromMillis(changes.endsAt),status:employeeIds.length?"assigned":"unassigned"};
   tx.create(ref,{...job,...meta,creationFingerprint:fingerprint});
   for(const day of dates)for(const employeeId of employeeIds)tx.create(db.collection("assignments").doc(),{jobId,employeeId,date:day,title:job.title,details:jt.assignmentDetails(job,day),status:"assigned",...meta});
   return {ok:true,jobId};
  }
  if(op==="dayOverview"){
   const [people,dayRows,leaveRows]=await Promise.all([
    tx.get(db.collection("users").where("active","==",true)),
    tx.get(db.collection("assignments").where("date","==",date)),
    tx.get(db.collection("leaveRequests").where("endDate",">=",date))
   ]);
   const roster=people.docs.map(p=>({...p.data(),id:p.id}));
   const assignments=dayRows.docs.map(a=>a.data());
   const known=new Set(roster.map(p=>p.id));
   const missing=[...new Set(assignments.filter(a=>a.status==="assigned"&&a.jobId&&typeof a.employeeId==="string"&&!a.employeeId.includes("/")&&!known.has(a.employeeId)).map(a=>a.employeeId))];
   const extra=await Promise.all(missing.map(id=>tx.get(db.doc("users/"+id))));
   return jt.dayOverview(date,[...roster,...extra.filter(p=>p.exists).map(p=>({...p.data(),id:p.id}))],assignments,leaveRows.docs.map(l=>l.data()));
  }
  const ref=db.doc("companyJobs/"+jobId),snap=await tx.get(ref),job=snap.data();
  if(!job||job.status==="cancelled")throw new HttpsError("failed-precondition","ไม่พบงานที่เปิดใช้งาน");
  const rev=jt.revision(job.updatedAt);
  if(op!=="team"&&expected!==rev)throw new HttpsError("aborted","กำหนดการหรือทีมถูกแก้ไขแล้ว กรุณาเปิดรายการใหม่");
  const linked=await tx.get(db.collection("assignments").where("jobId","==",jobId).limit(1501));
  if(linked.size>1500)throw new HttpsError("resource-exhausted","ประวัติงานมากเกินไป กรุณาติดต่อ Dev");
  const active=linked.docs.filter(x=>x.data().status==="assigned");
  if(active.length>jt.MAX_ACTIVE)throw new HttpsError("resource-exhausted","จำนวนการมอบหมายเกินขอบเขต");
  const meta={updatedAt:FieldValue.serverTimestamp(),updatedBy:uid};
  if(op==="edit"||op==="cancel"){
   if(op==="cancel"){
    for(const a of active)tx.update(a.ref,{status:"cancelled",...meta});
    tx.update(ref,{status:"cancelled",...meta});return {ok:true};
   }
   const moved=changes.startsAt!==job.startsAt.toMillis()||changes.endsAt!==job.endsAt.toMillis();
   const next={...changes,startsAt:Timestamp.fromMillis(changes.startsAt),endsAt:Timestamp.fromMillis(changes.endsAt),status:jt.nextStatus(changes.status,active.length)};
   const remaining=new Map(active.map(doc=>[doc.id,doc]));
   const current=active.map(doc=>doc.data());
   let target=current;
   if(moved&&active.length){
    const {planTeam}=await import("./reschedule.mjs");
    const oldDays=jt.creationDates({startsAt:job.startsAt.toMillis(),endsAt:job.endsAt.toMillis()});
    try{target=planTeam(oldDays,jt.creationDates(changes),current,jt.MAX_ACTIVE);}
    catch(e){throw new HttpsError("failed-precondition",e.message);}
   }
   // Retain matching employee/day documents and previously acknowledged conflicts.
   const added=[];
   for(const row of target){
    const doc=active.find(d=>remaining.has(d.id)&&d.data().date===row.date&&d.data().employeeId===row.employeeId);
    if(doc)remaining.delete(doc.id);
    else added.push(row);
   }
   if(moved&&target.length){
    const days=target.map(r=>r.date).sort();
    const [people,others,leaves]=await Promise.all([
     tx.get(db.collection("users").where("active","==",true)),
     tx.get(db.collection("assignments").where("date",">=",days[0]).where("date","<=",days.at(-1))),
     tx.get(db.collection("leaveRequests").where("endDate",">=",days[0]))
    ]);
    const roster=new Map(people.docs.map(d=>[d.id,d.data()]));
    const work=others.docs.map(d=>d.data()),leave=leaves.docs.map(d=>d.data());
    const jobs=await readAssignmentJobs(tx,work,jobId);
    for(const {employeeId,date} of target){
     const person=roster.get(employeeId);
     const isAdded=added.some(a=>a.employeeId===employeeId&&a.date===date);
     let warnings=[];
     if(isAdded){
      if(!jt.eligibleAssignee(person))throw new HttpsError("failed-precondition","มีพนักงานที่ไม่พร้อมรับงาน กรุณาตรวจสอบทีม");
      warnings=jt.warnings(employeeId,date,jobId,work,leave,next,jobs);
     }else{
      // Retained dates may now have a new time conflict. Keep previously
      // acknowledged overlaps, but do not silently introduce new ones.
      const before=new Set(jt.conflictingAssignments(employeeId,date,jobId,work,job,jobs));
      if(jt.conflictingAssignments(employeeId,date,jobId,work,next,jobs).some(a=>!before.has(a)))warnings=["เวลาทับซ้อนกับงานอื่น"];
     }
     if(warnings.length)throw new HttpsError("failed-precondition",(person?.code??employeeId)+" วันที่ "+date.split("-").reverse().join("/")+" "+warnings.join(" และ ")+" กรุณาตรวจสอบทีมก่อนเลื่อนงาน");
    }
   }
   for(const doc of active){
    if(remaining.has(doc.id))continue;
    const data=doc.data(),details=jt.assignmentDetails(next,data.date);
    if(data.title!==next.title||data.details!==details)tx.update(doc.ref,{title:next.title,details,...meta});
   }
   for(const {employeeId,date} of added){
    const data={jobId,employeeId,date,title:next.title,details:jt.assignmentDetails(next,date),status:"assigned",...meta};
    const old=[...remaining.values()].find(d=>d.data().employeeId===employeeId);
    if(old){remaining.delete(old.id);tx.update(old.ref,data);}
    else tx.create(db.collection("assignments").doc(),{...data,createdAt:meta.updatedAt,createdBy:uid});
   }
   for(const doc of remaining.values())tx.update(doc.ref,{status:"cancelled",...meta});
   tx.update(ref,{...next,...meta});return {ok:true};
  }
  if(!jt.onDay(job,date))throw new HttpsError("invalid-argument","วันที่อยู่นอกกำหนดการ");
  const [people,dayRows,leaveRows]=await Promise.all([tx.get(db.collection("users").where("active","==",true)),tx.get(db.collection("assignments").where("date","==",date)),tx.get(db.collection("leaveRequests").where("endDate",">=",date))]);
  const current=active.filter(a=>a.data().date===date);
  const previous=jt.dateOf(jt.dayStart(date)-jt.DAY);
  const currentIds=[...new Set(current.map(a=>a.data().employeeId))];
  const work=dayRows.docs.map(a=>a.data()),leave=leaveRows.docs.map(a=>a.data());
  const jobs=await readAssignmentJobs(tx,work,jobId);
  const roster=people.docs.filter(p=>jt.eligibleAssignee(p.data())).map(p=>({id:p.id,code:p.data().code,name:[p.data().firstName,p.data().lastName].filter(Boolean).join(" "),nickname:p.data().nickname??"",warnings:jt.warnings(p.id,date,jobId,work,leave,job,jobs)})).sort((a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true}));
  const valid=new Set(roster.map(p=>p.id));
  if(op==="team"){
   // Do not expose HR reasons, leave types, emails, or documents.
   const unavailable=currentIds.filter(id=>!valid.has(id));
   const extra=await Promise.all(unavailable.map(id=>tx.get(db.doc("users/"+id))));
   return {revision:rev,selected:currentIds,previous:[...new Set(active.filter(a=>a.data().date===previous).map(a=>a.data().employeeId))].filter(id=>valid.has(id)),people:[...roster,...extra.map(p=>({id:p.id,code:String(p.data()?.code??""),name:[p.data()?.firstName,p.data()?.lastName].filter(Boolean).join(" ")||"บัญชีเดิม",nickname:"",warnings:["ไม่พร้อมรับงานใหม่"],unavailable:true}))]};
  }
  if(employeeIds.some(id=>!valid.has(id)))throw new HttpsError("failed-precondition","มีพนักงานที่ไม่พร้อมรับงาน กรุณาโหลดทีมใหม่");
  const selected=new Set(employeeIds);
  if(roster.some(p=>selected.has(p.id)&&p.warnings.length)&&acknowledge!==true)throw new HttpsError("failed-precondition","พบงานซ้อนหรือวันลา กรุณาตรวจสอบและยืนยัน");
  const count=active.length-current.length+selected.size;
  if(count>jt.MAX_ACTIVE)throw new HttpsError("resource-exhausted","งานหนึ่งมีการมอบหมายได้สูงสุด 400 คน-วัน");
  const kept=new Set();
  for(const a of current){
   const id=a.data().employeeId;
   if(!selected.has(id)||kept.has(id))tx.update(a.ref,{status:"cancelled",...meta});else kept.add(id);
  }
  for(const id of selected)if(!kept.has(id))tx.set(db.collection("assignments").doc(),{jobId,employeeId:id,date,title:job.title,details:jt.assignmentDetails(job,date),status:"assigned",createdAt:FieldValue.serverTimestamp(),createdBy:uid,...meta});
  tx.update(ref,{status:jt.nextStatus(job.status,count),...meta});
  return {ok:true,count:selected.size};
 });
});
