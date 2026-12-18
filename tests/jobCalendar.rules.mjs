import fs from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {collection,doc,setDoc,getDoc,getDocs,updateDoc,deleteDoc,serverTimestamp,Timestamp,query,where} from 'firebase/firestore';
// Run with the Firestore emulator and @firebase/rules-unit-testing installed.
// Uses a demo project only; never targets production.
const env=await initializeTestEnvironment({projectId:'demo-ste-calendar',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
const token={email_verified:true, firebase:{sign_in_provider:'google.com'}};
const users={eng:{role:'engineer',active:true,code:'E001'},dev:{role:'dev',active:true,code:'D001'},emp:{role:'employee',active:true,code:'A001'},admin:{role:'admin',active:true,code:'A002'},inactive:{role:'engineer',active:false,code:'E002'},nocode:{role:'engineer',active:true,code:''}};
try{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>{for(const [uid,p] of Object.entries(users))await setDoc(doc(c.firestore(),'users',uid),p);});
 const db=id=>env.authenticatedContext(id,token).firestore();
 const eng=db('eng'), dev=db('dev'), ref=doc(eng,'companyJobs','job1');
 const start=Timestamp.fromDate(new Date('2026-12-17T12:00:00Z')),end=Timestamp.fromDate(new Date('2026-12-18T00:00:00Z'));
 const valid={title:'test',project:'project',location:'site',details:'',status:'unassigned',startsAt:start,endsAt:end,createdAt:serverTimestamp(),createdBy:'eng',updatedAt:serverTimestamp(),updatedBy:'eng'};
 const update={updatedAt:serverTimestamp(),updatedBy:'eng'};
 await assertSucceeds(setDoc(ref,valid));
 await assertSucceeds(getDocs(query(collection(eng,'companyJobs'),where('startsAt','>=',start),where('startsAt','<',end))));
 await assertSucceeds(getDoc(doc(dev,'companyJobs','job1')));
 await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(),'companyJobs')));
 for(const uid of ['emp','admin','inactive','nocode']){
  if(['emp','admin','nocode'].includes(uid))await assertSucceeds(getDoc(doc(db(uid),'companyJobs','job1')));else await assertFails(getDoc(doc(db(uid),'companyJobs','job1')));
  await assertFails(setDoc(doc(db(uid),'companyJobs',uid),{...valid,createdBy:uid,updatedBy:uid}));
  await assertFails(updateDoc(doc(db(uid),'companyJobs','job1'),{title:'bad',updatedAt:serverTimestamp(),updatedBy:uid}));
 }
 await assertFails(setDoc(doc(eng,'companyJobs','spoof'),{...valid,createdBy:'dev'}));
 await assertFails(setDoc(doc(eng,'companyJobs','badstatus'),{...valid,status:'completed'}));
 await assertFails(setDoc(doc(eng,'companyJobs','badtime'),{...valid,endsAt:start}));
 await assertFails(updateDoc(ref,{...update,createdBy:'dev'}));
 await assertFails(updateDoc(ref,{...update,createdAt:Timestamp.fromMillis(0)}));
 await assertFails(updateDoc(ref,{...update,title:123}));
 await assertFails(updateDoc(ref,{...update,details:'x'.repeat(2001)}));
 await assertFails(updateDoc(ref,{...update,extra:true}));
 await assertFails(updateDoc(ref,{...update,endsAt:Timestamp.fromMillis(start.toMillis()+367*86400000)}));
 await assertFails(updateDoc(ref,{...update,updatedBy:'dev'}));
 await assertFails(updateDoc(ref,{...update,updatedAt:Timestamp.fromMillis(0)}));
 await assertFails(updateDoc(ref,{...update,status:'assigned'}));
 await assertFails(updateDoc(doc(dev,'companyJobs','job1'),{status:'in_progress',updatedAt:serverTimestamp(),updatedBy:'dev'}));
 await assertFails(updateDoc(ref,{...update,status:'completed'}));
 await assertFails(updateDoc(ref,{...update,status:'cancelled',title:'changed'}));
 await assertFails(updateDoc(ref,{...update,status:'cancelled'}));
 await assertFails(updateDoc(ref,{...update,status:'unassigned'}));
 await assertFails(deleteDoc(ref));
 await assertFails(getDocs(collection(eng,'leaveRequests')));
 await assertFails(getDocs(collection(eng,'users')));
 console.log('Company job rules: all allow/deny checks passed');
}finally{await env.cleanup()}
