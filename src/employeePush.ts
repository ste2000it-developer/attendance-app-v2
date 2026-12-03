import { getMessaging, isSupported, onRegistered, onMessage, register, unregister } from 'firebase/messaging';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { firebaseApp, auth } from './firebase';
import { doc, getDocFromServer } from 'firebase/firestore';
import { db } from './liveAccount';

const functions=getFunctions(firebaseApp,'asia-southeast1');
const key='attendance-v2-push-owner';
export function pushEnabledHere(uid:string){try{return localStorage.getItem(key)===uid&&typeof Notification!=='undefined'&&Notification.permission==='granted';}catch{return false;}}
function limited<T>(promise:Promise<T>,ms:number,label:string):Promise<T>{
  return new Promise((resolve,reject)=>{
    const timer=window.setTimeout(()=>reject(new Error(label+' — หมดเวลารอ กรุณาลองใหม่')),ms);
    promise.then(v=>{window.clearTimeout(timer);resolve(v);},e=>{window.clearTimeout(timer);reject(new Error(label+' — '+(e instanceof Error?e.message:String(e))));});
  });
}
export async function enableEmployeePush(uid:string,ask=true,progress:(message:string)=>void=()=>{}){
  progress('ตรวจสอบสิทธิ์การแจ้งเตือน...');
  if(auth.currentUser?.uid!==uid)throw new Error('กรุณาเข้าสู่ระบบใหม่');
  if(typeof Notification==='undefined'||!('serviceWorker' in navigator))throw new Error('อุปกรณ์นี้ยังไม่รองรับ Push หากใช้ iPhone ให้เพิ่มแอปบนหน้าจอโฮมก่อน');
  if(ask&&Notification.permission==='default'&&await limited(Notification.requestPermission(),15000,'การอนุญาตแจ้งเตือน')!=='granted')throw new Error('กรุณาอนุญาตการแจ้งเตือน');
  if(Notification.permission!=='granted'||!await limited(isSupported(),5000,'ตรวจสอบการรองรับ Push'))throw new Error('ยังไม่ได้อนุญาตหรืออุปกรณ์ไม่รองรับ Push');
  progress('กำลังอ่าน Web Push Key...');
  const config=(await limited(getDocFromServer(doc(db,'appConfig','push')),8000,'อ่าน Web Push Key ไม่สำเร็จ')).data();
  const vapidKey=config?.vapidKey;
  if(typeof vapidKey!=='string'||vapidKey.length<40)throw new Error('ระบบยังไม่ได้ตั้งค่า Web Push Key');
  const sw=new URL(import.meta.env.BASE_URL+'firebase-messaging-sw.js',location.origin);
  for(const [k,v] of Object.entries(firebaseApp.options))if(typeof v==='string')sw.searchParams.set(k,v);
  progress('กำลังเปิดระบบรับแจ้งเตือนบนอุปกรณ์...');
  const registration=await limited(navigator.serviceWorker.register(sw.href,{scope:import.meta.env.BASE_URL,updateViaCache:'none'}),12000,'ติดตั้ง Service Worker ไม่สำเร็จ');
  if(!registration.active)await limited(navigator.serviceWorker.ready,10000,'Service Worker ยังไม่พร้อม');
  progress('กำลังลงทะเบียนกับ Firebase Messaging...');
  const messaging=getMessaging(firebaseApp);
  const fid=await new Promise<string>((resolve,reject)=>{
    const timer=window.setTimeout(()=>{stop();reject(new Error('Firebase Messaging ไม่ตอบกลับ กรุณาตรวจ FCM Registration API'));},15000);
    const stop=onRegistered(messaging,id=>{window.clearTimeout(timer);stop();resolve(id);});
    void register(messaging,{vapidKey,serviceWorkerRegistration:registration}).catch(e=>{window.clearTimeout(timer);stop();reject(e);});
  });
  if(auth.currentUser?.uid!==uid)throw new Error('บัญชีเปลี่ยนระหว่างลงทะเบียน');
  progress('กำลังบันทึกอุปกรณ์กับเซิร์ฟเวอร์...');
  await limited(httpsCallable(functions,'registerEmployeeDevice',{timeout:12000})({fid}),13000,'เซิร์ฟเวอร์ลงทะเบียนอุปกรณ์ไม่ตอบกลับ');
  localStorage.setItem(key,uid);localStorage.setItem(key+'-fid',fid);
}
export async function disableEmployeePush(uid:string){
  if(auth.currentUser?.uid!==uid)throw new Error('กรุณาเข้าสู่ระบบใหม่');
  const fid=localStorage.getItem(key+'-fid');
  if(fid&&localStorage.getItem(key)===uid)await httpsCallable(functions,'disableEmployeeDevice')({fid});
  if(await isSupported())await unregister(getMessaging(firebaseApp));
  localStorage.removeItem(key);localStorage.removeItem(key+'-fid');
}
export async function testEmployeePush(){return (await httpsCallable<unknown,{sent:number;devices?:number;errors?:string[]}>(functions,'testEmployeePush')({})).data;}
export async function listenEmployeePush(callback:(title:string,body:string)=>void){
  if(!await isSupported())return ()=>{};
  return onMessage(getMessaging(firebaseApp),payload=>callback(payload.notification?.title||payload.data?.title||'Attendance',payload.notification?.body||payload.data?.body||'มีการแจ้งเตือนใหม่'));
}
