import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Download} from 'lucide-react';
import {useSheetSwipe} from './useSheetSwipe';

export default function AppUpdateSheet({version,onDismiss}:{version:string;onDismiss:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const primary=useRef<HTMLButtonElement>(null);
  const [closing,setClosing]=useState(false);
  const dismiss=useRef(onDismiss);dismiss.current=onDismiss;
  const close=()=>setClosing(true);
  const swipe=useSheetSwipe(close,closing);
  useEffect(()=>{
    const el=ref.current;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    el?.showModal();primary.current?.focus({preventScroll:true});
    return()=>{if(el?.open)el.close();previous?.focus({preventScroll:true});};
  },[]);
  useEffect(()=>{
    if(!closing)return;
    const timer=window.setTimeout(()=>dismiss.current(),window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:300);
    return()=>window.clearTimeout(timer);
  },[closing]);
  const update=()=>{const url=new URL(location.href);url.searchParams.set('v',version.slice(0,12));location.replace(url.href);};
  return createPortal(<dialog ref={ref} className={'dev-sites-sheet app-update-sheet'+(closing?' is-closing':'')} aria-labelledby="app-update-title" onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}} {...swipe}>
    <div className="dev-sites-sheet__inner">
      <div className="dev-sites-sheet__grab" data-sheet-drag aria-hidden="true"><span/></div>
      <div className="app-update-sheet__body" data-sheet-drag>
        <span className="app-update-sheet__icon"><Download size={28} strokeWidth={1.9}/></span>
        <h2 id="app-update-title">มีเวอร์ชันใหม่</h2>
        <p>อัปเดตเพื่อใช้งานแอปเวอร์ชันล่าสุด<br/>ไม่ต้องติดตั้งแอปใหม่</p>
      </div>
      <div className="app-update-sheet__actions">
        <button ref={primary} className="app-update-sheet__primary" type="button" disabled={closing} onClick={update}>อัปเดตตอนนี้</button>
        <button className="app-update-sheet__later" type="button" disabled={closing} onClick={close}>ไว้ภายหลัง</button>
      </div>
    </div>
  </dialog>,document.body);
}
