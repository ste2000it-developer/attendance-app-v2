import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin } from 'lucide-react';
import { useSheetSwipe } from './useSheetSwipe';
import { LiveSitesPanel, SandboxSitesPanel } from './LiveAttendanceAdmin';

export default function DevSitesSheet({onDismiss,simulation=false}:{onDismiss:()=>void;simulation?:boolean}){
  const ref=useRef<HTMLDialogElement>(null);
  const closeButton=useRef<HTMLButtonElement>(null);
  const [closing,setClosing]=useState(false);
  const [busy,setBusy]=useState(false);
  const dismissRef=useRef(onDismiss);
  dismissRef.current=onDismiss;
  const close=()=>{if(!busy)setClosing(true);};
  const swipe=useSheetSwipe(close,closing||busy);
  useEffect(()=>{
    const el=ref.current;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    el?.showModal();
    closeButton.current?.focus({preventScroll:true});
    return ()=>{if(el?.open)el.close();previous?.focus({preventScroll:true});};
  },[]);
  useEffect(()=>{
    if(!closing)return;
    const timer=window.setTimeout(()=>dismissRef.current(),window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:300);
    return ()=>window.clearTimeout(timer);
  },[closing]);
  return createPortal(<dialog ref={ref} aria-labelledby="dev-sites-title" className={'dev-sites-sheet'+(closing?' is-closing':'')}
    onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}} {...swipe}>
    <div className="dev-sites-sheet__inner">
      <div className="dev-sites-sheet__grab" data-sheet-drag aria-hidden="true"><span/></div>
      <header className="dev-sites-sheet__heading" data-sheet-drag>
        <span className="dev-sites-sheet__icon"><MapPin size={24}/></span>
        <div><h2 id="dev-sites-title">{simulation?'จุดตอกบัตรทดลอง':'จัดการจุดตอกบัตร'}</h2><p>{simulation?'ข้อมูลจำลอง · ไม่แก้ไขพื้นที่จริง':'เพิ่ม แก้ไข หรือลบพื้นที่ที่อนุญาต'}</p></div>
      </header>
      <div className="dev-sites-sheet__content">{simulation?<SandboxSitesPanel compact onBusyChange={setBusy}/>:<LiveSitesPanel compact onBusyChange={setBusy}/>}</div>
      <footer className="dev-sites-sheet__footer"><button ref={closeButton} type="button" disabled={busy||closing} onClick={close}>ปิด</button></footer>
    </div>
  </dialog>,document.body);
}
