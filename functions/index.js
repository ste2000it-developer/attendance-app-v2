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
const validAccount=p=>p?.active===true&&["employee","dev"].includes(p.role);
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
async function send(uid,title,body,tag,diagnostics=null){
  if(!validAccount((await db.doc("users/"+uid).get()).data()))return 0;
  const snap=await db.collection("employeePushDevices").where("uid","==",uid).get();
  const devices=snap.docs.filter(d=>d.data().active===true&&(validToken(d.data().token)||validFid(d.data().fid)));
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

// Company Calendar synchronization. Explicit read-only scope; no key files or public iCal.
const {GoogleAuth}=require("google-auth-library");
const {collectHolidays,validMode,fingerprint,calendarContents,changes}=require("./company-calendar");
const calendarServiceAccount="326802240648-compute@developer.gserviceaccount.com";
const companyCalendarId="91d674740a4f5a7268fb6d122a4d372d45521e1187f0292c388c4e4a5b0a721c@group.calendar.google.com";
const calendarAuth=new GoogleAuth({scopes:["https://www.googleapis.com/auth/calendar.events.readonly"]});
const calendarOptions={region,serviceAccount:calendarServiceAccount,timeoutSeconds:120};
async function calendarAdmin(request){
 const uid=request.auth?.uid;
 if(!uid||request.auth.token.email_verified!==true||request.auth.token.firebase?.sign_in_provider!=="google.com")throw new HttpsError("unauthenticated","กรุณาเข้าสู่ระบบใหม่");
 const person=(await db.doc("users/"+uid).get()).data();
 if(person?.active!==true||!["admin","dev"].includes(person.role))throw new HttpsError("permission-denied","เฉพาะ Admin และ Dev เท่านั้น");
 return uid;
}
function calendarYear(value){
 const year=String(value??"");
 const now=Number(dateOf(Date.now()).slice(0,4));
 if(!/^20\d{2}$/.test(year)||Number(year)<2026||Number(year)>now+1)throw new HttpsError("invalid-argument","ปีปฏิทินไม่ถูกต้อง");
 return year;
}
async function readCalendar(year,mode){
 try{
  const client=await calendarAuth.getClient();
  const events=[];let pageToken;
  for(let page=0;page<40;page++){
   const params={timeMin:year+"-01-01T00:00:00+07:00",timeMax:String(Number(year)+1)+"-01-01T00:00:00+07:00",singleEvents:true,showDeleted:false,timeZone:"Asia/Bangkok",maxResults:2500,fields:"accessRole,nextPageToken,items(summary,status,visibility,start(date,dateTime),end(date,dateTime))",...(pageToken?{pageToken}:{})};
   const {data}=await client.request({url:"https://www.googleapis.com/calendar/v3/calendars/"+encodeURIComponent(companyCalendarId)+"/events",params,timeout:20000});
   if(!["reader","writer","owner"].includes(data.accessRole))throw new HttpsError("failed-precondition","บัญชีระบบต้องมีสิทธิ์ดูรายละเอียดกิจกรรมทั้งหมด");
   events.push(...(data.items??[]));
   if(!data.nextPageToken)return collectHolidays(events,year,mode);
   pageToken=data.nextPageToken;
  }
  throw new HttpsError("resource-exhausted","กิจกรรมมากเกินไป ระบบยังไม่ได้แก้ไขข้อมูล");
 }catch(e){
  if(e instanceof HttpsError)throw e;
  const code=e.response?.status??e.code;
  console.error("Calendar read failed",String(code??"unknown"));
  if(code===403||code===404||code===401)throw new HttpsError("failed-precondition","อ่าน Google Calendar ไม่ได้ กรุณาตรวจ Calendar ID, การแชร์ปฏิทิน และ Google Calendar API");
  throw new HttpsError("unavailable","ไม่สามารถอ่าน Google Calendar ได้ ข้อมูลวันหยุดเดิมยังอยู่");
 }
}
const configRef=year=>db.doc("calendarSyncConfig/"+year);
const holidayRef=year=>db.doc("companyHolidays/"+year);
const revision=snap=>snap.updateTime?String(snap.updateTime.seconds)+":"+String(snap.updateTime.nanoseconds):"missing";
const previewKey=(year,mode,result,old)=>fingerprint({year,mode,result,old:revision(old)});
const holidayPayload=result=>({dates:result.dates,names:result.names,source:"google-calendar",coverageFrom:result.coverageFrom,coverageTo:result.coverageTo,updatedAt:FieldValue.serverTimestamp()});
exports.previewCompanyCalendar=onCall(calendarOptions,async request=>{
 await calendarAdmin(request);
 const year=calendarYear(request.data?.year),mode=request.data?.mode;
 if(!validMode(mode))throw new HttpsError("invalid-argument","รูปแบบนำเข้าไม่ถูกต้อง");
 const [result,old,config]=await Promise.all([readCalendar(year,mode),holidayRef(year).get(),configRef(year).get()]);
 return {...result,changes:changes(old.data(),result),previewKey:previewKey(year,mode,result,old),autoEnabled:config.data()?.enabled===true,autoMode:config.data()?.mode??null};
});
exports.syncCompanyCalendar=onCall(calendarOptions,async request=>{
 const uid=await calendarAdmin(request);
 const year=calendarYear(request.data?.year),mode=request.data?.mode,key=request.data?.previewKey;
 if(!validMode(mode)||typeof key!=="string"||! /^[a-f0-9]{64}$/.test(key))throw new HttpsError("invalid-argument","กรุณาตรวจสอบรายการก่อนซิงค์");
 const result=await readCalendar(year,mode);
 if(!result.dates.length||result.hidden)throw new HttpsError("failed-precondition","ไม่พบวันหยุด หรือมีกิจกรรมที่ไม่สามารถอ่านรายละเอียดได้ ระบบยังไม่ได้แก้ไขข้อมูลเดิม");
 await db.runTransaction(async tx=>{
  const old=await tx.get(holidayRef(year));
  if(previewKey(year,mode,result,old)!==key)throw new HttpsError("aborted","ปฏิทินมีการเปลี่ยนแปลง กรุณาดึงรายการใหม่ก่อนยืนยัน");
  tx.set(holidayRef(year),holidayPayload(result));
  tx.set(configRef(year),{enabled:true,mode,approvedBy:uid,approvedAt:FieldValue.serverTimestamp(),lastCheckedAt:FieldValue.serverTimestamp()});
 });
 return {count:result.dates.length,autoEnabled:true};
});
exports.companyCalendarHourly=onSchedule({...calendarOptions,schedule:"0 * * * *",timeZone:"Asia/Bangkok"},async()=>{
 const current=Number(dateOf(Date.now()).slice(0,4));
 for(const year of [String(current),String(current+1)]){
  const config=await configRef(year).get(),mode=config.data()?.mode;
  if(config.data()?.enabled!==true||!validMode(mode))continue;
  try{
   const old=await holidayRef(year).get();
   const result=await readCalendar(year,mode);
   if(!result.dates.length||result.hidden)throw new Error("empty or hidden calendar");
   await db.runTransaction(async tx=>{
    const [freshConfig,freshOld]=await Promise.all([tx.get(configRef(year)),tx.get(holidayRef(year))]);
    if(revision(freshConfig)!==revision(config)||revision(freshOld)!==revision(old))return;
    if(fingerprint(calendarContents(old.data()))!==fingerprint(calendarContents({...result,source:"google-calendar"})))tx.set(holidayRef(year),holidayPayload(result));
    tx.update(configRef(year),{lastCheckedAt:FieldValue.serverTimestamp()});
   });
  }catch(e){console.error("Company calendar hourly sync failed",year,e.code??"unknown");}
 }
});
