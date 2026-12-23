import { Children, isValidElement, useEffect, useId, useRef, useState, type ReactNode, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, Check } from 'lucide-react';
import { useSheetSwipe } from './useSheetSwipe';
import './attendance-controls.css';
import {CLOCK_24_PATTERN,formatClockEntry,isClock24} from './domain/clock24';

type Change = { target: { value: string } };
type FieldProps = { name?: string; value?: string; defaultValue?: string; onChange?: (event: Change) => void; required?: boolean; disabled?: boolean; 'aria-label'?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string };
type Option = { value?: string; disabled?: boolean; children?: ReactNode };

/** The field retains native form validation and keyboard entry on desktop.
 * A tap opens our own 24-hour wheel, independent of the OS's AM/PM setting. */
export function AttendanceTime({name,value,defaultValue,onChange,required,disabled,'aria-label':ariaLabel,'aria-invalid':invalid,'aria-describedby':describedBy}:FieldProps) {
  const [local,setLocal]=useState(defaultValue??'');
  const current=value??local;
  const [touched,setTouched]=useState(false);
  const [open,setOpen]=useState(false);
  const [draft,setDraft]=useState({hour:0,minute:0});
  const choose=(next:string)=>{if(value===undefined)setLocal(next);onChange?.({target:{value:next}});};
  const show=()=>{
    if(disabled||open)return;
    const [hour,minute]=isClock24(current)?current.split(':').map(Number):[0,0];
    setDraft({hour,minute});setOpen(true);
  };
  const close=()=>{setOpen(false);setTouched(true);};
  return <>
    <input className="attendance-time" type="text" inputMode="none" autoComplete="off" spellCheck={false}
      name={name} value={current} pattern={CLOCK_24_PATTERN} placeholder="HH:mm" title="เลือกเวลาแบบ 24 ชั่วโมง"
      required={required} disabled={disabled} aria-label={ariaLabel} aria-invalid={invalid??(touched&&current!==''&&!isClock24(current))} aria-describedby={describedBy}
      aria-haspopup="dialog" aria-expanded={open}
      onPointerDown={e=>{if(e.button===0&&!disabled)e.preventDefault();}}
      onClick={show}
      onKeyDown={e=>{if((e.key==='Enter'||e.key==='ArrowDown'||e.key===' ')&&!open){e.preventDefault();show();}}}
      onBlur={()=>setTouched(true)} onChange={event=>choose(formatClockEntry(event.currentTarget.value))}/>
    {open&&<Sheet title="เลือกเวลา" onDismiss={close} onConfirm={()=>choose(pad(draft.hour)+':'+pad(draft.minute))}>
      {dismiss=><>
        <div className="attendance-time-wheels">
          <TimeWheel label="ชั่วโมง" count={24} value={draft.hour} onChange={hour=>setDraft(old=>({...old,hour}))}/>
          <span className="attendance-time-colon" aria-hidden="true">:</span>
          <TimeWheel label="นาที" count={60} value={draft.minute} onChange={minute=>setDraft(old=>({...old,minute}))}/>
        </div>
        {!required&&<button type="button" className="attendance-time-clear" onClick={()=>{choose('');dismiss();}}>ล้างเวลา</button>}
      </>}
    </Sheet>}
  </>;
}

const TIME_ROW=44;
function TimeWheel({label,count,value,onChange}:{label:string;count:number;value:number;onChange:(value:number)=>void}){
  const ref=useRef<HTMLDivElement>(null);
  const initial=useRef(value),ready=useRef(false);
  const id=useId();
  const select=(next:number)=>{
    const chosen=Math.max(0,Math.min(count-1,next));
    ready.current=true;
    if(ref.current)ref.current.scrollTop=chosen*TIME_ROW;
    onChange(chosen);
  };
  useEffect(()=>{
    // The enclosing modal starts hidden; align after showModal has run.
    const frame=requestAnimationFrame(()=>{
      if(!ready.current&&ref.current)ref.current.scrollTop=initial.current*TIME_ROW;
      ready.current=true;
    });
    return ()=>cancelAnimationFrame(frame);
  },[]);
  return <div className="attendance-time-column">
    <span className="attendance-time-wheel-label" aria-hidden="true">{label}</span>
    <div className="attendance-time-wheel-track">
      <div className="attendance-time-wheel" ref={ref} role="listbox" aria-label={label} aria-activedescendant={id+'-'+value} tabIndex={0}
        onScroll={e=>{if(ready.current){const next=Math.max(0,Math.min(count-1,Math.round(e.currentTarget.scrollTop/TIME_ROW)));if(next!==value)onChange(next);}}}
        onKeyDown={e=>{
          const next=e.key==='ArrowDown'?value+1:e.key==='ArrowUp'?value-1:e.key==='PageDown'?value+5:e.key==='PageUp'?value-5:e.key==='Home'?0:e.key==='End'?count-1:null;
          if(next!==null){e.preventDefault();select(next);}
        }}>
        {Array.from({length:count},(_,n)=><button key={n} id={id+'-'+n} type="button" role="option" aria-selected={n===value} tabIndex={-1}
          onClick={()=>select(n)}>{pad(n)}</button>)}
      </div>
    </div>
  </div>;
}

