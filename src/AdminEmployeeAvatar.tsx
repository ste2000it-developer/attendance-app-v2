import {createContext,useContext,useEffect,useMemo,useState,useSyncExternalStore,type ReactNode} from 'react';
import {UserRound} from 'lucide-react';
import {getBlob,getMetadata,getStorage,ref} from 'firebase/storage';
import {firebaseApp} from './firebase';
import './hr-avatar-surfaces.css';

export type AvatarSource={version:(uid:string)=>Promise<string>;read:(uid:string)=>Promise<Blob>};
const photoRef=(uid:string)=>ref(getStorage(firebaseApp),'profilePhotos/'+uid+'/avatar.jpg');
const storageSource:AvatarSource={version:async uid=>(await getMetadata(photoRef(uid))).generation,read:uid=>getBlob(photoRef(uid),512*1024)};
type PhotoState='loading'|'ready'|'missing'|'denied'|'unavailable';
type Photo={status:PhotoState;blob?:Blob};
const initial:Photo={status:'loading'},missing:Photo={status:'missing'};
const errorCode=(error:unknown)=>typeof error==='object'&&error!==null&&'code' in error?String(error.code):'';
const notes:Record<PhotoState,string>={loading:'กำลังโหลดรูปโปรไฟล์',ready:'รูปโปรไฟล์พนักงาน',missing:'ยังไม่มีรูปโปรไฟล์',denied:'ยังไม่มีสิทธิ์ดูรูปโปรไฟล์ กรุณาตรวจสอบ Storage Rules',unavailable:'โหลดรูปโปรไฟล์ไม่สำเร็จ ระบบจะลองใหม่'};
const FRESH=30000;
// Each HR workspace owns its cache. Never store private images in localStorage,
// IndexedDB, public download URLs or a cache shared with another login.
class PhotoEntry{
 private current:Photo=initial;
 private version?:string;
 private checked=0;
 private pending?:Promise<void>;
 private listeners=new Set<()=>void>();
 constructor(private uid:string,private source:AvatarSource){}
 snapshot=()=>this.current;
 subscribe=(fn:()=>void)=>{this.listeners.add(fn);return()=>{this.listeners.delete(fn);};};
 get unused(){return this.listeners.size===0&&!this.pending;}
 private publish(value:Photo){this.current=value;for(const fn of this.listeners)fn();}
 refresh=(force=false)=>{
  if(this.pending)return this.pending;
  if(!force&&this.checked&&Date.now()-this.checked<FRESH)return Promise.resolve();
  this.pending=(async()=>{
   try{
    // On first display, overlap the two authenticated requests rather than
    // waiting for metadata before starting the download.
    if(!this.checked){
     const [version,blob]=await Promise.all([this.source.version(this.uid),this.source.read(this.uid)]);
     this.version=version;this.publish({status:'ready',blob});
    }else{
     const version=await this.source.version(this.uid);
     if(version!==this.version||!this.current.blob){
      const blob=await this.source.read(this.uid);this.version=version;this.publish({status:'ready',blob});
     }else if(this.current.status!=='ready')this.publish({status:'ready',blob:this.current.blob});
    }
   }catch(e){
    const code=errorCode(e);
    if(code==='storage/object-not-found'){this.version=undefined;this.publish(missing);}
    else if(code==='storage/unauthorized'||code==='storage/unauthenticated'){this.version=undefined;this.publish({status:'denied'});}
    else this.publish({status:'unavailable',blob:this.current.blob});
   }finally{this.checked=Date.now();this.pending=undefined;}
  })();
  return this.pending;
 };
 invalidate=(blob:Blob)=>{if(this.current.blob===blob){this.version=undefined;this.checked=0;this.publish({status:'unavailable'});}};
}
class AvatarCache{
 private sources=new Map<AvatarSource,Map<string,PhotoEntry>>();
 get(uid:string,source:AvatarSource){
  let map=this.sources.get(source);
  if(!map){map=new Map();this.sources.set(source,map);}
  let entry=map.get(uid);
  if(!entry){
   if(map.size>=128){for(const [id,item] of map){if(item.unused){map.delete(id);break;}}}
   entry=new PhotoEntry(uid,source);map.set(uid,entry);
  }
  return entry;
 }
}
const CacheContext=createContext<AvatarCache|null>(null);
export function AdminAvatarCacheProvider({children}:{children:ReactNode}){
 const [cache]=useState(()=>new AvatarCache());
 return <CacheContext.Provider value={cache}>{children}</CacheContext.Provider>;
}
const noSubscribe=()=>()=>{};
const noSnapshot=()=>missing;
export default function AdminEmployeeAvatar({uid,enabled,source=storageSource,className=''}:{uid:string;enabled:boolean;source?:AvatarSource;className?:string}){
 const shared=useContext(CacheContext);
 const local=useMemo(()=>new AvatarCache(),[]);
 const entry=useMemo(()=>enabled&&uid?(shared??local).get(uid,source):null,[enabled,uid,source,shared,local]);
 const photo=useSyncExternalStore(entry?.subscribe??noSubscribe,entry?.snapshot??noSnapshot);
 const [display,setDisplay]=useState<{blob:Blob;url:string;entry:PhotoEntry}|null>(null);
 useEffect(()=>{
  if(!entry)return;
  void entry.refresh();
  const refresh=()=>{if(document.visibilityState!=='hidden')void entry.refresh(true);};
  const timer=window.setInterval(refresh,FRESH);
  // Focus/online events also let a missing or replaced image recover.
  const resume=()=>void entry.refresh(true);
  window.addEventListener('focus',resume);window.addEventListener('pageshow',resume);window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',refresh);
  return()=>{window.clearInterval(timer);window.removeEventListener('focus',resume);window.removeEventListener('pageshow',resume);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',refresh);};
 },[entry]);
 useEffect(()=>{
  if(!entry||!photo.blob){setDisplay(null);return;}
  const blob=photo.blob,url=URL.createObjectURL(blob);
  setDisplay({blob,url,entry});
  return()=>URL.revokeObjectURL(url);
 },[entry,photo.blob]);
 const visible=!!entry&&!!display&&display.entry===entry&&display.blob===photo.blob;
 return <span className={'hr-employee-avatar'+(className?' '+className:'')} data-photo-state={photo.status} title={notes[photo.status]} aria-hidden="true">{visible?<img src={display.url} alt="" onError={()=>entry.invalidate(display.blob)}/>:<UserRound size={23} strokeWidth={1.7}/>}</span>;
}
