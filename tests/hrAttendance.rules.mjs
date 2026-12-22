import fs from 'node:fs';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,getDoc,getDocs,collection,writeBatch,serverTimestamp,Timestamp,GeoPoint} from 'firebase/firestore';
import {bangkokInstant,toThaiDate,nextThaiDay} from '../src/domain/attendanceRules.ts';
const env=await initializeTestEnvironment({projectId:'demo-ste-hr-time',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
const today=toThaiDate(Date.now()), yesterday=nextThaiDay(today,-1);
const ts=(d,t)=>Timestamp.fromMillis(bangkokInstant(d,t));
const now=ts(today,'00:00'), past=ts(yesterday,'08:00'), pastOut=ts(yesterday,'17:00');
const base={active:true,firstName:'Test',lastName:'Time',nickname:'',department:'Field',position:'Tech',startDate:'2020-01-01',workPattern:'field'};
const people={hr:{role:'employee',roles:['employee','admin']},worker:{role:'employee'},other:{role:'employee'},pair:{role:'employee'},partial:{role:'employee'},blocked:{role:'employee'},inactive:{role:'admin',active:false}};
const instances=new Map();
const db=id=>{if(!instances.has(id))instances.set(id,env.authenticatedContext(id,{email:id+'@example.invalid',email_verified:true,firebase:{sign_in_provider:'google.com'}}).firestore());return instances.get(id);};
const row=(database,uid,date)=>doc(database,'attendance',uid,'days',date);
const state=(database,uid)=>doc(database,'attendanceState',uid);
const correction=(actor,uid,date,beforeIn,beforeOut,afterIn,afterOut,{open,close,skipAudit=false,reason='ลืมตอก',extra={},actorUid=actor,reviewed=!!afterIn&&!!afterOut,prevIn=false,prevOut=false,update=false}={})=>{
 const database=db(actor),r=row(database,uid,date),a=doc(collection(r,'corrections')),batch=writeBatch(database);
 const changed=(a,b)=>a===null||b===null?a!==b:!a.isEqual(b);
 const patch={checkIn:afterIn,checkOut:afterOut,hrCorrectedIn:prevIn||changed(beforeIn,afterIn),hrCorrectedOut:prevOut||changed(beforeOut,afterOut),hrReviewed:reviewed,hrReviewedAt:serverTimestamp(),hrReviewedBy:actorUid,correctionId:a.id,...extra};
 if(update)batch.update(r,patch);else batch.set(r,patch);
 if(!skipAudit)batch.set(a,{beforeIn,beforeOut,afterIn,afterOut,actorUid,actorEmail:actor+'@example.invalid',reason,changedAt:serverTimestamp()});
 if(open)batch.set(state(database,uid),{date,open:true});
 if(close)batch.update(state(database,uid),{open:false});
 return batch.commit();
};
try{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>{
   for(const [uid,p] of Object.entries(people))await setDoc(doc(c.firestore(),'users',uid),{...base,code:uid.toUpperCase(),email:uid+'@example.invalid',...p});
   await setDoc(state(c.firestore(),'blocked'),{date:yesterday,open:true});
   await setDoc(row(c.firestore(),'blocked',yesterday),{checkIn:past,checkOut:null});
   await setDoc(row(c.firestore(),'other',yesterday),{checkIn:past,checkOut:null,inPoint:new GeoPoint(13,100),inAccuracy:5,inSiteId:'original'});
 });
 // Today, an HR check-in is allowed only with an atomic, audited open state.
 await assertFails(correction('hr','worker',today,null,null,now,null));
 await assertFails(correction('worker','worker',today,null,null,now,null,{open:true}));
 await assertFails(correction('inactive','worker',today,null,null,now,null,{open:true}));
 await assertFails(correction('hr','worker',today,null,null,now,null,{open:true,skipAudit:true}));
 await assertFails(correction('hr','worker',today,null,null,now,null,{open:true,reviewed:true}));
 await assertFails(correction('hr','worker',today,null,null,now,null,{open:true,actorUid:'worker'}));
 await assertFails(correction('hr','worker',today,null,null,now,null,{open:true,reason:'x'.repeat(501)}));
 await assertFails(correction('hr','worker',today,null,null,now,null,{open:true,extra:{inSiteId:'fake'}}));
 await assertFails(correction('hr','blocked',today,null,null,now,null,{open:true}));
 await assertFails(setDoc(state(db('hr'),'worker'),{date:today,open:true}));
 await assertSucceeds(correction('hr','worker',today,null,null,now,null,{open:true}));
 const workerRow=row(db('worker'),'worker',today);
 assert.equal((await getDoc(workerRow)).data().hrReviewed,false);
 assert.equal((await getDoc(state(db('worker'),'worker'))).data().open,true);
 // Employee can punch out normally; no GPS data is fabricated at check-in.
 const b=writeBatch(db('worker'));
 b.update(workerRow,{checkOut:serverTimestamp(),outPoint:new GeoPoint(13,100),outAccuracy:5,outSiteId:null});
 b.update(state(db('worker'),'worker'),{open:false});
 await assertSucceeds(b.commit());
 assert.equal((await getDoc(state(db('worker'),'worker'))).data().open,false);
 await assertFails(getDocs(collection(workerRow,'corrections')));
 // HR can fill both slots today without opening a shift.
 await assertSucceeds(correction('hr','pair',today,null,null,now,now));
 // Past partial out time is valid without a state document; fill in later.
 await assertSucceeds(correction('hr','partial',yesterday,null,null,null,pastOut));
 await assertFails(correction('hr','partial',yesterday,null,pastOut,past,null,{update:true,prevOut:true}));
 await assertSucceeds(correction('hr','partial',yesterday,null,pastOut,past,pastOut,{update:true,prevOut:true}));
 // Correcting an existing record cannot erase original GPS evidence.
 await assertFails(correction('hr','other',yesterday,past,null,past,pastOut,{update:true,extra:{inSiteId:'fake'}}));
 await assertSucceeds(correction('hr','other',yesterday,past,null,past,pastOut,{update:true}));
 assert.equal((await getDoc(row(db('hr'),'other',yesterday))).data().inSiteId,'original');
 // HR close of a prior open shift.
 await assertFails(correction('hr','blocked',yesterday,past,null,past,pastOut,{update:true}));
 await assertSucceeds(correction('hr','blocked',yesterday,past,null,past,pastOut,{update:true,close:true}));
 // Future or unauthorized writes and unauthenticated reads must fail.
 await assertFails(correction('hr','other',nextThaiDay(today,1),null,null,ts(nextThaiDay(today,1),'08:00'),null));
 await assertFails(correction('other','pair',yesterday,null,null,past,pastOut));
 await assertFails(getDoc(row(env.unauthenticatedContext().firestore(),'pair',today)));
 const hist=await getDocs(collection(row(db('hr'),'partial',yesterday),'corrections'));
 assert.equal(hist.size,2);
 await assertFails(updateDoc(hist.docs[0].ref,{reason:'changed'}));
 console.log('PASS HR additions, role and audit validation, state transitions, employee GPS checkout, immutable evidence');
}finally{await env.cleanup();}
