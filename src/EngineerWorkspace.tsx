import {ArrowLeft,CalendarDays,ClipboardList,Users,LayoutDashboard} from 'lucide-react';
import type {LiveAccount} from './liveAccount';
import {canAccessEngineer} from './domain/adminAccess';
import './engineer-workspace.css';
export default function EngineerWorkspace({account,onBack}:{account:LiveAccount;onBack:()=>void}){
 if(!canAccessEngineer(account))return null;
 return <main className="engineer-workspace">
  <header><button type="button" onClick={onBack}><ArrowLeft size={20}/> กลับหน้าตอกบัตร</button><strong>STE · ENGINEER</strong></header>
  <section className="engineer-content">
   <h1>ระบบจัดงาน</h1><p>{account.firstName} {account.lastName} · {account.role==='dev'?'Dev':'Engineer'}</p>
   <div className="engineer-status">เปิดสิทธิ์ Engineer แล้ว · ระบบจัดงานอยู่ระหว่างการพัฒนา</div>
   <div className="engineer-menu">{[{Icon:LayoutDashboard,title:'ภาพรวม',detail:'งานวันนี้และสถานะทีม'},{Icon:CalendarDays,title:'ปฏิทิน',detail:'วางแผนงานบริษัท'},{Icon:ClipboardList,title:'จัดทีม',detail:'มอบหมายช่างรายวัน'},{Icon:Users,title:'พนักงาน',detail:'ตรวจสอบความพร้อมของทีม'}].map(({Icon,title,detail})=><div key={title}><Icon size={24}/><strong>{title}</strong><small>{detail}</small><span>ยังไม่เปิดใช้งาน</span></div>)}</div>
   <p className="engineer-note">สิทธิ์นี้ไม่สามารถเข้าถึงการอนุมัติใบลา รายงาน HR หรือแก้ไขเวลาตอกบัตรของผู้อื่น</p>
  </section>
 </main>;
}