function Sheet({ title, children, onDismiss, onConfirm }: { title: string; children: (close: () => void) => ReactNode; onDismiss: () => void; onConfirm?: () => void }) {
  const ref=useRef<HTMLDialogElement>(null);
  const id=useId();
  const [closing,setClosing]=useState(false);
  const close=()=>setClosing(true);
  const dismissRef=useRef(onDismiss);dismissRef.current=onDismiss;
  const confirmLock=useRef(false);
  const swipe=useSheetSwipe(close,closing);
  useEffect(()=>{
    const dialog=ref.current;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    dialog?.showModal();
    return ()=>{if(dialog?.open) dialog.close();previous?.focus({preventScroll:true});};
  },[]);
  useEffect(()=>{
    if(!closing)return;
    const timer=window.setTimeout(()=>dismissRef.current(),window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:220);
    return ()=>window.clearTimeout(timer);
  },[closing]);
  return createPortal(<dialog ref={ref} aria-labelledby={id} className={'attendance-picker-sheet'+(closing?' is-closing':'')} onCancel={e=>{e.preventDefault();e.stopPropagation();close();}}
    onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget)close();}}
    onPointerDown={e=>{e.stopPropagation();swipe.onPointerDown(e);}}
    onPointerMove={e=>{e.stopPropagation();swipe.onPointerMove(e);}}
    onPointerUp={e=>{e.stopPropagation();swipe.onPointerUp(e);}}
    onPointerCancel={e=>{e.stopPropagation();swipe.onPointerCancel(e);}}>
    <div className="attendance-picker-inner">
      <div className="attendance-picker-handle" data-sheet-drag aria-hidden="true"/>
      <header className="attendance-picker-heading" data-sheet-drag><h2 id={id}>{title}</h2></header>
      {children(close)}
      {onConfirm ? <div className="attendance-date-actions"><button type="button" onClick={close}>ยกเลิก</button><button type="button" className="attendance-picker-done" disabled={closing} onClick={()=>{if(confirmLock.current)return;confirmLock.current=true;onConfirm();close();}}>ยืนยัน</button></div> : <button type="button" className="attendance-picker-done" onClick={close}>ปิด</button>}
    </div>
  </dialog>, document.body);
}
export function AttendanceSelect({name,value,defaultValue,onChange,required,disabled,children,'aria-label':ariaLabel,'aria-invalid':invalid,'aria-describedby':describedBy}:FieldProps&{children:ReactNode}) {
  const options=Children.toArray(children).filter((c):c is ReactElement<Option>=>isValidElement<Option>(c)).map(c=>({value:c.props.value??String(c.props.children??''),label:c.props.children,disabled:c.props.disabled}));
  const [local,setLocal]=useState(defaultValue??options[0]?.value??'');
  const current=value??local;
  const [open,setOpen]=useState(false);
  const chosen=options.find(o=>o.value===current);
  const choose=(next:string)=>{if(value===undefined)setLocal(next);onChange?.({target:{value:next}});};
  return <div className="attendance-picker">
    {name&&<input type="hidden" name={name} value={current} disabled={disabled}/>}
    <button type="button" className="attendance-picker-trigger" disabled={disabled} aria-label={ariaLabel} aria-haspopup="dialog" aria-expanded={open} aria-required={required} aria-invalid={invalid} aria-describedby={describedBy} onClick={()=>setOpen(true)}>
      <span>{chosen?.label??'เลือก'}</span><ChevronDown size={18} aria-hidden="true"/>
    </button>
    {open&&<Sheet title={ariaLabel??'เลือกรายการ'} onDismiss={()=>setOpen(false)}>
      {close=><div className="attendance-picker-options">{options.map(o=><button type="button" key={o.value} disabled={o.disabled} aria-pressed={current===o.value} className={'attendance-picker-option'+(current===o.value?' is-selected':'')} onClick={()=>{choose(o.value);close();}}><span>{o.label}</span>{current===o.value&&<Check size={19} aria-hidden="true"/>}</button>)}</div>}
    </Sheet>}
  </div>;
}
const pad=(n:number)=>String(n).padStart(2,'0');
const nowDate=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10);
type DatePart = 'day' | 'month' | 'year';
type NumericDate = { day: number; month: number; year: number };
const partLabels = { day: 'วัน', month: 'เดือน', year: 'ปี' } as const;
function daysInMonth(year: number, month: number) { return new Date(Date.UTC(year,month,0)).getUTCDate(); }
function dateParts(iso: string): NumericDate {
  const [year,month,day=1]=iso.split('-').map(Number);
  if (!Number.isInteger(year)||year<1900||year>2100||!Number.isInteger(month)||month<1||month>12) return dateParts(nowDate());
  return {year,month,day:Math.max(1,Math.min(Number.isInteger(day)?day:1,daysInMonth(year,month)))};
}
export function AttendanceDate({name,value,defaultValue,onChange,required,disabled,mode='date','aria-label':ariaLabel,'aria-invalid':invalid,'aria-describedby':describedBy}:FieldProps&{mode?:'date'|'month'}) {
  const [local,setLocal]=useState(defaultValue??'');
  const current=value??local;
  const [open,setOpen]=useState(false);
  const [draft,setDraft]=useState<NumericDate>(()=>dateParts(nowDate()));
  const [part,setPart]=useState<DatePart|null>(null);
  const listRef=useRef<HTMLDivElement>(null);
  const listId=useId();
  const parts:DatePart[]=mode==='month'?['month','year']:['day','month','year'];
  const options=part==='day'?Array.from({length:daysInMonth(draft.year,draft.month)},(_,i)=>i+1):
    part==='month'?Array.from({length:12},(_,i)=>i+1):part==='year'?Array.from({length:201},(_,i)=>2100-i):[];
  useEffect(()=>{
    if(!part)return;
    const list=listRef.current;
    const selected=list?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if(list&&selected)list.scrollTop=Math.max(0,selected.offsetTop-(list.clientHeight-selected.offsetHeight)/2);
  },[part]);
  const changePart=(key:DatePart,next:number)=>{
    setDraft(old=>{
      const updated={...old,[key]:next};
      return {...updated,day:Math.min(updated.day,daysInMonth(updated.year,updated.month))};
    });
    setPart(null);
  };
  const confirm=()=>{
    const next=String(draft.year)+'-'+pad(draft.month)+(mode==='date'?'-'+pad(draft.day):'');
    if(value===undefined)setLocal(next);
    onChange?.({target:{value:next}});
  };
  const display=current?(mode==='month'?current.slice(5,7)+'/'+current.slice(0,4):current.split('-').reverse().join('/')):(mode==='month'?'ดด/ปปปป':'วว/ดด/ปปปป');
  return <div className="attendance-picker">
    {name&&<input type="hidden" name={name} value={current} disabled={disabled}/>}
    <button type="button" className="attendance-picker-trigger" disabled={disabled} aria-label={ariaLabel??(mode==='month'?'เลือกเดือน':'เลือกวันที่')} aria-haspopup="dialog" aria-expanded={open} aria-required={required} aria-invalid={invalid} aria-describedby={describedBy} onClick={()=>{setDraft(dateParts(current||nowDate()));setPart(null);setOpen(true);}}><span>{display}</span><CalendarDays size={18} aria-hidden="true"/></button>
    {open&&<Sheet title={mode==='month'?'เลือกเดือน':'เลือกวันที่'} onDismiss={()=>{setOpen(false);setPart(null);}} onConfirm={confirm}>
      {()=><><div className={'attendance-date-parts'+(mode==='month'?' is-month':'')}>
        {parts.map(key=><div className="attendance-date-part" key={key}><span>{partLabels[key]}</span><button type="button" className="attendance-date-dropdown" aria-label={partLabels[key]+' '+(key==='year'?draft[key]:pad(draft[key]))} aria-expanded={part===key} aria-controls={part===key?listId:undefined} onClick={()=>setPart(old=>old===key?null:key)}><strong>{key==='year'?draft[key]:pad(draft[key])}</strong><ChevronDown size={16} aria-hidden="true"/></button></div>)}
      </div>
      {part&&<div id={listId} ref={listRef} className="attendance-date-options" role="group" aria-label={'เลือก'+partLabels[part]}>
        {options.map(n=><button type="button" key={n} aria-pressed={draft[part]===n} onClick={()=>changePart(part,n)}><span>{part==='year'?n:pad(n)}</span>{draft[part]===n&&<Check size={17} aria-hidden="true"/>}</button>)}
      </div>}
      </>}
    </Sheet>}
  </div>;
}
