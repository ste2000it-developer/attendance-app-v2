/* Attendance V2 — visible notifications for our own FCM payloads, no asset cache. */
const home=new URL("./",self.registration.scope).href;
// Handle only Attendance's tagged payloads. The Firebase SDK still handles
// all other messages and subscription changes. One native display per push,
// including when the web app or another same-origin tab is visible.
self.addEventListener("push",event=>{
  let payload;
  try{payload=event.data?.json();}catch{return;}
  const data=payload?.data,notification=payload?.notification;
  if(!data||data.url!==home||typeof data.tag!=="string"||!data.tag||!notification)return;
  event.stopImmediatePropagation();
  event.waitUntil((async()=>{
    const title=notification.title||"Attendance",body=notification.body||"มีการแจ้งเตือนใหม่";
    let displayed=false;
    try{
      await self.registration.showNotification(title,{body,tag:data.tag,icon:new URL("apple-touch-icon.png",home).href,data:{attendance:true,url:home}});
      displayed=true;
    }catch(error){console.warn("Attendance notification display failed",error?.name);}
    const windows=await clients.matchAll({type:"window",includeUncontrolled:true});
    for(const client of windows)if(client.url.startsWith(home))client.postMessage({type:"attendance-push-received",tag:data.tag,title,body,displayed});
  })());
});
self.addEventListener("notificationclick",event=>{
  if(!event.notification.data?.attendance)return;
  event.stopImmediatePropagation();
  event.notification.close();
  event.waitUntil((async()=>{const windows=await clients.matchAll({type:"window",includeUncontrolled:true});for(const client of windows){if(client.url.startsWith(home))return client.focus();}return clients.openWindow(home);})());
});
importScripts("https://www.gstatic.com/firebasejs/13.3.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/13.3.0/firebase-messaging-compat.js");
const params=new URL(self.location.href).searchParams;
firebase.initializeApp(Object.fromEntries(["apiKey","authDomain","projectId","storageBucket","messagingSenderId","appId"].map(k=>[k,params.get(k)||""])));
const messaging=firebase.messaging();
messaging.onBackgroundMessage(payload=>{
  if(payload.notification)return;
  const data=payload.data||{};
  return self.registration.showNotification(data.title||"Attendance",{body:data.body||"มีการแจ้งเตือนใหม่",tag:data.tag||"attendance",data:{attendance:true,url:home}});
});
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
