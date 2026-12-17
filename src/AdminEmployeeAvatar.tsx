import {useEffect,useState} from 'react';
import {UserRound} from 'lucide-react';
import {getBlob,getStorage,ref} from 'firebase/storage';
import {firebaseApp} from './firebase';

// Read only; use private authenticated Storage reads, never public download URLs.
export default function AdminEmployeeAvatar({uid,enabled}:{uid:string;enabled:boolean}){
  const [photo,setPhoto]=useState<{uid:string;url:string}|null>(null);
  useEffect(()=>{
    setPhoto(null);
    if(!enabled||!uid)return;
    let active=true,url:string|undefined;
    void getBlob(ref(getStorage(firebaseApp),'profilePhotos/'+uid+'/avatar.jpg'),512*1024).then(blob=>{
      if(!active)return;
      url=URL.createObjectURL(blob);
      setPhoto({uid,url});
    }).catch(()=>{/* A missing or unavailable image uses the reserved placeholder. */});
    return()=>{active=false;if(url)URL.revokeObjectURL(url);};
  },[uid,enabled]);
  return <span className="hr-employee-avatar" aria-hidden="true">{enabled&&photo?.uid===uid?<img src={photo.url} alt="" onError={()=>setPhoto(null)}/>:<UserRound size={23} strokeWidth={1.7}/>}</span>;
}
