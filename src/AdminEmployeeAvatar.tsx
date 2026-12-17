import {useEffect,useState} from 'react';
import {UserRound} from 'lucide-react';
import {getBlob,getMetadata,getStorage,ref} from 'firebase/storage';
import {firebaseApp} from './firebase';

export type AvatarSource={version:(uid:string)=>Promise<string>;read:(uid:string)=>Promise<Blob>};
const photoRef=(uid:string)=>ref(getStorage(firebaseApp),'profilePhotos/'+uid+'/avatar.jpg');
const storageSource:AvatarSource={
  version:async uid=>(await getMetadata(photoRef(uid))).generation,
  read:uid=>getBlob(photoRef(uid),512*1024),
};
type PhotoState='loading'|'ready'|'missing'|'denied'|'unavailable';
const errorCode=(error:unknown)=>typeof error==='object'&&error!==null&&'code' in error?String(error.code):'';
const notes:Record<PhotoState,string>={loading:'กำลังโหลดรูปโปรไฟล์',ready:'รูปโปรไฟล์พนักงาน',missing:'ยังไม่มีรูปโปรไฟล์',denied:'ยังไม่มีสิทธิ์ดูรูปโปรไฟล์ กรุณาตรวจสอบ Storage Rules',unavailable:'โหลดรูปโปรไฟล์ไม่สำเร็จ ระบบจะลองใหม่'};

// Read the employee's existing private image. Refresh metadata while visible;
// download the image only when its Storage generation changes.
export default function AdminEmployeeAvatar({uid,enabled,source=storageSource}:{uid:string;enabled:boolean;source?:AvatarSource}){
  const [photo,setPhoto]=useState<{uid:string;url:string}|null>(null);
  const [status,setStatus]=useState<PhotoState>('loading');
  useEffect(()=>{
    setPhoto(null);setStatus(enabled?'loading':'missing');
    if(!enabled||!uid)return;
    let active=true,busy=false,url:string|undefined,version:string|undefined;
    const clear=()=>{if(url)URL.revokeObjectURL(url);url=undefined;version=undefined;setPhoto(null);};
    const refresh=async()=>{
      if(!active||busy||document.visibilityState==='hidden')return;
      busy=true;
      try{
        const latest=await source.version(uid);
        if(!active)return;
        if(latest!==version||!url){
          const blob=await source.read(uid);
          if(!active)return;
          const next=URL.createObjectURL(blob);
          if(url)URL.revokeObjectURL(url);
          url=next;version=latest;setPhoto({uid,url:next});
        }
        setStatus('ready');
      }catch(error){
        if(!active)return;
        const code=errorCode(error);
        if(code==='storage/object-not-found'){clear();setStatus('missing');}
        else if(code==='storage/unauthorized'||code==='storage/unauthenticated'){clear();setStatus('denied');}
        else setStatus('unavailable');
      }finally{busy=false;}
    };
    void refresh();
    const timer=window.setInterval(()=>void refresh(),30000);
    const resume=()=>void refresh();
    window.addEventListener('focus',resume);
    window.addEventListener('pageshow',resume);
    window.addEventListener('online',resume);
    document.addEventListener('visibilitychange',resume);
    return()=>{
      active=false;window.clearInterval(timer);
      window.removeEventListener('focus',resume);window.removeEventListener('pageshow',resume);window.removeEventListener('online',resume);
      document.removeEventListener('visibilitychange',resume);
      if(url)URL.revokeObjectURL(url);
    };
  },[uid,enabled,source]);
  return <span className="hr-employee-avatar" data-photo-state={enabled?status:'missing'} title={notes[enabled?status:'missing']} aria-hidden="true">{enabled&&photo?.uid===uid?<img src={photo.url} alt="" onError={()=>{setPhoto(null);setStatus('unavailable');}}/>:<UserRound size={23} strokeWidth={1.7}/>}</span>;
}
