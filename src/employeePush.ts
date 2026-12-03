import { getMessaging, isSupported, onRegistered, onMessage, register, unregister } from 'firebase/messaging';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { firebaseApp, auth } from './firebase';
import { doc, getDoc } from 'firebase/firestore';
import { db } from './liveAccount';

const functions=getFunctions(firebaseApp,'asia-southeast1');
const key='attendance-v2-push-owner';
export function pushEnabledHere(uid:string){try{return localStorage.getItem(key)===uid&&typeof Notification!=='undefined'&&Notification.permission==='granted';}catch{return false;}}
export async function enableEmployeePush(uid:string,ask=true){
  if(auth.currentUser?.uid!==uid)throw new Error('กรุณาเข้าสู่ระบบใหม่');
  if(typeof Notification==='undefined'||!('serviceWorker' in navigator))throw new Error('อุปกรณ์นี้ยังไม่รองรับ Push หากใช้ iPhone ให้เพิ่มแอปบนหน้าจอโฮมก่อน');
  if(ask&&Notification.permission==='default'&&await Notification.requestPermission()!=='granted')throw new Error('กรุณาอนุญาตการแจ้งเตือน');
  if(Notification.permission!=='granted'||!await isSupported())throw new Error('ยังไม่ได้อนุญาตหรืออุปกรณ์ไม่รองรับ Push');
  const config=(await getDoc(doc(db,'appConfig','push'))).data();
  const vapidKey=config?.vapidKey;
  if(typeof vapidKey!=='string'||vapidKey.length<40)throw new Error('ระบบยังไม่ได้ตั้งค่า Web Push Key');
  const sw=new URL(import.meta.env.BASE_URL+'firebase-messaging-sw.js',location.origin);
  for(const [k,v] of Object.entries(firebaseApp.options))if(typeof v==='string')sw.searchParams.set(k,v);
  const registration=await navigator.serviceWorker.register(sw.href,{scope:import.meta.env.BASE_URL});
  await navigator.serviceWorker.ready;
  const messaging=getMessaging(firebaseApp);
  const fid=await new Promise<string>((resolve,reject)=>{
    const timer=window.setTimeout(()=>{stop();reject(new Error('ลงทะเบียนแจ้งเตือนไม่สำเร็จ'));},25000);
    const stop=onRegistered(messaging,id=>{window.clearTimeout(timer);stop();resolve(id);});
    void register(messaging,{vapidKey,serviceWorkerRegistration:registration}).catch(e=>{window.clearTimeout(timer);stop();reject(e);});
  });
  if(auth.currentUser?.uid!==uid)throw new Error('บัญชีเปลี่ยนระหว่างลงทะเบียน');
  await httpsCallable(functions,'registerEmployeeDevice')({fid});
  localStorage.setItem(key,uid);localStorage.setItem(key+'-fid',fid);
}
export async function disableEmployeePush(uid:string){
  if(auth.currentUser?.uid!==uid)throw new Error('กรุณาเข้าสู่ระบบใหม่');
  const fid=localStorage.getItem(key+'-fid');
  if(fid&&localStorage.getItem(key)===uid)await httpsCallable(functions,'disableEmployeeDevice')({fid});
  if(await isSupported())await unregister(getMessaging(firebaseApp));
  localStorage.removeItem(key);localStorage.removeItem(key+'-fid');
}
export async function testEmployeePush(){return (await httpsCallable<unknown,{sent:number}>(functions,'testEmployeePush')({})).data;}
export async function listenEmployeePush(callback:(title:string,body:string)=>void){
  if(!await isSupported())return ()=>{};
  return onMessage(getMessaging(firebaseApp),payload=>callback(payload.notification?.title||payload.data?.title||'Attendance',payload.notification?.body||payload.data?.body||'มีการแจ้งเตือนใหม่'));
}
