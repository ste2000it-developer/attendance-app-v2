import {Check} from 'lucide-react';
import {JOB_COLORS,normalizeJobColor,type JobColor} from './domain/jobCalendar';
import './job-color-picker.css';
export default function JobColorPicker({value,onChange,disabled=false}:{value?:JobColor;onChange:(color:JobColor)=>void;disabled?:boolean}){
 const current=normalizeJobColor(value);
 return <fieldset className="job-color-picker" disabled={disabled}>
  <legend>สีจุดกำหนดการ</legend>
  <div className="job-color-options">{(Object.keys(JOB_COLORS) as JobColor[]).map(color=><button type="button" key={color} aria-label={'สี'+JOB_COLORS[color].label} aria-pressed={current===color} onClick={()=>onChange(color)}><span className="job-color-swatch" style={{backgroundColor:JOB_COLORS[color].hex}}>{current===color&&<Check size={16} strokeWidth={3}/>}</span><small>{JOB_COLORS[color].label}</small></button>)}</div>
  <div className="job-color-current" aria-live="polite"><i style={{backgroundColor:JOB_COLORS[current].hex}}/>สีที่เลือก: {JOB_COLORS[current].label}</div><small className="job-color-note">สีแดงสงวนไว้สำหรับวันหยุดบริษัท</small>
 </fieldset>;
}
