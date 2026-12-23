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
