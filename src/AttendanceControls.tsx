import { Children, isValidElement, useEffect, useId, useRef, useState, type ReactNode, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { useSheetSwipe } from './useSheetSwipe';
import './attendance-controls.css';

type Change = { target: { value: string } };
type FieldProps = { name?: string; value?: string; defaultValue?: string; onChange?: (event: Change) => void; required?: boolean; disabled?: boolean; 'aria-label'?: string };
type Option = { value?: string; disabled?: boolean; children?: ReactNode };

function Sheet({ title, children, onDismiss }: { title: string; children: (close: () => void) => ReactNode; onDismiss: () => void }) {
  const ref=useRef<HTMLDialogElement>(null);
  const id=useId();
  const [closing,setClosing]=useState(false);
  const close=()=>setClosing(true);
  const swipe=useSheetSwipe(close,closing);
  useEffect(()=>{
    const dialog=ref.current;
    dialog?.showModal();
    return ()=>{if(dialog?.open) dialog.close();};
  },[]);
  useEffect(()=>{
    if(!closing)return;
    const timer=window.setTimeout(onDismiss,window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:220);
    return ()=>window.clearTimeout(timer);
  },[closing,onDismiss]);
  return createPortal(<dialog ref={ref} aria-labelledby={id} className={'attendance-picker-sheet'+(closing?' is-closing':'')} onCancel={e=>{e.preventDefault();close();}}
    onClick={e=>{if(e.target===e.currentTarget)close();}} {...swipe}>
    <div className="attendance-picker-inner">
      <div className="attendance-picker-handle" data-sheet-drag aria-hidden="true"/>
      <header className="attendance-picker-heading" data-sheet-drag><h2 id={id}>{title}</h2></header>
      {children(close)}
      <button type="button" className="attendance-picker-done" onClick={close}>ปิด</button>
    </div>
  </dialog>, document.body);
}
export function AttendanceSelect({name,value,defaultValue,onChange,required,disabled,children,'aria-label':ariaLabel}:FieldProps&{children:ReactNode}) {
  const options=Children.toArray(children).filter((c):c is ReactElement<Option>=>isValidElement<Option>(c)).map(c=>({value:c.props.value??String(c.props.children??''),label:c.props.children,disabled:c.props.disabled}));
  const [local,setLocal]=useState(defaultValue??options[0]?.value??'');
  const current=value??local;
  const [open,setOpen]=useState(false);
  const chosen=options.find(o=>o.value===current);
  const choose=(next:string)=>{if(value===undefined)setLocal(next);onChange?.({target:{value:next}});};
  return <div className="attendance-picker">
    {name&&<input type="hidden" name={name} value={current} disabled={disabled}/>}
    <button type="button" className="attendance-picker-trigger" disabled={disabled} aria-label={ariaLabel} aria-haspopup="dialog" aria-expanded={open} aria-required={required} onClick={()=>setOpen(true)}>
      <span>{chosen?.label??'เลือก'}</span><ChevronDown size={18} aria-hidden="true"/>
    </button>
    {open&&<Sheet title={ariaLabel??'เลือกรายการ'} onDismiss={()=>setOpen(false)}>
      {close=><div className="attendance-picker-options">{options.map(o=><button type="button" key={o.value} disabled={o.disabled} aria-pressed={current===o.value} className={'attendance-picker-option'+(current===o.value?' is-selected':'')} onClick={()=>{choose(o.value);close();}}><span>{o.label}</span>{current===o.value&&<Check size={19} aria-hidden="true"/>}</button>)}</div>}
    </Sheet>}
  </div>;
}
const pad=(n:number)=>String(n).padStart(2,'0');
const nowDate=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10);
const thaiMonths=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
export function AttendanceDate({name,value,defaultValue,onChange,required,disabled,mode='date','aria-label':ariaLabel}:FieldProps&{mode?:'date'|'month'}) {
  const [local,setLocal]=useState(defaultValue??'');
  const current=value??local;
  const [open,setOpen]=useState(false);
  const [view,setView]=useState(nowDate().slice(0,7));
  const [year,month]=view.split('-').map(Number);
  const first=new Date(Date.UTC(year,month-1,1)).getUTCDay();
  const count=new Date(Date.UTC(year,month,0)).getUTCDate();
  const changeMonth=(step:number)=>{const date=new Date(Date.UTC(year,month-1+step,1));if(date.getUTCFullYear()>=1900&&date.getUTCFullYear()<=2100)setView(date.toISOString().slice(0,7));};
  const choose=(next:string)=>{if(value===undefined)setLocal(next);onChange?.({target:{value:next}});};
  const display=current?(mode==='month'?current.slice(5,7)+'/'+current.slice(0,4):current.split('-').reverse().join('/')):(mode==='month'?'ดด/ปปปป':'วว/ดด/ปปปป');
  return <div className="attendance-picker">
    {name&&<input type="hidden" name={name} value={current} disabled={disabled}/>}
    <button type="button" className="attendance-picker-trigger" disabled={disabled} aria-label={ariaLabel??(mode==='month'?'เลือกเดือน':'เลือกวันที่')} aria-haspopup="dialog" aria-expanded={open} aria-required={required} onClick={()=>{setView((current||nowDate()).slice(0,7));setOpen(true);}}><span>{display}</span><CalendarDays size={18} aria-hidden="true"/></button>
    {open&&<Sheet title={mode==='month'?'เลือกเดือน':'เลือกวันที่'} onDismiss={()=>setOpen(false)}>
      {close=><><div className="attendance-picker-nav"><button type="button" aria-label="ก่อนหน้า" onClick={()=>changeMonth(mode==='month'?-12:-1)}><ChevronLeft size={22}/></button><strong>{mode==='date'?thaiMonths[month-1]+' ':''}{year}</strong><button type="button" aria-label="ถัดไป" onClick={()=>changeMonth(mode==='month'?12:1)}><ChevronRight size={22}/></button></div>
      <div className="attendance-picker-years"><button type="button" onClick={()=>changeMonth(-12)}>− 1 ปี</button><button type="button" onClick={()=>setView(nowDate().slice(0,7))}>วันนี้</button><button type="button" onClick={()=>changeMonth(12)}>+ 1 ปี</button></div>
      {mode==='month'?<div className="attendance-picker-months">{thaiMonths.map((label,i)=>{const iso=year+'-'+pad(i+1);return <button type="button" key={iso} aria-pressed={current===iso} onClick={()=>{choose(iso);close();}}>{label}</button>;})}</div>:<div className="attendance-picker-days">
        {['อา','จ','อ','พ','พฤ','ศ','ส'].map(d=><span key={d}>{d}</span>)}
        {Array.from({length:first},(_,i)=><span key={'empty'+i}/>)}
        {Array.from({length:count},(_,i)=>{const iso=view+'-'+pad(i+1);return <button type="button" key={iso} aria-label={iso.split('-').reverse().join('/')} aria-pressed={current===iso} className={iso===nowDate()?'is-today':''} onClick={()=>{choose(iso);close();}}>{i+1}</button>;})}
      </div>}</>}
    </Sheet>}
  </div>;
}
