import { getMessaging, isSupported, getToken, deleteToken, onMessage } from 'firebase/messaging';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { firebaseApp, auth } from './firebase';
import { doc, getDocFromServer } from 'firebase/firestore';
import { db } from './liveAccount';

const functions=getFunctions(firebaseApp,'asia-southeast1');
const key='attendance-v2-push-owner';
export function pushEnabledHere(uid:string){try{return localStorage.getItem(key)===uid&&!!localStorage.getItem(key+'-token')&&typeof Notification!=='undefined'&&Notification.permission==='granted';}catch{return false;}}
function limited<T>(promise:Promise<T>,ms:number,label:string):Promise<T>{
  return new Promise((resolve,reject)=>{
    const timer=window.setTimeout(()=>reject(new Error(label+' — หมดเวลารอ กรุณาลองใหม่')),ms);
    promise.then(v=>{window.clearTimeout(timer);resolve(v);},e=>{window.clearTimeout(timer);reject(new Error(label+' — '+(e instanceof Error?e.message:String(e))));});
  });
}
let vapidCache:string|undefined;
async function preparePushWorker(progress:(message:string)=>void=()=>{}){
  const sw=new URL(import.meta.env.BASE_URL+'firebase-messaging-sw.js',location.origin);
  for(const [k,v] of Object.entries(firebaseApp.options))if(typeof v==='string')sw.searchParams.set(k,v);
  const scope=new URL(import.meta.env.BASE_URL,location.origin).href;
  progress('กำลังเตรียมระบบแจ้งเตือน...');
  const readKey=async()=>{
    if(vapidCache)return vapidCache;
    const config=(await limited(getDocFromServer(doc(db,'appConfig','push')),8000,'อ่าน Web Push Key ไม่สำเร็จ')).data();
    const value=config?.vapidKey;
    if(typeof value!=='string'||value.length<40)throw new Error('ระบบยังไม่ได้ตั้งค่า Web Push Key');
    vapidCache=value;return value;
  };
  const prepareWorker=async()=>{
    const existing=await navigator.serviceWorker.getRegistration(scope);
    if(existing?.scope===scope&&existing.active?.scriptURL===sw.href)return existing;
    const registration=await limited(navigator.serviceWorker.register(sw.href,{scope:import.meta.env.BASE_URL,updateViaCache:'none'}),12000,'ติดตั้ง Service Worker ไม่สำเร็จ');
    if(!registration.active){
      const ready=await limited(navigator.serviceWorker.ready,10000,'Service Worker ยังไม่พร้อม');
      if(ready.scope!==scope)throw new Error('Service Worker ไม่ตรงกับแอป');
      return ready;
    }
    return registration;
  };
  const [vapidKey,registration]=await Promise.all([readKey(),prepareWorker()]);
  return {registration,vapidKey};
}
export async function enableEmployeePush(uid:string,ask=true,progress:(message:string)=>void=()=>{}){
  progress('ตรวจสอบสิทธิ์การแจ้งเตือน...');
  if(auth.currentUser?.uid!==uid)throw new Error('กรุณาเข้าสู่ระบบใหม่');
  if(typeof Notification==='undefined'||!('serviceWorker' in navigator))throw new Error('อุปกรณ์นี้ยังไม่รองรับ Push หากใช้ iPhone ให้เพิ่มแอปบนหน้าจอโฮมก่อน');
  if(ask&&Notification.permission==='default'&&await limited(Notification.requestPermission(),15000,'การอนุญาตแจ้งเตือน')!=='granted')throw new Error('กรุณาอนุญาตการแจ้งเตือน');
  if(Notification.permission!=='granted'||!await limited(isSupported(),5000,'ตรวจสอบการรองรับ Push'))throw new Error('ยังไม่ได้อนุญาตหรืออุปกรณ์ไม่รองรับ Push');
  const {registration,vapidKey}=await preparePushWorker(progress);
  progress('กำลังลงทะเบียนกับ Firebase Messaging...');
  const messaging=getMessaging(firebaseApp);
  const previousFid=localStorage.getItem(key+'-fid');
  const previousToken=localStorage.getItem(key+'-token');
  const previousOwner=localStorage.getItem(key);
  // getToken must bind our project-scoped worker before any token deletion.
  // The server removes the previous device record after registering the replacement.
  progress('กำลังลงทะเบียน FCM Token...');
  const token=await limited(getToken(messaging,{vapidKey,serviceWorkerRegistration:registration}),18000,'ลงทะเบียน FCM Token ไม่สำเร็จ');
  if(!token)throw new Error('Firebase ไม่ส่ง Token กลับมา');
  if(auth.currentUser?.uid!==uid)throw new Error('บัญชีเปลี่ยนระหว่างลงทะเบียน');
  progress('กำลังบันทึกอุปกรณ์กับเซิร์ฟเวอร์...');
  await limited(httpsCallable(functions,'registerEmployeeDevice',{timeout:15000})({token,previousFid:previousOwner===uid?previousFid:null,previousToken:previousOwner===uid?previousToken:null}),16000,'เซิร์ฟเวอร์ลงทะเบียนอุปกรณ์ไม่ตอบกลับ');
  localStorage.setItem(key,uid);localStorage.setItem(key+'-token',token);localStorage.removeItem(key+'-fid');
}
export async function disableEmployeePush(uid:string){
  if(auth.currentUser?.uid!==uid)throw new Error('กรุณาเข้าสู่ระบบใหม่');
  const token=localStorage.getItem(key+'-token'),fid=localStorage.getItem(key+'-fid');
  if((token||fid)&&localStorage.getItem(key)===uid)await limited(httpsCallable(functions,'disableEmployeeDevice',{timeout:12000})({token,fid}),13000,'ยกเลิกอุปกรณ์ไม่สำเร็จ');
  if(await isSupported()&&typeof Notification!=='undefined'&&Notification.permission==='granted'){
    const messaging=getMessaging(firebaseApp);
    const {registration,vapidKey}=await preparePushWorker();
    // A fresh page has no SDK worker reference until getToken receives it.
    await limited(getToken(messaging,{vapidKey,serviceWorkerRegistration:registration}),18000,'ตรวจทะเบียนอุปกรณ์ไม่สำเร็จ');
    await limited(deleteToken(messaging),12000,'ยกเลิกการลงทะเบียน FCM ไม่สำเร็จ');
  }else if('serviceWorker' in navigator){
    const registration=await navigator.serviceWorker.getRegistration(new URL(import.meta.env.BASE_URL,location.origin).href);
    if(registration?.scope===new URL(import.meta.env.BASE_URL,location.origin).href){
      const subscription=await registration.pushManager.getSubscription();
      if(subscription)await subscription.unsubscribe();
    }
  }
  localStorage.removeItem(key);localStorage.removeItem(key+'-fid');localStorage.removeItem(key+'-token');
}
type Receipt={tag:string;title:string;body:string;displayed:boolean};
const receiptListeners=new Set<(receipt:Receipt)=>void>();
function publishReceipt(receipt:Receipt){for(const callback of receiptListeners)callback(receipt);}
type SendResult={sent:number;devices?:number;errors?:string[]};
export function testEmployeePush(progress:(message:string)=>void=()=>{}){
  return awaitPushTest(()=>httpsCallable<unknown,SendResult>(functions,'testEmployeePush',{timeout:20000})({}).then(r=>r.data),progress);
}
export function testNewYearPush(uid:string,progress:(message:string)=>void=()=>{}){
  if(auth.currentUser?.uid!==uid||!pushEnabledHere(uid))throw new Error('กรุณาเปิดการแจ้งเตือนบนอุปกรณ์นี้ก่อน');
  const token=localStorage.getItem(key+'-token');
  return awaitPushTest(()=>httpsCallable<{token:string|null},SendResult>(functions,'testNewYearPush',{timeout:20000})({token}).then(r=>r.data),progress,'new-year');
}
// Injectable send transport lets browser tests exercise the real receipt logic without Firebase writes.
export async function awaitPushTest(send:()=>Promise<SendResult>,progress:(message:string)=>void=()=>{},kind:'regular'|'new-year'='regular'){
  type TestResult=SendResult&{received:boolean;displayed:boolean};
  const started=Date.now();
  let completed=false,checking=false,timer=0,poll=0,receiptTimer=0;
  let server:SendResult|undefined;
  let resolveResult:(value:TestResult)=>void=()=>{};
  let rejectResult:(reason:unknown)=>void=()=>{};
  const result=new Promise<TestResult>((resolve,reject)=>{resolveResult=resolve;rejectResult=reject;});
  const finish=(value:TestResult)=>{if(completed)return;completed=true;resolveResult(value);};
  const fail=(error:unknown)=>{if(completed)return;completed=true;rejectResult(error);};
  // The two test types use separate timestamp tags; neither matches live pushes.
  const prefix=kind==='new-year'?'test-new-year-':'test-';
  const matches=(tag:string)=>tag.startsWith(prefix)&&/^\d+$/.test(tag.slice(prefix.length))&&Number(tag.slice(prefix.length))>=started-2000;
  const receive=(value:Receipt)=>{
    if(!matches(value.tag)||completed)return;
    // A local receipt is sufficient even if the multi-device callable is still running.
    finish({...server,sent:Math.max(1,server?.sent??0),received:true,displayed:value.displayed===true});
  };
  const onWorker=(event:MessageEvent)=>{
    const data=event.data;
    if(data?.type==='attendance-push-received'&&typeof data.tag==='string')receive(data as Receipt);
  };
  // Safari may display the notification but delay the worker message.
  // Only accept native notifications carrying a fresh test tag.
  const inspectNotifications=async()=>{
    if(completed||checking||!navigator.serviceWorker)return;
    checking=true;
    try{
      const scope=new URL(import.meta.env.BASE_URL,location.origin).href;
      const reg=await navigator.serviceWorker.getRegistration(scope);
      if(reg?.scope!==scope||typeof reg.getNotifications!=='function')return;
      const notifications=await reg.getNotifications();
      const found=notifications.find(n=>matches(n.tag));
      if(found)receive({tag:found.tag,title:found.title,body:found.body,displayed:true});
    }catch{/* Some iOS versions do not expose active native notifications. */}
    finally{checking=false;}
  };
  const visible=()=>{if(document.visibilityState==='visible')void inspectNotifications();};
  receiptListeners.add(receive);
  navigator.serviceWorker?.addEventListener('message',onWorker);
  document.addEventListener('visibilitychange',visible);
  window.addEventListener('pageshow',visible);
  try{
    progress('กำลังส่งแจ้งเตือน...');
    // A single overall deadline, not a 20s server wait followed by another 15s.
    timer=window.setTimeout(()=>{if(server)finish({...server,received:false,displayed:false});else fail(new Error('ยังไม่ได้รับผลการทดสอบจากเซิร์ฟเวอร์หรืออุปกรณ์นี้'));},20000);
    poll=window.setInterval(()=>void inspectNotifications(),750);
    void Promise.resolve().then(send).then(response=>{
      if(completed)return;
      server=response;
      if(!server.sent){finish({...server,received:false,displayed:false});return;}
      progress('ส่งแล้ว · กำลังตรวจการรับของเครื่องนี้');
      void inspectNotifications();
      receiptTimer=window.setTimeout(()=>finish({...server!,received:false,displayed:false}),8000);
    }).catch(fail);
    return await result;
  }finally{
    completed=true;window.clearTimeout(timer);window.clearTimeout(receiptTimer);window.clearInterval(poll);
    receiptListeners.delete(receive);
    navigator.serviceWorker?.removeEventListener('message',onWorker);
    document.removeEventListener('visibilitychange',visible);window.removeEventListener('pageshow',visible);
  }
}
export async function listenEmployeePush(callback:(title:string,body:string)=>void){
  const onWorker=(event:MessageEvent)=>{
    const data=event.data;
    if(data?.type!=='attendance-push-received'||typeof data.tag!=='string')return;
    publishReceipt(data as Receipt);
    if(!data.displayed&&!data.tag.startsWith('test-'))callback(data.title,data.body);
  };
  navigator.serviceWorker?.addEventListener('message',onWorker);
  let stop=()=>{};
  try{
    if(await isSupported())stop=onMessage(getMessaging(firebaseApp),payload=>{
      // Compatibility with an older worker while the new one is activating.
      const title=payload.notification?.title||payload.data?.title||'Attendance';
      const body=payload.notification?.body||payload.data?.body||'มีการแจ้งเตือนใหม่';
      const tag=payload.data?.tag||payload.messageId||'attendance';
      void (async()=>{
        let displayed=false;
        try{
          const reg=await navigator.serviceWorker.getRegistration(new URL(import.meta.env.BASE_URL,location.origin).href);
          if(reg&&Notification.permission==='granted'){await reg.showNotification(title,{body,tag,data:{attendance:true,url:reg.scope}});displayed=true;}
        }catch{/* Foreground UI fallback. */}
        publishReceipt({tag,title,body,displayed});
        if(!displayed&&!tag.startsWith('test-'))callback(title,body);
      })();
    });
  }catch{/* Custom worker receipts remain available. */}
  return ()=>{navigator.serviceWorker?.removeEventListener('message',onWorker);stop();};
}

export async function resetDevTestData(uid:string,scope:'self'|'all',confirmation:string){
  if(auth.currentUser?.uid!==uid)throw new Error('กรุณาเข้าสู่ระบบใหม่');
  return (await httpsCallable<{scope:'self'|'all';confirm:string},{attendance:number;leaves:number;states:number;assignments:number;tests:number;attachmentErrors:number}>(functions,'resetDevTestData',{timeout:65000})({scope,confirm:scope==='all'?confirmation:'RESET_MY_TEST_DATA'})).data;
}
