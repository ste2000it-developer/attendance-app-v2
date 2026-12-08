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
export async function testEmployeePush(){
  let resolveReceipt:(value:Receipt)=>void=()=>{};
  const receipt=new Promise<Receipt>(resolve=>{resolveReceipt=resolve;});
  const started=Date.now();
  const receive=(value:Receipt)=>{if(value.tag.startsWith('test-')&&Number(value.tag.slice(5))>=started-30000)resolveReceipt(value);};
  receiptListeners.add(receive);
  let timer:number|undefined;
  try{
    const result=(await httpsCallable<unknown,{sent:number;devices?:number;errors?:string[]}>(functions,'testEmployeePush',{timeout:20000})({})).data;
    if(!result.sent)return {...result,received:false,displayed:false};
    const actual=await Promise.race([receipt,new Promise<null>(resolve=>{timer=window.setTimeout(()=>resolve(null),15000);})]);
    return {...result,received:!!actual,displayed:actual?.displayed===true};
  }finally{window.clearTimeout(timer);receiptListeners.delete(receive);}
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
