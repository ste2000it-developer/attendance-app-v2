import {useEffect,useState} from 'react';

const attemptKey='attendance-v2-update-attempt';
const versionPattern=/^[a-f0-9]{40}$/i;
export function markUpdateAttempt(version:string){
  try{localStorage.setItem(attemptKey,JSON.stringify({version,at:Date.now()}));}catch{/* Storage optional. */}
}
function recentlyAttempted(version:string){
  try{const value=JSON.parse(localStorage.getItem(attemptKey)||'null');return value?.version===version&&Date.now()-value.at<30*60*1000;}catch{return false;}
}
export function useAppUpdate(enabled:boolean){
  const [available,setAvailable]=useState<string|null>(null);
  useEffect(()=>{
    const current=import.meta.env.VITE_BUILD_ID;
    if(!enabled||typeof current!=='string'||!versionPattern.test(current))return;
    let stopped=false,busy=false,lastCheck=0;
    const check=async()=>{
      if(stopped||busy||document.visibilityState!=='visible'||Date.now()-lastCheck<10000)return;
      busy=true;lastCheck=Date.now();
      const controller=new AbortController();
      const timer=window.setTimeout(()=>controller.abort(),10000);
      const opts={cache:'no-store' as const,signal:controller.signal};
      const base=new URL(import.meta.env.BASE_URL,location.origin);
      try{
        const manifest=new URL('version.json',base);manifest.searchParams.set('_',String(Date.now()));
        const response=await fetch(manifest,opts);
        if(!response.ok)return;
        const data=await response.json();
        const version=data.version;
        if(typeof version!=='string'||!versionPattern.test(version))return;
        if(version===current||recentlyAttempted(version)){if(!stopped)setAvailable(null);return;}
        // CDN propagation can publish version.json ahead of index.html.
        // Offer updates only once the actual entry document agrees.
        const index=new URL('index.html',base);index.searchParams.set('_',String(Date.now()));
        const html=await fetch(index,opts);
        if(!html.ok)return;
        const remote=new DOMParser().parseFromString(await html.text(),'text/html').querySelector('meta[name="attendance-build"]')?.getAttribute('content');
        if(!stopped)setAvailable(remote===version?version:null);
      }catch{/* Network loss must not interrupt attendance. */}
      finally{window.clearTimeout(timer);busy=false;}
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
