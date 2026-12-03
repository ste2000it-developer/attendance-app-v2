import {useEffect,useState} from 'react';

export function useAppUpdate(enabled:boolean){
  const [available,setAvailable]=useState<string|null>(null);
  useEffect(()=>{
    if(!enabled)return;
    let stopped=false;
    const check=async()=>{
      if(document.visibilityState!=='visible')return;
      try{
        const response=await fetch(import.meta.env.BASE_URL+'version.json?t='+Date.now(),{cache:'no-store'});
        if(!response.ok)return;
        const data=await response.json();
        if(!stopped&&typeof data.version==='string'&&/^[a-f0-9]{40}$/i.test(data.version))setAvailable(data.version!==import.meta.env.VITE_BUILD_ID?data.version:null);
      }catch{/* Network loss must not interrupt attendance. */}
    };
    void check();
    const timer=window.setInterval(()=>void check(),60000);
    const resume=()=>void check();
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('focus',resume);
    return ()=>{stopped=true;window.clearInterval(timer);document.removeEventListener('visibilitychange',resume);window.removeEventListener('focus',resume);};
  },[enabled]);
  return available;
}
