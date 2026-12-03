const {onCall,HttpsError}=require("firebase-functions/v2/https");
const {onSchedule}=require("firebase-functions/v2/scheduler");
const {onDocumentWritten}=require("firebase-functions/v2/firestore");
const {initializeApp}=require("firebase-admin/app");
const {getFirestore,FieldValue}=require("firebase-admin/firestore");
const {getMessaging}=require("firebase-admin/messaging");
const {createHash}=require("node:crypto");
initializeApp();
const db=getFirestore(), region="asia-southeast1";
const home="https://ste2000it-developer.github.io/attendance-app-v2/";
const validAccount=p=>p?.active===true&&["employee","dev"].includes(p.role);
const dateOf=(ms)=>new Date(ms+7*3600000).toISOString().slice(0,10);
const hash=v=>createHash("sha256").update(v).digest("hex");
async function employee(request){
  const uid=request.auth?.uid;
  if(!uid||request.auth.token.email_verified!==true||request.auth.token.firebase?.sign_in_provider!=="google.com")throw new HttpsError("unauthenticated","กรุณาเข้าสู่ระบบ");
  if(!validAccount((await db.doc("users/"+uid).get()).data()))throw new HttpsError("permission-denied","ไม่มีสิทธิ์");
  return uid;
}
exports.registerEmployeeDevice=onCall({region},async request=>{
  const uid=await employee(request),fid=String(request.data?.fid||"");
  if(!/^[A-Za-z0-9_-]{16,128}$/.test(fid))throw new HttpsError("invalid-argument","FID ไม่ถูกต้อง");
  // One installation belongs to only one signed-in user.
  await db.doc("employeePushDevices/"+hash(fid)).set({uid,fid,active:true,updatedAt:FieldValue.serverTimestamp()});
  return {ok:true};
});
exports.disableEmployeeDevice=onCall({region},async request=>{
  const uid=await employee(request),fid=String(request.data?.fid||"");
  if(!/^[A-Za-z0-9_-]{16,128}$/.test(fid))throw new HttpsError("invalid-argument","FID ไม่ถูกต้อง");
  const ref=db.doc("employeePushDevices/"+hash(fid));
  await db.runTransaction(async tx=>{const row=await tx.get(ref);if(row.data()?.uid===uid)tx.delete(ref);});
  return {ok:true};
});
async function send(uid,title,body,tag,diagnostics=null){
  if(!validAccount((await db.doc("users/"+uid).get()).data()))return 0;
  const snap=await db.collection("employeePushDevices").where("uid","==",uid).get();
  const devices=snap.docs.filter(d=>d.data().active===true&&typeof d.data().fid==="string");
  if(diagnostics)diagnostics.devices=devices.length;
  let success=0;
  for(let i=0;i<devices.length;i+=500){
    const group=devices.slice(i,i+500);
    const result=await getMessaging().sendEachForMulticast({fids:group.map(d=>d.data().fid),notification:{title,body},data:{tag,url:home},webpush:{headers:{Urgency:"high",TTL:"300"},notification:{tag},fcmOptions:{link:home}}});
    success+=result.successCount;
    await Promise.all(result.responses.map(async(r,j)=>{
      if(r.success)return;
      const code=r.error?.code||'messaging/unknown-error';
      if(diagnostics&&!diagnostics.errors.includes(code))diagnostics.errors.push(code);
      console.warn('FCM delivery rejected',code);
      if(!/(registration-token-not-registered|invalid-registration-token)/.test(code))return;
      const row=group[j];
      await db.runTransaction(async tx=>{const fresh=await tx.get(row.ref);if(fresh.data()?.uid===uid&&fresh.data()?.fid===row.data().fid)tx.delete(row.ref);});
    }));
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
  const holiday=(await db.doc("companyHolidays/"+date.slice(0,4)).get()).data();
  const known=Array.isArray(holiday?.dates);
  const weekday=local.getUTCDay();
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
    if(!slot||!known||holiday.dates.includes(date)||weekday===0||(person.workPattern==="office"&&weekday===6)||person.startDate>date)continue;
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
