import {Check,MapPin} from 'lucide-react';
import type {RefObject} from 'react';
const timeFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export default function PunchSuccess({open,date,time,location,buttonRef,onClose,simulated=false}:{simulated?:boolean;open:boolean;date:string;time:string|null;location:string;buttonRef?:RefObject<HTMLButtonElement>;onClose:()=>void}){
  return <>
    <div className="punch-success__mark" aria-hidden="true"><Check size={42} strokeWidth={3}/></div>
    <h2 id="dialog-title">{open?'เข้างานสำเร็จ':'เลิกงานสำเร็จ'}</h2>
    <p className="punch-success__subtitle">{simulated?'บันทึกเวลาทดลอง · ไม่ได้ส่งข้อมูลจริง':'บันทึกเวลาเรียบร้อยแล้ว'}</p>
    <div className="punch-success__receipt" aria-live="polite">
      <span>{open?'เวลาเข้างาน':'เวลาเลิกงาน'}</span>
      {time?<time dateTime={time}>{timeFormat.format(new Date(time))}<small> น.</small></time>:<strong className="punch-success__pending">กำลังซิงก์เวลาเซิร์ฟเวอร์</strong>}
      <span>รอบการทำงานวันที่ {date.split('-').reverse().join('/')}</span>
      <div className="punch-success__location"><MapPin size={17} aria-hidden="true"/><span>{location}</span></div>
    </div>
    <button ref={buttonRef} className="dialog-primary" type="button" onClick={onClose}>เรียบร้อย</button>
  </>;
}
