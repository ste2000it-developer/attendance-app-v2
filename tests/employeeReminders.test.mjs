import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const Module=require('node:module');

test('the actual scheduled reminder skips office substitute but still reminds field on Monday',async()=>{
 const notifications=[];
 const originalLoad=Module._load,originalNow=Date.now;
 const employee=pattern=>({id:pattern,data:()=>({role:'employee',active:true,startDate:'2026-01-01',workPattern:pattern})});
 let jobs=[];
 let calendar={dates:['2026-12-05'],names:{'2026-12-05':'วันพ่อ'}};
 const db={
  doc:path=>({
   get:async()=>({data:()=>path==='companyHolidays/2026'?calendar:undefined}),
   create:async data=>notifications.push(data.uid),
  }),
  collection:name=>({where(){return this;},get:async()=>({docs:name==='users'?[employee('office'),employee('field')]:name==='companyJobs'?jobs:[]})}),
 };
 const stub={
  'firebase-functions/v2/https':{onCall:(_o,f)=>f,HttpsError:Error},
  'firebase-functions/v2/scheduler':{onSchedule:(_o,f)=>f},
  'firebase-functions/v2/firestore':{onDocumentWritten:()=>{}},
  'firebase-admin/app':{initializeApp:()=>{}},
  'firebase-admin/firestore':{getFirestore:()=>db,FieldValue:{serverTimestamp:()=>0}},
  'firebase-admin/messaging':{getMessaging:()=>({})},
  'firebase-admin/storage':{getStorage:()=>({})},
 };
 Module._load=function(name,...args){return Object.hasOwn(stub,name)?stub[name]:originalLoad.call(this,name,...args);};
 try{
  const {employeeAttendanceReminders}=require('../functions/index.js');
  const run=async date=>{
   notifications.length=0;
   const scheduled=Date.parse(date+'T07:55:00+07:00');
   Date.now=()=>scheduled;
   await employeeAttendanceReminders({scheduleTime:new Date(scheduled).toISOString()});
   return [...notifications];
  };
  assert.deepEqual(await run('2026-12-05'),[]);
  assert.deepEqual(await run('2026-12-07'),['field']);
  // A published explicit Saturday substitute is also scoped automatically.
  calendar={dates:[...calendar.dates,'2026-12-07'],names:{...calendar.names,'2026-12-07':'ชดเชยวันพ่อ'}};
  assert.deepEqual(await run('2026-12-07'),['field']);
  assert.deepEqual(await run('2026-12-08'),['office','field']);
  // Even a duplicate holiday job for the same substitute remains office-only.
  const event=(title)=>({data:()=>({title,status:'assigned',startsAt:{toMillis:()=>Date.parse('2026-12-07T08:00:00+07:00')},endsAt:{toMillis:()=>Date.parse('2026-12-07T17:00:00+07:00')}})});
  jobs=[event('ชดเชยวันพ่อแห่งชาติ')];
  assert.deepEqual(await run('2026-12-07'),['field']);
  jobs.push(event('Outing บริษัท'));
  assert.deepEqual(await run('2026-12-07'),[]);
 }finally{Module._load=originalLoad;Date.now=originalNow;}
});

test('New Year greeting follows Bangkok midnight, is sent once per year and preserves OT reminders',async()=>{
 const originalLoad=Module._load,originalNow=Date.now;
 const modulePath=require.resolve('../functions/index.js');
 const claimed=new Set(),sent=[];
 const people={office:{role:'employee',active:true},field:{role:'engineer',active:true},dev:{role:'dev',active:true},offline:{role:'employee',active:true},inactive:{role:'employee',active:false},admin:{role:'admin',active:true}};
 const device=uid=>({data:()=>({active:true,token:uid+'-'.repeat(48)})});
 const db={
  doc:path=>({
   get:async()=>({data:()=>path.startsWith('users/')?people[path.slice(6)]:path==='attendanceState/field'?{open:true,date:'2026-12-31'}:path==='attendance/field/days/2026-12-31'?{checkIn:true}:undefined}),
   create:async()=>{if(claimed.has(path))throw Object.assign(new Error('already exists'),{code:6});claimed.add(path);},
  }),
  collection:name=>({uid:null,where(_key,_op,value){this.uid=value;return this;},get:async function(){return {docs:name==='users'?Object.entries(people).map(([id,p])=>({id,data:()=>p})):name==='employeePushDevices'&&this.uid!=='offline'?[device(this.uid)]:[]};}}),
 };
 const stub={
  'firebase-functions/v2/https':{onCall:(_o,f)=>f,HttpsError:Error},
  'firebase-functions/v2/scheduler':{onSchedule:(_o,f)=>f},
  'firebase-functions/v2/firestore':{onDocumentWritten:()=>{}},
  'firebase-admin/app':{initializeApp:()=>{}},
  'firebase-admin/firestore':{getFirestore:()=>db,FieldValue:{serverTimestamp:()=>0}},
  'firebase-admin/messaging':{getMessaging:()=>({sendEachForMulticast:async message=>{sent.push(message);return {successCount:message.tokens.length,responses:message.tokens.map(()=>({success:true}))};}})},
  'firebase-admin/storage':{getStorage:()=>({})},
 };
 Module._load=function(name,...args){return Object.hasOwn(stub,name)?stub[name]:originalLoad.call(this,name,...args);};
 delete require.cache[modulePath];
 try{
  const {employeeAttendanceReminders}=require(modulePath);
  const run=async (iso,delay=0)=>{Date.now=()=>Date.parse(iso)+delay;await employeeAttendanceReminders({scheduleTime:iso});};
  const greetings=()=>sent.filter(m=>m.data.tag.startsWith('new-year-'));
  await run('2026-12-31T16:55:00Z'); // 23:55 in Thailand
  assert.equal(greetings().length,0);
  await run('2026-12-31T17:00:00Z'); // 00:00 on 1 January in Thailand
  assert.equal(greetings().length,3);
  assert.deepEqual(greetings().map(m=>m.tokens[0].split('-')[0]).sort(),['dev','field','office']);
  assert.ok(greetings().every(m=>m.data.tag==='new-year-2027'&&m.notification.title==='🎉 สวัสดีปีใหม่ 2027!'&&m.notification.body.includes('ทีม STE')));
  assert.ok(sent.some(m=>m.data.tag==='ot-2027-01-01-0'));
  await run('2026-12-31T17:00:00Z',30000); // duplicate scheduler invocation
  await run('2026-12-31T17:05:00Z');
  await run('2027-01-01T17:00:00Z');
  assert.equal(greetings().length,3);
  await run('2027-12-31T17:00:00Z'); // next year
  assert.equal(greetings().filter(m=>m.data.tag==='new-year-2028').length,3);
  await run('2028-12-31T17:00:00Z',11*60000); // stale delivery, no late blast
  assert.equal(greetings().length,6);
 }finally{Module._load=originalLoad;Date.now=originalNow;delete require.cache[modulePath];}
});

