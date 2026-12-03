/* Attendance V2 — push only, no stale application cache. */
importScripts("https://www.gstatic.com/firebasejs/13.3.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/13.3.0/firebase-messaging-compat.js");
const params=new URL(self.location.href).searchParams;
firebase.initializeApp(Object.fromEntries(["apiKey","authDomain","projectId","storageBucket","messagingSenderId","appId"].map(k=>[k,params.get(k)||""])));
const messaging=firebase.messaging();
const home=new URL("./",self.registration.scope).href;
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  event.waitUntil((async()=>{const windows=await clients.matchAll({type:"window",includeUncontrolled:true});for(const client of windows){if(client.url.startsWith(home))return client.focus();}return clients.openWindow(home);})());
});
messaging.onBackgroundMessage(payload=>{
  if(payload.notification)return;
  const data=payload.data||{};
  return self.registration.showNotification(data.title||"Attendance",{body:data.body||"มีการแจ้งเตือนใหม่",tag:data.tag||"attendance",data:{url:home}});
});
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
