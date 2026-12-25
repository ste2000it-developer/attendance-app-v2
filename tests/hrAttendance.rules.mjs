import fs from 'node:fs';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,getDoc,getDocs,collection,writeBatch,serverTimestamp,Timestamp,GeoPoint,deleteField,deleteDoc} from 'firebase/firestore';
import {bangkokInstant,toThaiDate,nextThaiDay} from '../src/domain/attendanceRules.ts';
const env=await initializeTestEnvironment({projectId:'demo-ste-hr-time',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
const today=toThaiDate(Date.now()), yesterday=nextThaiDay(today,-1);
const ts=(d,t)=>Timestamp.fromMillis(bangkokInstant(d,t));
const now=ts(today,'00:00'), past=ts(yesterday,'08:00'), pastOut=ts(yesterday,'17:00');
const base={active:true,firstName:'Test',lastName:'Time',nickname:'',department:'Field',position:'Tech',startDate:'2020-01-01',workPattern:'field'};
const people={hr:{role:'employee',roles:['employee','admin']},worker:{role:'employee'},other:{role:'employee'},pair:{role:'employee'},partial:{role:'employee'},blocked:{role:'employee'},inactive:{role:'admin',active:false},remove:{role:'employee'},repunch:{role:'employee'},previous:{role:'employee'},legacy:{role:'employee'},legacyOut:{role:'employee'}};
const instances=new Map();
const db=id=>{if(!instances.has(id))instances.set(id,env.authenticatedContext(id,{email:id+'@example.invalid',email_verified:true,firebase:{sign_in_provider:'google.com'}}).firestore());return instances.get(id);};
const row=(database,uid,date)=>doc(database,'attendance',uid,'days',date);
const state=(database,uid)=>doc(database,'attendanceState',uid);
const correction=(actor,uid,date,beforeIn,beforeOut,afterIn,afterOut,{open,close,skipAudit=false,reason='ลืมตอก',extra={},actorUid=actor,reviewed=!!afterIn&&!!afterOut,prevIn=false,prevOut=false,update=false}={})=>{
 const database=db(actor),r=row(database,uid,date),a=doc(collection(r,'corrections')),batch=writeBatch(database);
 const changed=(a,b)=>a===null||b===null?a!==b:!a.isEqual(b);
 const patch={checkIn:afterIn,checkOut:afterOut,hrCorrectedIn:prevIn||changed(beforeIn,afterIn),hrCorrectedOut:prevOut||changed(beforeOut,afterOut),hrReviewed:reviewed,hrReviewedAt:serverTimestamp(),hrReviewedBy:actorUid,correctionId:a.id,
   ...(beforeIn&&afterIn===null?{manualIn:deleteField(),manualInAt:deleteField(),lateExemptionReason:deleteField(),lateExemptedAt:deleteField(),lateExemptedBy:deleteField()}:{}),
   ...(beforeOut&&afterOut===null?{manualOut:deleteField(),manualOutAt:deleteField()}:{}),...extra};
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
   await setDoc(row(c.firestore(),'remove',yesterday),{checkIn:past,checkOut:pastOut,manualIn:true,manualOut:true,manualInAt:past,manualOutAt:pastOut,hrReviewed:true,lateExemptionReason:'approved',lateExemptedBy:'hr',lateExemptedAt:past,inPoint:new GeoPoint(13,100),inAccuracy:5,inSiteId:'original'});
   await setDoc(row(c.firestore(),'repunch',today),{checkIn:now,checkOut:null,inPoint:new GeoPoint(13,100),inAccuracy:5,inSiteId:'site'});
   await setDoc(state(c.firestore(),'repunch'),{date:today,open:true});
   await setDoc(row(c.firestore(),'previous',yesterday),{checkIn:past,checkOut:null});
   await setDoc(state(c.firestore(),'previous'),{date:yesterday,open:true});
   await setDoc(row(c.firestore(),'legacy',yesterday),{checkIn:past,checkOut:pastOut,manualIn:true,manualOut:true});
   await setDoc(row(c.firestore(),'legacyOut',yesterday),{checkIn:null,checkOut:pastOut,manualOut:true});
   await setDoc(doc(c.firestore(),'workSites','site'),{name:'Site',point:new GeoPoint(13,100),radiusMeters:500,enabled:true,kind:'site'});
 });
 // Employee backfill creation and updates (including older installed clients)
 // are rejected. Existing backfilled rows remain readable and unchanged.
 const workerDb=db('worker');
 await assertFails(setDoc(row(workerDb,'worker',yesterday),{checkIn:past,checkOut:null,manualIn:true,manualInAt:serverTimestamp()}));
 await assertFails(setDoc(row(workerDb,'worker',yesterday),{checkIn:null,checkOut:pastOut,manualOut:true,manualOutAt:serverTimestamp()}));
 const manualToday=writeBatch(workerDb);
 manualToday.set(row(workerDb,'worker',today),{checkIn:now,checkOut:null,manualIn:true,manualInAt:serverTimestamp()});
 manualToday.set(state(workerDb,'worker'),{date:today,open:true});
 await assertFails(manualToday.commit());
 const legacyOut=row(db('legacyOut'),'legacyOut',yesterday);
 await assertFails(updateDoc(legacyOut,{checkIn:past,manualIn:true,manualInAt:serverTimestamp()}));
 const oldOpen=row(db('other'),'other',yesterday);
 await assertFails(updateDoc(oldOpen,{checkOut:pastOut,manualOut:true,manualOutAt:serverTimestamp()}));
 const legacy=row(db('legacy'),'legacy',yesterday);
 assert((await getDoc(legacy)).data().checkOut.isEqual(pastOut));
 await assertFails(updateDoc(legacy,{hrReviewed:true,hrReviewedAt:serverTimestamp(),hrReviewedBy:'legacy'}));
 await assertFails(updateDoc(row(db('hr'),'legacy',yesterday),{hrReviewed:true,hrReviewedAt:serverTimestamp(),hrReviewedBy:'hr'}));
 assert.equal((await getDoc(legacy)).data().hrReviewed,undefined);
 // HR can still perform an audited correction on a former employee backfill.
 await assertSucceeds(correction('hr','legacy',yesterday,past,pastOut,past,ts(yesterday,'18:00'),{update:true}));
 assert.equal((await getDoc(legacy)).data().manualIn,true);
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
 // Removal is distinct from a correction. A selected timestamp becomes null;
 // all surviving timestamps and GPS evidence are immutable during removal.
 const removedRow=row(db('hr'),'remove',yesterday);
 await assertFails(correction('remove','remove',yesterday,past,pastOut,null,pastOut,{update:true}));
 await assertFails(correction('inactive','remove',yesterday,past,pastOut,null,pastOut,{update:true}));
 await assertFails(correction('hr','remove',yesterday,past,pastOut,null,pastOut,{update:true,skipAudit:true}));
 await assertFails(correction('hr','remove',yesterday,past,pastOut,null,pastOut,{update:true,actorUid:'remove'}));
 await assertFails(correction('hr','remove',yesterday,past,pastOut,null,pastOut,{update:true,reviewed:true}));
 await assertFails(correction('hr','remove',yesterday,past,pastOut,null,ts(yesterday,'16:00'),{update:true}));
 await assertFails(correction('hr','remove',yesterday,past,pastOut,null,pastOut,{update:true,extra:{inSiteId:'fake'}}));
 await assertFails(correction('hr','remove',yesterday,past,pastOut,null,pastOut,{update:true,extra:{manualOut:deleteField()}}));
 await assertFails(correction('hr','remove',yesterday,past,pastOut,null,pastOut,{update:true,extra:{manualIn:true}}));
 await assertSucceeds(correction('hr','remove',yesterday,past,pastOut,null,pastOut,{update:true}));
 let cleared=(await getDoc(removedRow)).data();
 assert.equal(cleared.checkIn,null);assert(cleared.checkOut.isEqual(pastOut));assert.equal(cleared.manualIn,undefined);assert.equal(cleared.manualOut,true);assert.equal(cleared.lateExemptionReason,undefined);assert.equal(cleared.inSiteId,'original');
 await assertSucceeds(correction('hr','remove',yesterday,null,pastOut,null,null,{update:true,prevIn:true}));
 cleared=(await getDoc(removedRow)).data();
 assert.equal(cleared.checkIn,null);assert.equal(cleared.checkOut,null);assert.equal(cleared.manualOut,undefined);assert.equal(cleared.hrReviewed,false);
 const removedHistory=await getDocs(collection(removedRow,'corrections'));
 assert.equal(removedHistory.size,2);
 assert(removedHistory.docs.some(d=>d.data().beforeOut.isEqual(pastOut)&&d.data().afterIn===null&&d.data().afterOut===null));
 await assertFails(deleteDoc(removedRow));
 await assertFails(deleteDoc(removedHistory.docs[0].ref));
 await assertSucceeds(correction('hr','remove',yesterday,null,null,past,pastOut,{update:true,prevIn:true,prevOut:true}));
 // A cleared open check-in closes its state, even for an overnight shift.
 await assertFails(correction('hr','previous',yesterday,past,null,null,null,{update:true}));
 await assertSucceeds(correction('hr','previous',yesterday,past,null,null,null,{update:true,close:true}));
 assert.equal((await getDoc(state(db('hr'),'previous'))).data().open,false);
 await assertFails(correction('hr','repunch',today,now,null,null,null,{update:true}));
 await assertSucceeds(correction('hr','repunch',today,now,null,null,null,{update:true,close:true}));
 // The employee can punch again with normal GPS validation on the same day.
 const person=db('repunch'), personRow=row(person,'repunch',today), personState=state(person,'repunch');
 const punchAgain=(siteId)=>{const b=writeBatch(person);b.update(personRow,{checkIn:serverTimestamp(),inPoint:new GeoPoint(13,100),inAccuracy:5,inSiteId:siteId});b.set(personState,{date:today,open:true});return b.commit();};
 await assertFails(punchAgain('missing'));await assertSucceeds(punchAgain('site'));await assertFails(punchAgain('site'));
 const punchOut=()=>{const b=writeBatch(person);b.update(personRow,{checkOut:serverTimestamp(),outPoint:new GeoPoint(13,100),outAccuracy:5,outSiteId:'site'});b.set(personState,{date:today,open:false});return b.commit();};
 await assertSucceeds(punchOut());
 const before=(await getDoc(personRow)).data();
 // Removing today's checkout reopens the same shift atomically; no state-only manipulation.
 await assertFails(correction('hr','repunch',today,before.checkIn,before.checkOut,before.checkIn,null,{update:true,prevIn:true}));
 await assertSucceeds(correction('hr','repunch',today,before.checkIn,before.checkOut,before.checkIn,null,{update:true,prevIn:true,open:true}));
 assert.equal((await getDoc(personState)).data().open,true);
 await assertSucceeds(punchOut());
 const again=(await getDoc(personRow)).data();
 await assertSucceeds(correction('hr','repunch',today,again.checkIn,again.checkOut,null,null,{update:true,prevIn:true,prevOut:true}));
 assert.equal((await getDoc(personState)).data().open,false);
 await assertSucceeds(punchAgain('site'));
 console.log('PASS HR removal: selected fields, audit, recalculation state, role denial, GPS evidence, cleared-day re-punch');
 console.log('PASS HR additions, role and audit validation, state transitions, employee GPS checkout, immutable evidence');
}finally{await env.cleanup();}