test('Dev New Year test targets only the current registered device; live greeting stays independent',async()=>{
 const originalLoad=Module._load,originalNow=Date.now,modulePath=require.resolve('../functions/index.js');
 let now=Date.parse('2026-12-31T16:55:00Z');
 const token='dev-'+ 'a'.repeat(48),otherDevice='dev-'+ 'b'.repeat(48),employeeToken='emp-'+ 'c'.repeat(48);
 const people={dev:{role:'dev',active:true},employee:{role:'employee',active:true},inactive:{role:'dev',active:false}};
 const devices=[{uid:'dev',active:true,token},{uid:'dev',active:true,token:otherDevice},{uid:'employee',active:true,token:employeeToken}];
 const testRecords=new Map(),claims=new Set(),sent=[];
 const db={
  doc:path=>({path,get:async()=>({data:()=>path.startsWith('users/')?people[path.slice(6)]:testRecords.get(path)}),create:async()=>{if(claims.has(path))throw Object.assign(new Error('already exists'),{code:6});claims.add(path);}}),
  collection:name=>({uid:null,where(_field,_op,value){this.uid=value;return this;},async get(){return {docs:name==='users'?Object.entries(people).map(([id,p])=>({id,data:()=>p})):name==='employeePushDevices'?devices.filter(d=>d.uid===this.uid).map(d=>({data:()=>d})):[]};}}),
  runTransaction:async fn=>fn({get:ref=>ref.get(),set:(ref,value)=>testRecords.set(ref.path,value)}),
 };
 class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
 const stub={
  'firebase-functions/v2/https':{onCall:(_o,f)=>f,HttpsError},
  'firebase-functions/v2/scheduler':{onSchedule:(_o,f)=>f},
  'firebase-functions/v2/firestore':{onDocumentWritten:()=>{}},
  'firebase-admin/app':{initializeApp:()=>{}},
  'firebase-admin/firestore':{getFirestore:()=>db,FieldValue:{serverTimestamp:()=>{const at=now;return {toMillis:()=>at};}}},
  'firebase-admin/messaging':{getMessaging:()=>({sendEachForMulticast:async message=>{sent.push(message);return {successCount:message.tokens.length,responses:message.tokens.map(()=>({success:true}))};}})},
  'firebase-admin/storage':{getStorage:()=>({})},
 };
 const request=(uid,deviceToken)=>({auth:{uid,token:{email_verified:true,firebase:{sign_in_provider:'google.com'}}},data:{token:deviceToken,uid:'employee'}});
 Module._load=function(name,...args){return Object.hasOwn(stub,name)?stub[name]:originalLoad.call(this,name,...args);};
 delete require.cache[modulePath];Date.now=()=>now;
 try{
  const {testNewYearPush,employeeAttendanceReminders}=require(modulePath);
  await assert.rejects(()=>testNewYearPush({data:{token}}),{code:'unauthenticated'});
  await assert.rejects(()=>testNewYearPush(request('employee',token)),{code:'permission-denied'});
  await assert.rejects(()=>testNewYearPush(request('inactive',token)),{code:'permission-denied'});
  await assert.rejects(()=>testNewYearPush(request('dev','invalid')),{code:'invalid-argument'});
  assert.equal(sent.length,0);
  assert.equal((await testNewYearPush(request('dev',employeeToken))).sent,0);
  assert.equal(sent.length,0);
  now+=60000;
  assert.deepEqual(await testNewYearPush(request('dev',token)),{sent:1,devices:1,errors:[]});
  assert.deepEqual(sent[0].tokens,[token]);
  assert.match(sent[0].data.tag,/^test-new-year-\d+$/);
  const preview=sent[0].notification;
  assert.equal(preview.title,'🎉 สวัสดีปีใหม่ 2027!');
  assert.equal(claims.size,0);
  await assert.rejects(()=>testNewYearPush(request('dev',token)),{code:'resource-exhausted'});
  now=Date.parse('2026-12-31T17:00:00Z');
  await employeeAttendanceReminders({scheduleTime:new Date(now).toISOString()});
  const live=sent.filter(m=>m.data.tag==='new-year-2027');
  assert.equal(live.length,2);
  assert.deepEqual(live.flatMap(m=>m.tokens).sort(),[token,otherDevice,employeeToken].sort());
  assert.ok(live.every(m=>m.notification.title===preview.title&&m.notification.body===preview.body));
  assert.equal(claims.size,2);
 }finally{Module._load=originalLoad;Date.now=originalNow;delete require.cache[modulePath];}
});
