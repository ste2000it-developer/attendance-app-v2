import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft, BarChart3, CalendarDays, CalendarOff, CheckCircle2, ChevronDown,
  ChevronRight, ClipboardList, Clock3, Info, LayoutDashboard,
  Plus, RefreshCcw, Search, ShieldCheck, Users, X, LogOut, MapPin,
} from 'lucide-react';
import {
  type AttendanceRecord, type DayShift, type Employee, type LeaveRequest,
  bangkokInstant, effectiveShift, latenessMinutes, leaveDays, cycleTimecard, attendanceCycleMonth, attendanceCycleBounds,
  sumOvertimeCycle, toThaiDate,
} from './domain/attendanceRules';
import './hr-preview.css';
import './hr-redesign.css';
import { exportLeaveA5 } from './exportLeaveExcel';
import { getAuth } from 'firebase/auth';
import { countLeaveForExport, reviewLeave, useLiveLeaves, readLeaveAttachment } from './liveLeave';
import AdminLeavePanel, { type LeaveFilter } from './AdminLeavePanel';
import { sortEmployeesByCode, validateEmployeeIdentity } from './domain/employeeIdentity';
import { AttendanceDate, AttendanceSelect } from './AttendanceControls';
import { LiveSitesPanel, SandboxSitesPanel } from './LiveAttendanceAdmin';
import LiveReportPanel from './LiveReportPanel';
import CompanyReportPanel from './CompanyReportPanel';
import DailyAttendanceDashboard from './DailyAttendanceDashboard';
import LiveWorkPanel from './LiveWorkPanel';
import LiveHolidayPanel from './LiveHolidayPanel';
import './hr-touch-app.css';
import './hr-leave-native.css';
import './hr-desktop-blue.css';
import AdminEmployeeAvatar from './AdminEmployeeAvatar';
import './hr-employees-compact.css';
import EmployeeRoleEditor from './EmployeeRoleEditor';
import {effectiveRoles,ROLE_LABEL,type EmployeeRole} from './domain/adminAccess';
import { getBangkokPeriod } from './theme';
import { useAdminTouchLayout } from './useAdminTouchLayout';

type Tab = 'overview' | 'employees' | 'schedules' | 'holidays' | 'leave' | 'reports' | 'sites';
export type DemoEmployee = Employee & { googleEmail: string; role?: 'employee'|'engineer'|'dev'|'admin'; roles?:EmployeeRole[] };
export type LiveHR = { employees: DemoEmployee[]; loaded:boolean; error:string; email:string; busy:boolean; signOut:()=>void; onBackToEmployee?:()=>void; canManageSites:boolean; save:(employee:DemoEmployee)=>Promise<void>; setActive:(id:string,active:boolean)=>Promise<void>; setRoles?:(id:string,roles:EmployeeRole[],expected:string[])=>Promise<void> };
type DemoLeave = LeaveRequest & { id: string; reviewedAt?: string; attachmentName?:string };
// Opt-in preview data only: never passed to the authenticated admin workspace.
const previewEmployees: DemoEmployee[] = [
  { id:'preview-a', code:'DEMO01', firstName:'กานต์', lastName:'ตัวอย่าง', nickname:'กานต์', department:'ฝ่ายช่าง', position:'ช่างเทคนิค', startDate:'2026-01-01', workPattern:'field', active:true, googleEmail:'demo01@example.invalid' },
  { id:'preview-b', code:'DEMO02', firstName:'มินท์', lastName:'ตัวอย่าง', nickname:'มินท์', department:'สำนักงาน', position:'ธุรการ', startDate:'2026-01-01', workPattern:'office', active:true, googleEmail:'demo02@example.invalid' },
];
const previewLeaves: DemoLeave[] = [
  { id:'preview-l1', employeeId:'preview-a', type:'ลาป่วย', startDate:'2026-12-18', endDate:'2026-12-18', portion:'full', status:'pending', reason:'มีอาการไม่สบาย ขอพักรักษาตัว 1 วัน' },
  { id:'preview-l2', employeeId:'preview-b', type:'ลาพักร้อนประจำปี', startDate:'2026-12-21', endDate:'2026-12-22', portion:'full', status:'pending', reason:'ทำธุระส่วนตัว' },
  { id:'preview-l3', employeeId:'preview-a', type:'ลากิจโดยไม่รับค่าจ้าง', startDate:'2026-12-15', endDate:'2026-12-15', portion:'morning', status:'approved', reason:'ติดต่อธุระส่วนตัว' },
  { id:'preview-l4', employeeId:'preview-b', type:'อื่น ๆ', startDate:'2026-12-10', endDate:'2026-12-10', portion:'afternoon', status:'rejected', reason:'ตัวอย่างสถานะไม่อนุมัติ' },
];
const primaryTabs: Tab[] = ['overview', 'leave', 'schedules', 'reports'];
const setupTabs: Tab[] = ['employees', 'holidays', 'sites'];
const tabNames: Record<Tab, string> = {
  overview: 'ภาพรวม', employees: 'พนักงาน', schedules: 'ตารางงาน',
  holidays: 'วันหยุด', leave: 'การลา', reports: 'รายงาน', sites: 'พื้นที่ตอกบัตร',
};
const tabIcons = {
  overview: LayoutDashboard, employees: Users, schedules: CalendarDays,
  holidays: CalendarOff, leave: ClipboardList, reports: BarChart3, sites: MapPin,
} as const;
const tabDescriptions: Record<Tab, string> = {
  overview: 'สรุปสิ่งที่ต้องดูและรายการสำคัญในที่เดียว',
  employees: 'ข้อมูลพนักงาน แผนก และสถานะการทำงาน',
  schedules: 'กำหนดเวลางานตามบุคคลและแต่ละวัน',
  holidays: 'วันหยุดบริษัทสำหรับการคำนวณตารางงานและการลา',
  leave: 'ตรวจสอบคำขอ อนุมัติ และส่งออกเอกสาร',
  reports: 'ตรวจเวลางาน การมาสาย และรอบสรุป OT',
  sites: 'จัดการพิกัดสำนักงานและไซต์งาน',
};
const today = toThaiDate(new Date());
const sampleLeaveTypes = [
  'ลาพักร้อนประจำปี', 'ลาป่วย', 'ลาเพื่อฝึกอบรม/พัฒนาความรู้',
  'ลารับราชการทหาร', 'ลาอุปสมบท', 'ลาคลอด', 'ลาเพื่อทำหมัน',
  'ลากิจโดยไม่รับค่าจ้าง', 'ลาฉุกเฉิน', 'อื่น ๆ',
] as const;
function nextId() { return Math.random().toString(36).slice(2, 12); }
function formString(data: FormData, name: string) { return String(data.get(name) ?? '').trim(); }
function prettyDate(date: string) { return date.split('-').reverse().join('/'); }
function formatMinutes(minutes: number) { return Math.floor(minutes / 60) + ' ชม. ' + (minutes % 60) + ' นาที'; }
function showShift(shift: DayShift): string {
  if (shift.kind === 'off') return 'วันหยุดประจำสัปดาห์';
  if (shift.kind === 'holiday') return 'วันหยุดบริษัท';
  return shift.startTime && shift.endTime
    ? shift.startTime + '–' + shift.endTime + (shift.endTime <= shift.startTime ? ' (ข้ามวัน)' : '')
    : 'ยังไม่กำหนดเวลา';
}
export default function HRPreview({live}: {live?:LiveHR} = {}) {
  useEffect(() => {
    document.documentElement.classList.add('hr-admin-active');
    document.body.classList.add('hr-admin-active');
    return () => {
      document.documentElement.classList.remove('hr-admin-active');
      document.body.classList.remove('hr-admin-active');
    };
  }, []);
  const previewParams = !live ? new URLSearchParams(window.location.search) : null;
  const samplePreview = previewParams?.get('hr-sample') === '1';
  const overrideTheme = previewParams?.get('hr-theme');
  const touchLayout = useAdminTouchLayout();
  const [tab, setTab] = useState<Tab>(() => previewParams?.get('hr-page') === 'leave' ? 'leave' : previewParams?.get('hr-page') === 'sites' ? 'sites' : previewParams?.get('hr-page') === 'employees' ? 'employees' : 'overview');
  const [night, setNight] = useState(() => getBangkokPeriod(new Date()) === 'night');
  useEffect(() => {
    if (tab !== 'leave' || !touchLayout) return;
    const sync = () => setNight(getBangkokPeriod(new Date()) === 'night');
    sync();
    const timer = window.setInterval(sync, 30000);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
    };
  }, [tab, touchLayout]);
  // The first redesigned screen follows the clock app's Bangkok day/night palette.
  // Only the sandbox can force a theme for design comparison.
  const leaveNight = tab === 'leave' && touchLayout && (overrideTheme === 'night' || (overrideTheme !== 'light' && night));
  useEffect(() => {
    if (tab !== 'leave' || !touchLayout) return;
    const theme = document.querySelector('meta[name="theme-color"]');
    const chrome = leaveNight ? '#0e233b' : '#ffffff';
    theme?.setAttribute('content', chrome);
    return () => {
      if (theme?.getAttribute('content') === chrome) theme.setAttribute('content', '#ffffff');
    };
  }, [tab, touchLayout, leaveNight]);
  const [dailyReportTarget,setDailyReportTarget]=useState<{id:string;date:string;record?:AttendanceRecord|null;reviewDay?:boolean}|null>(null);
  const [reportScope,setReportScope]=useState<'company'|'individual'>('company');
  const [summaryPeriod,setSummaryPeriod]=useState(()=>attendanceCycleMonth(toThaiDate(new Date())));
  const [showEmployeeForm, setShowEmployeeForm] = useState(false);
  const [editingEmployeeId, setEditingEmployeeId] = useState<string | null>(null);
  const [employeeError, setEmployeeError] = useState('');
  const closeEmployeeForm = () => {
    setShowEmployeeForm(false);
    setEditingEmployeeId(null);
    setEmployeeError('');
    setEmployeeMissing([]);
  };
  const openEmployeeForm = (id: string | null = null) => {
    if(live&&!id)return;
    setEditingEmployeeId(id);
    setEmployeeMissing([]);
    setEmployeeError('');
    setShowEmployeeForm(true);
  };
  const [employeeQuery, setEmployeeQuery] = useState('');
  const [openEmployeeId, setOpenEmployeeId] = useState<string | null>(null);
  const [showShiftForm, setShowShiftForm] = useState(false);
  const [showHolidayForm, setShowHolidayForm] = useState(false);
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [showPunchForm, setShowPunchForm] = useState(false);
  const [leaveFilter, setLeaveFilter] = useState<LeaveFilter>('pending');
  const [reportLevel, setReportLevel] = useState<'year' | 'month' | 'day'>('year');
  const [reportDay, setReportDay] = useState(today);
  const navigate = (next: Tab, target: {id:string;date:string;record?:AttendanceRecord|null;reviewDay?:boolean}|null = null) => {
    setDailyReportTarget(target);
    if(next==='reports'){setReportScope(target?'individual':'company');if(target)setSummaryPeriod(attendanceCycleMonth(target.date));}
    setTab(next);
    if(next==='employees')setOpenEmployeeId(null);
    if (next === 'schedules' && selected && !selected.active) setSelectedEmployee('');
    setNotice('');
    closeEmployeeForm();
    setShowShiftForm(false);
    setShowHolidayForm(false);
    setShowLeaveForm(false);
    setShowPunchForm(false);
    window.scrollTo({ top: 0 });
  };
  const [demoEmployees, setEmployees] = useState<DemoEmployee[]>(() => samplePreview ? (previewParams?.get('hr-role-sample')==='1'?[...previewEmployees,{...previewEmployees[0],id:'preview-dev',code:'DEMO03',firstName:'Dev',lastName:'ตัวอย่าง',role:'dev',googleEmail:'demo03@example.invalid'},{...previewEmployees[1],id:'preview-admin',code:'DEMO04',firstName:'Admin',lastName:'ตัวอย่าง',role:'employee',roles:['employee','admin'],googleEmail:'demo04@example.invalid'}]:previewEmployees) : []);
  const employeeSource=live?.employees??demoEmployees;
  const employees=useMemo(()=>sortEmployeesByCode(employeeSource),[employeeSource]);
  const [employeeBusy,setEmployeeBusy]=useState(false);
  const [employeeMissing,setEmployeeMissing]=useState<string[]>([]);
  const [shifts, setShifts] = useState<{ employeeId: string; shift: DayShift }[]>([]);
  const [holidays, setHolidays] = useState<string[]>([]);
  const [demoLeaves, setLeaves] = useState<DemoLeave[]>(() => samplePreview ? previewLeaves : []);
  const liveLeaves=useLiveLeaves(!!live);
  const leaves=live?liveLeaves.rows:demoLeaves;
  const decideLeave=async(request:DemoLeave,status:'approved'|'rejected')=>{
    if(live){
      const current=getAuth().currentUser;
      if(!current)throw new Error('กรุณาเข้าสู่ระบบใหม่');
      await reviewLeave(request.id,current.uid,status);
    }else{
      setLeaves(prev=>prev.map(item=>item.id===request.id&&item.status==='pending'
        ? {...item,status,reviewedAt:new Date().toISOString()} : item));
    }
  };
  const [punches, setPunches] = useState<AttendanceRecord[]>([]);
  const [lateExemptions, setLateExemptions] = useState<Record<string, string>>({});
  const [editingExemptionId, setEditingExemptionId] = useState<string | null>(null);
  const [exemptionReason, setExemptionReason] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [workday, setWorkday] = useState(today);
  const [reportMonth, setReportMonth] = useState(attendanceCycleMonth(today));
  const [notice, setNotice] = useState('');
  const holidaySet = useMemo(() => new Set(holidays), [holidays]);
  const selected = employees.find(employee => employee.id === selectedEmployee) ?? null;
  const focusedEmployee = employees.find(employee => employee.id === openEmployeeId) ?? null;
  const editingEmployee = employees.find(employee => employee.id === editingEmployeeId) ?? null;
  const filteredEmployees = employees.filter(employee =>
    [employee.firstName, employee.lastName, employee.nickname, employee.code, employee.department, employee.googleEmail]
      .join(' ').toLocaleLowerCase('th').includes(employeeQuery.trim().toLocaleLowerCase('th')));
  const pendingCount = leaves.filter(request => request.status === 'pending').length;
  const chosenShift = selected?.active ? effectiveShift(workday, selected.workPattern, holidaySet,
    shifts.find(item => item.employeeId === selected.id && item.shift.date === workday)?.shift) : null;
  const [year, month] = reportMonth.split('-').map(Number);
  const filteredPunches = selected ? punches.filter(p => p.employeeId === selected.id) : [];
  const overrides = new Map(shifts.filter(s => s.employeeId === selected?.id).map(s => [s.shift.date, s.shift] as const));
  const cycleStart=new Date(attendanceCycleBounds(year,month).from+'T00:00:00Z');
  const overtime = sumOvertimeCycle(filteredPunches, cycleStart.getUTCFullYear(), cycleStart.getUTCMonth()+1, holidaySet, selected?.workPattern, overrides);
  const saveEmployee = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if(employeeBusy || (live&&!editingEmployee))return;
    const form=event.currentTarget;
    const data = new FormData(form);
    const missing=['code','googleEmail','firstName','lastName','department','position','startDate','workPattern'].filter(name=>!formString(data,name));
    setEmployeeMissing(missing);
    if(missing.length){
      setEmployeeError('กรุณากรอกข้อมูลให้ครบ ('+missing.length+' ช่อง)');
      const field=form.elements.namedItem(missing[0]) as HTMLElement|null;
      const target=field?.matches('input[type=hidden]')?field.parentElement?.querySelector<HTMLElement>('.attendance-picker-trigger'):field;
      requestAnimationFrame(()=>{target?.focus({preventScroll:true});target?.scrollIntoView({block:'center',behavior:'smooth'});});
      return;
    }
    const identity = validateEmployeeIdentity(formString(data, 'code'), formString(data, 'googleEmail'), employees, editingEmployeeId);
    if (!identity.ok) { setEmployeeError(identity.error); return; }
    const firstName = formString(data, 'firstName'), lastName = formString(data, 'lastName');
    const department = formString(data, 'department'), position = formString(data, 'position');
    const startDate = formString(data, 'startDate');
    if (!firstName || !lastName || !department || !position || !startDate) {
      setEmployeeError('กรุณากรอกข้อมูลที่จำเป็นให้ครบ'); return;
    }
    const employee: DemoEmployee = {
      id: editingEmployee?.id ?? nextId(), code: identity.code, googleEmail: identity.email,
      firstName, lastName, nickname: formString(data, 'nickname'), department, position, startDate,
      workPattern: formString(data, 'workPattern') === 'field' ? 'field' : 'office',
      active: editingEmployee?.active ?? true,
    };
    if(live){
      setEmployeeBusy(true);
      try {await live.save(employee);}
      catch(e){setEmployeeError(e instanceof Error?e.message:'บันทึกไม่สำเร็จ');return;}
      finally{setEmployeeBusy(false);}
    }else setEmployees(prev => editingEmployee ? prev.map(e => e.id === employee.id ? employee : e) : [...prev, employee]);
    if (!selectedEmployee) setSelectedEmployee(employee.id);
    setNotice(live?'บันทึกข้อมูลพนักงานแล้ว':editingEmployee ? 'แก้ไขข้อมูลพนักงานในโหมดทดลองแล้ว' : 'เพิ่มพนักงานในโหมดทดลองแล้ว');
    closeEmployeeForm();
    setEmployeeQuery('');
    setOpenEmployeeId(employee.id);
  };
  const createShift = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected?.active) { setNotice('กรุณาเลือกพนักงานที่ยังใช้งานอยู่'); return; }
    const data = new FormData(event.currentTarget), date = formString(data, 'date');
    const kind = formString(data, 'kind') as DayShift['kind'];
    const shift: DayShift = {
      date, kind, startTime: kind === 'work' ? '08:00' : undefined,
      endTime: kind === 'work' ? '17:00' : undefined,
      title: formString(data, 'title'),
    };
    setShifts(prev => [...prev.filter(x => x.employeeId !== selected.id || x.shift.date !== date),
      { employeeId: selected.id, shift }]);
    setNotice('บันทึกตารางงานในโหมดทดลองแล้ว');
    setShowShiftForm(false);
  };
  const addHoliday = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const date = formString(new FormData(event.currentTarget), 'holiday');
    if (date) {
      setHolidays(prev => [...new Set([...prev, date])].sort());
      setShowHolidayForm(false);
      setNotice('เพิ่มวันหยุดในตัวอย่างแล้ว');
    }
  };
  const createLeave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const d = new FormData(event.currentTarget);
    const id = formString(d, 'employeeId'), employee = employees.find(e => e.id === id);
    if (!employee) { setNotice('กรุณาเลือกพนักงาน'); return; }
    const req: DemoLeave = {
      id: nextId(), employeeId: id, type: formString(d, 'type') as DemoLeave['type'],
      startDate: formString(d, 'startDate'), endDate: formString(d, 'endDate'),
      portion: formString(d, 'portion') as DemoLeave['portion'],
      reason: formString(d, 'reason'), status: 'pending',
    };
    try {
      const days = leaveDays(req, employee.workPattern, holidaySet,
        new Map(shifts.filter(s => s.employeeId === id).map(s => [s.shift.date, s.shift])));
      if (days <= 0) { setNotice('วันที่เลือกไม่มีวันทำงาน'); return; }
      setLeaves(prev => [req, ...prev]); setNotice('สร้างคำขอลาตัวอย่าง ' + days + ' วัน');
      setShowLeaveForm(false);
      setLeaveFilter('pending');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'ข้อมูลวันลาไม่ถูกต้อง'); }
  };
  const addPunch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) { setNotice('กรุณาเลือกพนักงาน'); return; }
    const d = new FormData(event.currentTarget);
    const date = formString(d, 'date'), inTime = formString(d, 'inTime'), outTime = formString(d, 'outTime');
    const nextDay = d.get('nextDay') === 'on';
    const record: AttendanceRecord = {
      id: nextId(), employeeId: selected.id, date,
      checkIn: inTime ? new Date(bangkokInstant(date, inTime)).toISOString() : null,
      checkOut: outTime ? new Date(bangkokInstant(date, outTime, nextDay)).toISOString() : null,
      manualIn: d.get('manual') === 'on', manualOut: d.get('manual') === 'on',
      hrReviewed: d.get('manual') !== 'on',
    };
    if (record.checkIn && record.checkOut && Date.parse(record.checkOut) < Date.parse(record.checkIn)) {
      setNotice('เวลาออกต้องอยู่หลังเวลาเข้า เลือกช่องข้ามวันถ้าทำงานข้ามคืน'); return;
    }
    setPunches(prev => [...prev.filter(p => p.employeeId !== selected.id || p.date !== date), record]);
    setNotice('เพิ่มข้อมูลตอกบัตรเพื่อทดสอบรายงานเท่านั้น');
    setReportMonth(date.slice(0, 7));
    setReportLevel('month');
    setShowPunchForm(false);
  };
  const downloadLeave = async (request: DemoLeave) => {
    const employee = employees.find(x => x.id === request.employeeId);
    if (!employee) { setNotice('ไม่พบพนักงานสำหรับใบลานี้'); return; }
    try {
      if(live){
        const result=await countLeaveForExport(request,employee.workPattern);
        await exportLeaveA5(request,employee.firstName+' '+employee.lastName,employee.code,result.days,result.complete);
        setNotice(result.complete?'ส่งออกใบลา Excel A5 แล้ว':'ส่งออก Excel A5 แล้ว · จำนวนวันลาเบื้องต้น ยังไม่หักวันหยุดบริษัทครบ');
      }else{
        const count=leaveDays(request,employee.workPattern,holidaySet,new Map(shifts.filter(s=>s.employeeId===employee.id).map(s=>[s.shift.date,s.shift])));
        await exportLeaveA5(request,employee.firstName+' '+employee.lastName,employee.code,count);
        setNotice('สร้างไฟล์ Excel ใบลา A5 จากข้อมูลทดลองเรียบร้อยแล้ว');
      }
    } catch (error) {
      setNotice(error instanceof Error ? 'ส่งออก Excel ไม่สำเร็จ: ' + error.message : 'ส่งออก Excel ไม่สำเร็จ');
    }
  };
  const selectedName = (id: string) => {
    const employee = employees.find(item => item.id === id);
    return employee ? employee.firstName + ' ' + employee.lastName : '—';
  };
  return (
    <div className="hr-page" data-hr-view={tab} data-hr-dark={leaveNight ? 'true' : undefined}>
      <aside className="hr-sidebar" aria-label="เมนูจัดการ HR">
        <div className="hr-brand">
          <span className="hr-brand__icon" aria-hidden="true"><img src={import.meta.env.BASE_URL + 'icon.svg'} alt="" /></span>
          <div><strong>Attendance</strong><small>ระบบลงเวลาพนักงาน</small></div>
        </div>
        <div className="hr-sidebar__label">งานประจำวัน</div>
        <nav className="hr-tabs" aria-label="งานประจำวัน">
          {primaryTabs.map(key => {
            const Icon = tabIcons[key];
            return <button type="button" key={key}
              className={tab === key ? 'active' : ''}
              aria-current={tab === key ? 'page' : undefined}
              onClick={() => navigate(key)}>
              <Icon size={20} strokeWidth={1.9} />
              <span>{tabNames[key]}</span>
              {key === 'leave' && pendingCount > 0 && <b className="hr-nav-count">{pendingCount}</b>}
              <ChevronRight className="hr-tab-chevron" size={16} />
            </button>;
          })}
        </nav>
        <div className="hr-sidebar__label">ข้อมูลและการตั้งค่า</div>
        <nav className="hr-tabs" aria-label="ข้อมูลและการตั้งค่า">
          {setupTabs.map(key => {
            const Icon = tabIcons[key];
            return <button type="button" key={key}
              className={tab === key ? 'active' : ''}
              aria-current={tab === key ? 'page' : undefined}
              onClick={() => navigate(key)}>
              <Icon size={20} strokeWidth={1.9} />
              <span>{tabNames[key]}</span>
              <ChevronRight className="hr-tab-chevron" size={16} />
            </button>;
          })}
        </nav>
        <div className="hr-sidebar__bottom">
          <div className="hr-sidebar__demo"><span /> {live?'ระบบจริง':'โหมดทดลอง'}</div>
          {live?<button type="button" className="hr-secondary" disabled={live.busy} onClick={live.signOut}>ออกจากระบบ</button>:<a className="hr-back" href="./?employee-preview=1"><ArrowLeft size={16} /> กลับหน้าตอกบัตร</a>}
        </div>
      </aside>
      <div className="hr-workspace">
        <header className="hr-header">
          <div className="hr-header__identity">
            <span className="hr-mobile-brand" aria-hidden="true"><img src={import.meta.env.BASE_URL + 'icon.svg'} alt="" /></span>
            <div className="hr-header__titles">
              <span className="hr-eyebrow">Attendance / ผู้ดูแลระบบ</span>
              <h1>{tab === 'overview' ? 'จัดการงานวันนี้' : tab === 'leave' && touchLayout ? 'คำขอลา' : tabNames[tab]}</h1>
              <p>{tabDescriptions[tab]}</p>
            </div>
          </div>
          <div className="hr-header__actions">
            <span className="hr-preview-pill"><span /> {live?'ระบบจริง':'โหมดทดลอง'}</span>
            {live?.onBackToEmployee?<button type="button" className="hr-secondary hr-header__exit" aria-label="กลับหน้าตอกบัตร" disabled={live.busy} onClick={live.onBackToEmployee}><ArrowLeft size={17}/><span className="hr-desktop-action">กลับหน้าตอกบัตร</span><span className="hr-mobile-action">ตอกบัตร</span></button>:live?<button type="button" className="hr-secondary hr-header__exit" disabled={live.busy} onClick={live.signOut}><LogOut className="hr-mobile-action-icon" size={17} aria-hidden="true"/>ออกจากระบบ</button>:<a className="hr-header__back hr-header__exit" href="./?employee-preview=1" aria-label="กลับหน้าตอกบัตร"><ArrowLeft size={17}/><span className="hr-desktop-action">หน้าตอกบัตร</span><span className="hr-mobile-action">ตอกบัตร</span></a>}
          </div>
        </header>
        <div className="hr-demo-banner" role="status" data-live={!!live}>
          <Info size={19} />
          <span className="hr-demo-banner__full">{live?'ข้อมูลระบบจริง · รายงานอ้างอิงปฏิทินบริษัท':'พื้นที่ทดลองเท่านั้น — ข้อมูลที่กรอกจะหายเมื่อรีเฟรช ไม่มีการบันทึกเข้าระบบบริษัท'}</span>
          {!live && <span className="hr-demo-banner__short">โหมดทดลอง · ไม่บันทึกข้อมูลจริง</span>}
        </div>
        <nav className="hr-mobile-tabs" aria-label="เมนูจัดการ">
          {[...primaryTabs, ...setupTabs].map(key => {
            const Icon = tabIcons[key];
            return <button type="button" key={key} aria-label={tabNames[key]}
              className={tab === key ? 'active' : ''}
              aria-current={tab === key ? 'page' : undefined}
              onClick={() => navigate(key)}>
              <span className="hr-mobile-tab-icon"><Icon size={23} strokeWidth={1.9} aria-hidden="true" />
                {key === 'leave' && pendingCount > 0 && <b className="hr-nav-count">{pendingCount > 99 ? '99+' : pendingCount}</b>}
              </span><span className="hr-mobile-tab-label">{key==='sites'?'พื้นที่':tabNames[key]}</span>
            </button>;
          })}
        </nav>
        <div className="hr-content-area">
          {notice && <div className="hr-message" role="status">
            <Info size={16} />{notice}
            <button type="button" onClick={() => setNotice('')}>ปิด</button>
          </div>}
          <main className="hr-content">
        {tab === 'overview' && <>
          {(live||samplePreview)&&<DailyAttendanceDashboard employees={employees} employeesReady={!live||live.loaded} employeesError={live?.error??''} leaves={leaves} leavesReady={!live||liveLeaves.ready} leavesError={live?liveLeaves.error:''} preview={!live} onReport={(id,date,record,reviewDay)=>navigate('reports',{id,date,record,reviewDay})}/>}
          {!live&&!samplePreview&&<section className="hr-today">
            <div>
              <span className="hr-today__eyebrow">ภาพรวมระบบ</span><span className="hr-today__mobile">วันนี้</span>
              <h2>วันนี้จัดการอะไรดี?</h2>
              <p>งานสำคัญอยู่ตรงนี้ เริ่มจัดการได้ทันที ไม่ต้องไล่หาเมนู</p>
            </div>
            <div className="hr-today__date"><CalendarDays size={20} />
              {prettyDate(toThaiDate(new Date()))}
            </div>
          </section>}
          <section className="hr-task-board" aria-label="ทางลัดไปยังงานสำคัญ">
            <div className="hr-section-head">
              <div><h3>ทางลัด</h3></div>
            </div>
            <div className="hr-task-grid">
              <button type="button" onClick={() => { setLeaveFilter('pending'); navigate('leave'); }}>
                <span className="hr-task-icon hr-task-icon--warm"><ClipboardList size={22} /></span>
                <span><strong>ตรวจคำขอลา</strong>
                  <small>{live&&(!liveLeaves.ready||liveLeaves.error)?'ยังไม่พร้อมโหลดข้อมูล':pendingCount > 0 ? pendingCount + ' คำขอรออนุมัติ' : 'ยังไม่มีคำขอรออนุมัติ'}</small></span>
                <ChevronRight size={19} />
              </button>
              <button type="button" onClick={() => navigate('schedules')}>
                <span className="hr-task-icon"><CalendarDays size={22} /></span>
                <span><strong>จัดตารางงาน</strong><small>{live?'มอบหมายงานและดูเวลางาน':'เลือกพนักงานและวันทำงาน'}</small></span>
                <ChevronRight size={19} />
              </button>
              <button type="button" onClick={() => navigate('employees')}>
                <span className="hr-task-icon"><Users size={22} /></span>
                <span><strong>รายชื่อพนักงาน</strong><small>{live?'ดูและแก้ไขบัญชีที่สมัครแล้ว':'ดูข้อมูลและเพิ่มพนักงาน'}</small></span>
                <ChevronRight size={19} />
              </button>
            </div>
          </section>
          {!live&&<><div className="hr-section-head hr-section-head--overview">
            <div><h3>ข้อมูลในระบบทดลอง</h3><p>สรุปรายการที่เพิ่มในหน้านี้เท่านั้น</p></div>
          </div>
          <div className="hr-stats">
            <article><Users /><strong>{employees.length}</strong><span>พนักงาน</span></article>
            
            <article><ClipboardList /><strong>{pendingCount}</strong><span>คำขอลารอตรวจ</span></article>
            <article><Clock3 /><strong>{punches.length}</strong><span>รายการเวลา</span></article>
          </div>
          <details className="hr-card hr-system-details">
            <summary><Info size={17} /> รายละเอียดระบบทดลอง <ChevronDown size={17} /></summary>
            <p>การบันทึกเวลาจริง การส่งแจ้งเตือน การเชื่อม Google Calendar และฐานข้อมูลบริษัท
              ยังไม่เปิดใช้ ข้อมูลที่เพิ่มในหน้าผู้ดูแลจะหายเมื่อรีเฟรช</p>
          </details></>}
        </>}
        {tab === 'employees' && <>
          {!showEmployeeForm && !focusedEmployee && <section className="hr-card hr-list-card hr-employee-directory">
            <div className="hr-card-heading hr-card-heading--actions">
              <div><h3>รายชื่อพนักงาน</h3><p>{employees.length} คน</p></div>
              {!live&&<button type="button" className="hr-primary" onClick={() => openEmployeeForm()}><Plus size={18} /> เพิ่มพนักงาน</button>}
            </div>
            {employees.length > 0 && <label className="hr-list-search">
              <Search size={19} />
              <input type="search" aria-label="ค้นหาพนักงาน" value={employeeQuery}
                placeholder="ค้นหาชื่อ รหัส แผนก หรืออีเมล"
                onChange={event => setEmployeeQuery(event.target.value)} />
            </label>}
            {live?.error?<p className="hr-employee-error" role="alert">{live.error}</p>:live&&!live.loaded?<p role="status">กำลังโหลดข้อมูลพนักงาน...</p>:!employees.length ? <div className="hr-empty-state hr-empty-state--large">
              <Users size={30} />
              <strong>{live?'ยังไม่มีพนักงานที่ลงทะเบียน':'ยังไม่มีพนักงานในตัวอย่าง'}</strong>
              <p>{live?'พนักงานเข้าสู่ระบบ Google และกรอกข้อมูลเองได้ทันที':'เริ่มจากเพิ่มพนักงานคนแรก แล้วจึงกำหนดตารางงานให้ได้'}</p>
              {!live&&<button type="button" className="hr-secondary" onClick={() => openEmployeeForm()}><Plus size={17} /> เพิ่มพนักงานคนแรก</button>}
            </div> : !filteredEmployees.length ? <div className="hr-empty-state">
              <Search size={25} /><strong>ไม่พบพนักงานที่ค้นหา</strong>
              <button type="button" className="hr-secondary" onClick={() => setEmployeeQuery('')}>ล้างคำค้นหา</button>
            </div> : <div className="hr-employee-directory-list" role="region" aria-label="รายชื่อพนักงาน">
              {filteredEmployees.map(employee=><button type="button" key={employee.id} className="hr-employee-directory-row" aria-label={'ดูข้อมูล '+employee.firstName+' '+employee.lastName} onClick={()=>{setOpenEmployeeId(employee.id);window.scrollTo({top:0});}}>
                <AdminEmployeeAvatar uid={employee.id} enabled={!!live}/>
                <span className="hr-employee-directory-name"><strong>{employee.firstName} {employee.lastName}</strong><small>{employee.code||'ไม่มีรหัส'}{employee.nickname?' · '+employee.nickname:''}</small><small className="hr-employee-directory-mobile-meta">{[employee.department,employee.position].filter(Boolean).join(' · ')}</small></span>
                <span className="hr-employee-directory-meta"><strong>{employee.department||'—'}</strong><small>{employee.position||'—'} · {employee.workPattern==='office'?'สำนักงาน':'ภาคสนาม'}</small></span>
                <span className={'hr-employee-directory-status'+(employee.active?' is-active':'')}><i aria-hidden="true"/><span>{employee.active?'ใช้งาน':'ปิดใช้งาน'}</span></span>
                <ChevronRight size={18} className="hr-employee-directory-chevron" aria-hidden="true"/>
              </button>)}
            </div>}
            {employeeQuery.trim()&&employees.length>0&&<p className="hr-list-count">แสดง {filteredEmployees.length} จาก {employees.length} คน</p>}
          </section>}
          {!showEmployeeForm && focusedEmployee && <section className="hr-card hr-detail-card hr-employee-detail">
            <div className="hr-card-heading hr-card-heading--actions">
              <button type="button" className="hr-secondary" onClick={()=>{setOpenEmployeeId(null);window.scrollTo({top:0});}}><ArrowLeft size={17}/> กลับรายชื่อ</button>
            </div>
            <div className="hr-employee-detail-identity">
              <AdminEmployeeAvatar uid={focusedEmployee.id} enabled={!!live}/>
              <div><h3>{focusedEmployee.firstName} {focusedEmployee.lastName}</h3>
                <p>รหัส {focusedEmployee.code}{focusedEmployee.nickname ? ' · ' + focusedEmployee.nickname : ''}</p></div>
            </div>
            <div className="hr-detail-grid">
              <div><span>แผนก</span><strong>{focusedEmployee.department}</strong></div>
              <div><span>ตำแหน่ง</span><strong>{focusedEmployee.position}</strong></div>
              <div><span>วันเริ่มงาน</span><strong>{prettyDate(focusedEmployee.startDate)}</strong></div>
              <div><span>ลักษณะงาน</span><strong>{focusedEmployee.workPattern === 'office' ? 'สำนักงาน · จันทร์–ศุกร์' : 'ภาคสนาม · จันทร์–เสาร์'}</strong></div>
              <div><span>เวลาทำงาน</span><strong>08:00–17:00 น.</strong></div>
              {(live||samplePreview)&&<div><span>สิทธิ์ระบบ</span><strong>{effectiveRoles({...focusedEmployee,role:focusedEmployee.role??'employee'}).map(r=>ROLE_LABEL[r]).join(' · ')}</strong></div>}
            </div>
            <div className="hr-employee-account"><ShieldCheck size={20} aria-hidden="true"/><div><strong>บัญชี Google</strong><span>{focusedEmployee.googleEmail}</span><small>{live?(focusedEmployee.active?'บัญชีเปิดใช้งาน':'ระงับสิทธิ์แล้ว'):(focusedEmployee.active ? 'กำหนดบัญชีแล้ว · ยังไม่เปิดสิทธิ์จริง' : 'ระงับสิทธิ์ในโหมดทดลอง')}</small></div></div>
            {(live||samplePreview)&&<EmployeeRoleEditor key={focusedEmployee.id+':'+effectiveRoles({...focusedEmployee,role:focusedEmployee.role??'employee'}).join(',')} account={{...focusedEmployee,role:focusedEmployee.role??'employee'}} allowAdmin={live?live.canManageSites:previewParams?.get('hr-role')!=='admin'} disabled={employeeBusy||!!live&&!live.setRoles} preview={!live} onSave={async(roles,expected)=>{
                setEmployeeBusy(true);try{if(live?.setRoles)await live.setRoles(focusedEmployee.id,roles,expected);else if(!live)setEmployees(old=>old.map(p=>p.id===focusedEmployee.id?{...p,role:'employee',roles}:p));setNotice(live?'บันทึกสิทธิ์เรียบร้อย':'บันทึกสิทธิ์ทดลองแล้ว · ไม่ได้แก้ข้อมูลจริง');}finally{setEmployeeBusy(false);}
              }}/>}
            <div className="hr-inline-actions">
              <button type="button" className="hr-secondary" onClick={() => openEmployeeForm(focusedEmployee.id)}>แก้ไขข้อมูล</button>

              <button type="button" className="hr-primary" disabled={!focusedEmployee.active} onClick={() => {
                navigate('schedules'); setSelectedEmployee(focusedEmployee.id);
              }}><CalendarDays size={18} /> จัดตารางงาน</button>
              <button type="button" className="hr-secondary" disabled={employeeBusy} onClick={async () => {
                if(live){setEmployeeBusy(true);try{await live.setActive(focusedEmployee.id,!focusedEmployee.active);setNotice(focusedEmployee.active?'ระงับสิทธิ์แล้ว':'เปิดใช้งานแล้ว');}catch(e){setNotice(e instanceof Error?e.message:'ดำเนินการไม่สำเร็จ');}finally{setEmployeeBusy(false);}}
                else{setEmployees(prev=>prev.map(item=>item.id===focusedEmployee.id?{...item,active:!item.active}:item));setNotice(focusedEmployee.active?'ระงับสิทธิ์ในโหมดทดลองแล้ว':'เปิดใช้งานในโหมดทดลองแล้ว');}
                if(focusedEmployee.active&&selectedEmployee===focusedEmployee.id)setSelectedEmployee('');
              }}>{focusedEmployee.active ? 'ระงับสิทธิ์' : 'เปิดใช้งาน'}</button>
            </div>
          </section>}
          {showEmployeeForm && <section className="hr-card hr-edit-panel">
            <div className="hr-card-heading hr-card-heading--actions">
              <div><h3>{editingEmployee ? 'แก้ไขข้อมูลพนักงาน' : 'เพิ่มพนักงานใหม่'}</h3><p>กำหนดข้อมูลพนักงานและบัญชี Google สำหรับเข้าสู่ระบบ</p></div>
              <button type="button" className="hr-icon-button" onClick={closeEmployeeForm} aria-label="ปิดฟอร์มพนักงาน">
                <X size={20} /></button>
            </div>
            <form key={editingEmployeeId ?? 'new'} className="hr-form" noValidate onSubmit={saveEmployee} onChange={event=>{const target=event.target as HTMLInputElement;if(target.name&&target.value.trim())setEmployeeMissing(old=>old.filter(x=>x!==target.name));}}>
              <div className="hr-form-grid">
                <label>รหัสพนักงาน<input name="code" aria-invalid={employeeMissing.includes('code')} maxLength={50} defaultValue={editingEmployee?.code ?? ''} required placeholder="เช่น EMP001" /></label>
                <label>บัญชี Google<input name="googleEmail" aria-invalid={employeeMissing.includes('googleEmail')} maxLength={254} readOnly={!!live} type="email" required autoComplete="off" spellCheck={false} defaultValue={editingEmployee?.googleEmail ?? ''} placeholder="name@gmail.com" /></label>
                <label>ชื่อ<input name="firstName" aria-invalid={employeeMissing.includes('firstName')} maxLength={100} defaultValue={editingEmployee?.firstName ?? ''} required /></label>
                <label>นามสกุล<input name="lastName" aria-invalid={employeeMissing.includes('lastName')} maxLength={100} defaultValue={editingEmployee?.lastName ?? ''} required /></label>
                <label>ชื่อเล่น<input name="nickname" defaultValue={editingEmployee?.nickname ?? ''} /></label>
                <label>แผนก<input name="department" aria-invalid={employeeMissing.includes('department')} maxLength={100} defaultValue={editingEmployee?.department ?? ''} required /></label>
                <label>ตำแหน่ง<input name="position" aria-invalid={employeeMissing.includes('position')} maxLength={100} defaultValue={editingEmployee?.position ?? ''} required /></label>
                <label>วันที่เริ่มงาน<AttendanceDate name="startDate" aria-invalid={employeeMissing.includes('startDate')} required defaultValue={editingEmployee?.startDate ?? today} onChange={()=>setEmployeeMissing(old=>old.filter(x=>x!=='startDate'))}/></label>
                <label>ลักษณะงาน<AttendanceSelect name="workPattern" defaultValue={editingEmployee?.workPattern ?? 'office'}>
                  <option value="office">สำนักงาน (จ.–ศ.)</option><option value="field">ช่าง / ภาคสนาม (จ.–ส.)</option>
                </AttendanceSelect></label>
                <div><strong>เวลาทำงาน</strong><p>08:00–17:00 น.</p></div>
              </div>
              <div className="hr-employee-note"><Info size={18} aria-hidden="true"/> {live?'บัญชี Google ผูกกับ UID ของพนักงานแล้ว ไม่สามารถแก้ไขอีเมลจากฟอร์มนี้':'อีเมลต้องตรงกับบัญชี Google ที่พนักงานใช้เข้าสู่ระบบ ขณะนี้ยังไม่เชื่อมสิทธิ์จริง'}</div>
              {employeeError && <p className="hr-employee-error" role="alert">{employeeError}</p>}
              <div className="hr-inline-actions">
                <button type="button" className="hr-secondary" onClick={closeEmployeeForm}>ยกเลิก</button>
                <button className="hr-primary" type="submit" disabled={employeeBusy}>{editingEmployee ? <CheckCircle2 size={18} /> : <Plus size={18} />}{editingEmployee ? 'บันทึกข้อมูล' : 'เพิ่มพนักงาน'}</button>
              </div>
            </form>
          </section>}
        </>}
        {live&&tab==='schedules'&&<section className="hr-card"><h3>เวลาทำงานประจำ</h3><div className="hr-detail-grid"><div><span>สำนักงาน</span><strong>จันทร์–ศุกร์</strong></div><div><span>ภาคสนาม</span><strong>จันทร์–เสาร์</strong></div><div><span>เวลางาน</span><strong>08:00–17:00</strong></div><div><span>เวลาเริ่ม OT</span><strong>19:00 น.</strong></div></div><p>วันหยุดบริษัทจะอัปเดตเมื่อเชื่อมปฏิทินแล้ว</p></section>}
        {live&&tab==='schedules'&&<LiveWorkPanel employees={employees}/>}
        {tab==='sites'&&(live?<LiveSitesPanel readOnly={!live.canManageSites}/>:<SandboxSitesPanel readOnly={previewParams?.get('hr-role')==='admin'}/>)}
        {tab==='reports'&&(live||samplePreview)&&<>
          <nav className="hr-report-scope" aria-label="ประเภทรายงาน">
            <button type="button" aria-pressed={reportScope==='company'} onClick={()=>{setDailyReportTarget(null);setReportScope('company');}}><Users size={19}/> สรุปทุกคน</button>
            <button type="button" aria-pressed={reportScope==='individual'} onClick={()=>setReportScope('individual')}><ClipboardList size={19}/> รายบุคคล</button>
          </nav>
          {reportScope==='company'?<CompanyReportPanel employees={employees} employeesReady={!live||live.loaded} employeesError={live?.error??''} leaves={leaves} leavesReady={!live||liveLeaves.ready} leavesError={live?liveLeaves.error:''} period={summaryPeriod} onPeriod={setSummaryPeriod} preview={!live} onEmployee={(id,date,record)=>navigate('reports',{id,date,record})}/>:<LiveReportPanel key={dailyReportTarget?dailyReportTarget.id+':'+dailyReportTarget.date+':'+(dailyReportTarget.reviewDay?'review':'month'):'reports'} employees={employees} leaves={leaves} leavesReady={!live||liveLeaves.ready} leavesError={live?liveLeaves.error:''} initialEmployeeId={dailyReportTarget?.id} initialDate={dailyReportTarget?.date} initialRecord={dailyReportTarget?.record} initialReviewDay={dailyReportTarget?.reviewDay} preview={!live}/>}
        </>}
        {live&&tab==='holidays'&&<LiveHolidayPanel/>}
        {!live&&tab === 'schedules' && <>
          <section className="hr-card hr-step-card">
            <div className="hr-card-heading">
              <div><h3>เลือกคนและวันที่ต้องการจัดการ</h3>
                <p>เลือกพนักงานก่อน แล้วดูตารางที่ใช้ในวันนั้นได้ทันที</p></div>
            </div>
            <div className="hr-form-grid hr-form-grid--two">
              <label>พนักงาน<AttendanceSelect value={selectedEmployee} onChange={event => setSelectedEmployee(event.target.value)}>
                <option value="">เลือกพนักงาน</option>
                {employees.filter(e => e.active).map(e => <option key={e.id} value={e.id}>{e.code} — {e.firstName}</option>)}
              </AttendanceSelect></label>
              <label>วันที่<AttendanceDate  value={workday} onChange={event => setWorkday(event.target.value)} /></label>
            </div>
            {chosenShift ? <div className="hr-status-info"><CalendarDays size={19} />
              ตารางปัจจุบัน: <strong>{showShift(chosenShift)}</strong></div> :
              <div className="hr-inline-tip"><Info size={18} /> ยังไม่มีพนักงานให้เลือก
                <button type="button" className="hr-text-button" onClick={() => navigate('employees')}>ไปเพิ่มพนักงาน</button>
              </div>}
            <div className="hr-inline-actions">
              <button type="button" className="hr-primary" disabled={!selected?.active}
                onClick={() => setShowShiftForm(true)}><Plus size={18} /> กำหนดตารางวันนี้</button>
            </div>
          </section>
          {showShiftForm && <section className="hr-card hr-edit-panel">
            <div className="hr-card-heading hr-card-heading--actions">
              <div><h3>กำหนดตารางรายวัน</h3><p>สำหรับ {selected ? selected.firstName : 'พนักงานที่เลือก'} · {prettyDate(workday)}</p></div>
              <button type="button" className="hr-icon-button" aria-label="ปิดฟอร์มตารางงาน"
                onClick={() => setShowShiftForm(false)}><X size={20} /></button>
            </div>
            <form className="hr-form" onSubmit={createShift}>
              <div className="hr-form-grid">
                <label>วันที่<AttendanceDate  name="date" required value={workday}
                  onChange={event => setWorkday(event.target.value)} /></label>
                <label>ประเภทวัน<AttendanceSelect name="kind" defaultValue="work">
                  <option value="work">วันทำงาน</option><option value="off">วันหยุดตามตาราง</option>
                  <option value="holiday">วันหยุดบริษัท</option>
                </AttendanceSelect></label>
                <div><strong>เวลาทำงานปกติ</strong><p>08:00–17:00 น. · พัก 17:00–19:00 น.</p></div>
                <label>งานที่ได้รับ<input name="title" placeholder="เช่น ติดตั้งอุปกรณ์" /></label>
              </div>
              <div className="hr-inline-actions">
                <button type="button" className="hr-secondary" onClick={() => setShowShiftForm(false)}>ยกเลิก</button>
                <button type="submit" className="hr-primary" disabled={!selected?.active}>บันทึกตาราง</button>
              </div>
            </form>
          </section>}
          <section className="hr-card hr-list-card">
            <div className="hr-card-heading"><div><h3>ตารางที่กำหนดไว้</h3>
              <p>รายการที่กำหนดเองในตัวอย่าง ({shifts.length} รายการ)</p></div></div>
            {!shifts.length ? <div className="hr-empty-state"><CalendarDays size={26} />
              <strong>ยังไม่ได้กำหนดตารางเพิ่มเติม</strong>
              <p>เลือกพนักงานด้านบน แล้วกดกำหนดตารางวันนี้</p></div> :
              <div className="hr-table-wrap" role="region" aria-label="ตารางงาน" tabIndex={0}><table>
                <thead><tr><th>พนักงาน</th><th>วันที่</th><th>ตาราง</th><th>จัดการ</th></tr></thead>
                <tbody>{shifts.map(item => <tr key={item.employeeId + item.shift.date}>
                  <td>{selectedName(item.employeeId)}</td><td>{prettyDate(item.shift.date)}</td>
                  <td>{showShift(item.shift)}</td>
                  <td><button type="button" className="hr-text-button" onClick={() =>
                    setShifts(prev => prev.filter(x => x !== item))}>ลบรายการ</button></td>
                </tr>)}</tbody>
              </table></div>}
          </section>
        </>}
        {!live&&tab === 'holidays' && <>
          {!showHolidayForm && <section className="hr-card hr-list-card">
            <div className="hr-card-heading hr-card-heading--actions">
              <div><h3>วันหยุดบริษัท</h3><p>ตรวจสอบวันหยุดที่ใช้กับตารางงานและการลา</p></div>
              <button type="button" className="hr-primary" onClick={() => setShowHolidayForm(true)}>
                <Plus size={18} /> เพิ่มวันหยุด
              </button>
            </div>
            {!holidays.length ? <div className="hr-empty-state hr-empty-state--large">
              <CalendarOff size={30} /><strong>ยังไม่มีวันหยุดบริษัทในตัวอย่าง</strong>
              <p>เพิ่มวันที่ต้องการเพื่อใช้คำนวณตารางงานทดลอง</p>
            </div> : <div className="hr-holiday-list">
              {holidays.map(date => <div key={date}>
                <span><CalendarDays size={18} /> {prettyDate(date)}</span>
                <button type="button" className="hr-text-button" onClick={() =>
                  setHolidays(current => current.filter(item => item !== date))}>ลบวันหยุด</button>
              </div>)}
            </div>}
          </section>}
          {showHolidayForm && <section className="hr-card hr-edit-panel">
            <div className="hr-card-heading hr-card-heading--actions">
              <div><h3>เพิ่มวันหยุด</h3><p>เลือกวันที่ต้องการเพิ่มในปฏิทินบริษัทตัวอย่าง</p></div>
              <button type="button" className="hr-icon-button" aria-label="ปิดฟอร์มวันหยุด"
                onClick={() => setShowHolidayForm(false)}><X size={20} /></button>
            </div>
            <form className="hr-form" onSubmit={addHoliday}>
              <div className="hr-form-grid hr-form-grid--two">
                <label>วันที่<AttendanceDate  name="holiday" defaultValue={today} required /></label>
              </div>
              <div className="hr-inline-actions">
                <button type="button" className="hr-secondary" onClick={() => setShowHolidayForm(false)}>ยกเลิก</button>
                <button type="submit" className="hr-primary"><Plus size={18} /> บันทึกวันหยุด</button>
              </div>
            </form>
          </section>}
          <p className="hr-helper-note">ปฏิทินบริษัทจาก Google Calendar ยังไม่ได้เชื่อมต่อ — รายการนี้เป็นข้อมูลทดลองเท่านั้น</p>
        </>}
        {tab === 'leave' && <>
          {!showLeaveForm && <AdminLeavePanel
            leaves={leaves} employees={employees}
            ready={!live||liveLeaves.ready} error={live?liveLeaves.error:''}
            employeesReady={!live||live.loaded} employeesError={live?.error??''}
            filter={leaveFilter} onFilter={setLeaveFilter}
            onReview={decideLeave} onExport={downloadLeave}
            readAttachment={live?request=>readLeaveAttachment(request.employeeId,request.id):undefined}
            onCreate={!live?()=>setShowLeaveForm(true):undefined}
          />}
          {!live&&showLeaveForm && <section className="hr-card hr-edit-panel">
            <div className="hr-card-heading hr-card-heading--actions">
              <div><h3>สร้างใบลาทดลอง</h3><p>ใช้สำหรับตรวจหน้าจอการอนุมัติ — ไม่ส่งคำขอจริง</p></div>
              <button type="button" className="hr-icon-button" aria-label="ปิดฟอร์มสร้างใบลา"
                onClick={() => setShowLeaveForm(false)}><X size={20} /></button>
            </div>
            <form className="hr-form" onSubmit={createLeave}>
              <div className="hr-form-grid">
                <label>พนักงาน<AttendanceSelect name="employeeId" required>
                  <option value="">เลือกพนักงาน</option>
                  {employees.map(employee => <option key={employee.id} value={employee.id}>
                    {employee.code} — {employee.firstName}</option>)}
                </AttendanceSelect></label>
                <label>ประเภทการลา<AttendanceSelect name="type">
                  {sampleLeaveTypes.map(type => <option key={type}>{type}</option>)}
                </AttendanceSelect></label>
                <label>เริ่มลา<AttendanceDate name="startDate"  defaultValue={today} required /></label>
                <label>สิ้นสุด<AttendanceDate name="endDate"  defaultValue={today} required /></label>
                <label>ระยะเวลา<AttendanceSelect name="portion">
                  <option value="full">เต็มวัน</option><option value="morning">ครึ่งวันเช้า</option>
                  <option value="afternoon">ครึ่งวันบ่าย</option>
                </AttendanceSelect></label>
                <label>หมายเหตุ<input name="reason" /></label>
              </div>
              <div className="hr-inline-actions">
                <button type="button" className="hr-secondary" onClick={() => setShowLeaveForm(false)}>ยกเลิก</button>
                <button type="submit" className="hr-primary" disabled={!employees.length}>สร้างใบลา</button>
              </div>
              {!employees.length && <p className="hr-muted">ต้องเพิ่มพนักงานในหน้าพนักงานก่อน</p>}
            </form>
          </section>}
        </>}
        {!live&&!samplePreview&&tab === 'reports' && <>
          <section className="hr-card hr-report-picker">
            <div className="hr-card-heading">
              <div><h3>รายงานเวลาเข้า–ออก</h3><p>เลือกพนักงาน แล้วดูจากรายปีไปยังรายเดือนและรายวัน</p></div>
            </div>
            <div className="hr-form-grid hr-form-grid--two">
              <label>พนักงาน<AttendanceSelect value={selectedEmployee} onChange={event => {
                setSelectedEmployee(event.target.value);
                setReportLevel('year');
              }}>
                <option value="">เลือกพนักงาน</option>
                {employees.map(employee => <option key={employee.id} value={employee.id}>
                  {employee.code} — {employee.firstName}</option>)}
              </AttendanceSelect></label>
            </div>
            <div className="hr-report-breadcrumb" aria-label="ระดับรายงาน">
              <button type="button" aria-current={reportLevel === 'year' ? 'step' : undefined}
                onClick={() => { setShowPunchForm(false); setReportLevel('year'); }}>รายปี {year}</button>
              {reportLevel !== 'year' && <>
                <ChevronRight size={16} />
                <button type="button" aria-current={reportLevel === 'month' ? 'step' : undefined}
                  onClick={() => { setShowPunchForm(false); setReportLevel('month'); }}>เดือน {month}</button>
              </>}
              {reportLevel === 'day' && <>
                <ChevronRight size={16} />
                <span>วันที่ {prettyDate(reportDay)}</span>
              </>}
            </div>
          </section>
          {reportLevel === 'year' && <section className="hr-card hr-list-card">
            <div className="hr-card-heading hr-card-heading--actions">
              <div><h3>เลือกรายเดือน</h3><p>เลือกเดือนเพื่อดูบัตรตอกเวลาและรอบ OT</p></div>
              <label className="hr-year-field">ปี (ค.ศ.)
                <input type="number" min="2020" max="2100" value={year}
                  aria-label="ปีของรายงาน" onChange={event => {
                    const nextYear = Number(event.target.value);
                    if (Number.isInteger(nextYear) && nextYear >= 2020 && nextYear <= 2100) {
                      setReportMonth(String(nextYear) + '-01');
                    }
                  }} />
              </label>
            </div>
            {!selected && <p className="hr-muted">เลือกพนักงานด้านบนเพื่อดูข้อมูลรายปี</p>}
            <div className="hr-year-months" role="group" aria-label="เลือกเดือนรายงาน">
              {Array.from({ length: 12 }, (_, index) => {
                const currentMonth = String(index + 1).padStart(2, '0');
                const count = selected ? filteredPunches.filter(record =>
                  record.date.startsWith(String(year) + '-' + currentMonth)).length : 0;
                return <button type="button" key={currentMonth} onClick={() => {
                  setReportMonth(String(year) + '-' + currentMonth);
                  setReportLevel('month');
                }}>
                  <CalendarDays size={20} />
                  <strong>{new Intl.DateTimeFormat('th-TH', { month: 'long', timeZone: 'Asia/Bangkok' })
                    .format(new Date(Date.UTC(year, index, 1)))}</strong>
                  <small>{count ? count + ' รายการเวลา' : 'ยังไม่มีข้อมูล'}</small>
                  <ChevronRight size={16} />
                </button>;
              })}
            </div>
          </section>}
          {reportLevel === 'month' && <>
            <section className="hr-card hr-report-summary">
              <div className="hr-card-heading hr-card-heading--actions">
                <div><h3>รายงานประจำเดือน</h3><p>รอบ OT {prettyDate(attendanceCycleBounds(year, month).from)} – {prettyDate(overtime.through)}</p></div>
                <label className="hr-month-field">เดือน
                  <AttendanceDate mode="month" value={reportMonth} onChange={event => {
                    if (event.target.value) setReportMonth(event.target.value);
                  }} />
                </label>
              </div>
              <div className="hr-stats">
                <article><Clock3 /><strong>{formatMinutes(overtime.minutes)}</strong><span>OT ทดลอง</span></article>
                <article><Info /><strong>{overtime.missingCheckoutCount}</strong><span>ข้อมูลเข้า–ออกไม่ครบ</span></article>
                <article><ShieldCheck /><strong>{overtime.pendingHrReviewCount}</strong><span>รอ HR ตรวจ</span></article>
              </div>
            </section>
            {!showPunchForm && <section className="hr-card hr-list-card">
              <div className="hr-card-heading hr-card-heading--actions">
                <div><h3>บัตรตอกเวลารายวัน</h3><p>กดวันที่เพื่อดูรายละเอียด · แสดงทุกวันรวมวันหยุด</p></div>
                <button type="button" className="hr-secondary" disabled={!selected}
                  onClick={() => setShowPunchForm(true)}><Plus size={17} /> เพิ่มเวลาทดลอง</button>
              </div>
              {!selected ? <div className="hr-empty-state"><Users size={25} />
                <strong>เลือกพนักงานก่อน</strong></div> : <div className="hr-table-wrap hr-report-timecard hr-report-timecard--demo" role="region" aria-label="บัตรตอกเวลาประจำเดือน" tabIndex={0}>
                <table><thead><tr><th>วันที่</th><th>เข้า</th><th>ออก</th><th>สาย (นาที)</th><th>OT</th></tr></thead>
                  <tbody>{cycleTimecard(year, month, filteredPunches).map(row => {
                  const shift = effectiveShift(row.date, selected.workPattern, holidaySet,
                    shifts.find(s => s.employeeId === selected.id && s.shift.date === row.date)?.shift);
                  const otResult = row.record && row.checkOut
                    ? sumOvertimeCycle([row.record], cycleStart.getUTCFullYear(), cycleStart.getUTCMonth()+1, holidaySet, selected.workPattern, overrides) : null;
                  const ot = otResult && otResult.pendingHrReviewCount === 0 && otResult.missingCheckoutCount === 0
                    ? otResult.minutes : null;
                  const originalLate = row.record ? latenessMinutes(row.record.checkIn, shift) : null;
                  const late = row.record ? latenessMinutes(row.record.checkIn, shift, Boolean(lateExemptions[row.record.id])) : null;
                  return <tr key={row.date}>
                    <td><button type="button" className="hr-date-link" onClick={() => {
                      setReportDay(row.date);
                      setReportLevel('day');
                    }}>{prettyDate(row.date)} <ChevronRight size={15} /></button></td>
                    <td>{row.checkIn ? new Date(row.checkIn).toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                    <td>{row.checkOut ? new Date(row.checkOut).toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                    <td>{late ?? '—'}
                      {row.record && originalLate !== null && originalLate > 0 && (
                        lateExemptions[row.record.id]
                          ? <small>ยกเว้น: {lateExemptions[row.record.id]}</small>
                          : <button type="button" className="hr-text-button" onClick={() => {
                              setEditingExemptionId(row.record?.id ?? null); setExemptionReason('');
                            }}>HR ยกเว้น</button>
                      )}
                      {row.record && editingExemptionId === row.record.id && (
                        <form className="hr-excuse" onSubmit={event => {
                          event.preventDefault();
                          if (!exemptionReason.trim()) return;
                          setLateExemptions(prev => ({ ...prev, [row.record!.id]: exemptionReason.trim() }));
                          setEditingExemptionId(null); setExemptionReason('');
                        }}>
                          <input type="text" required placeholder="เหตุผลที่ HR ยกเว้น" value={exemptionReason}
                            onChange={event => setExemptionReason(event.target.value)} />
                          <button type="submit" className="hr-text-button">บันทึกเหตุผล</button>
                        </form>
                      )}
                    </td>
                    <td>{ot === null ? '—' : formatMinutes(ot)}
                      {row.record?.manualOut && !row.record.hrReviewed && (
                        <button type="button" className="hr-text-button" onClick={() => {
                          setPunches(prev => prev.map(item => item.id === row.record!.id ? { ...item, hrReviewed: true } : item));
                        }}>HR ตรวจแล้ว</button>
                      )}
                    </td>
                  </tr>;
                })}</tbody>
                </table>
              </div>}
            </section>}
            {showPunchForm && <section className="hr-card hr-edit-panel">
              <div className="hr-card-heading hr-card-heading--actions">
                <div><h3>เพิ่มข้อมูลเวลาเพื่อทดสอบ</h3><p>ข้อมูลตัวอย่าง ไม่บันทึกการตอกบัตรจริง</p></div>
                <button type="button" className="hr-icon-button" aria-label="ปิดฟอร์มเพิ่มเวลา"
                  onClick={() => setShowPunchForm(false)}><X size={20} /></button>
              </div>
              <form className="hr-form" onSubmit={addPunch}>
                <div className="hr-form-grid">
                  <label>วันทำงาน<AttendanceDate name="date"  defaultValue={today} required /></label>
                  <label>เวลาเข้า<input name="inTime" type="text" inputMode="numeric" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" placeholder="HH:mm" /></label>
                  <label>เวลาออก<input name="outTime" type="text" inputMode="numeric" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" placeholder="HH:mm" /></label>
                  <label className="hr-check"><input name="nextDay" type="checkbox" /> เวลาออกเป็นวันถัดไป</label>
                  <label className="hr-check"><input name="manual" type="checkbox" /> พนักงานกรอกย้อนหลัง (รอ HR ตรวจ)</label>
                </div>
                <div className="hr-inline-actions">
                  <button type="button" className="hr-secondary" onClick={() => setShowPunchForm(false)}>ยกเลิก</button>
                  <button type="submit" className="hr-primary" disabled={!selected}>เพิ่มรายการทดสอบ</button>
                </div>
              </form>
            </section>}
          </>}
          {reportLevel === 'day' && <section className="hr-card hr-day-details">
            <div className="hr-card-heading hr-card-heading--actions">
              <div><h3>รายละเอียดวันที่ {prettyDate(reportDay)}</h3>
                <p>{selected ? selected.firstName + ' ' + selected.lastName : 'กรุณาเลือกพนักงาน'}</p></div>
              <button type="button" className="hr-secondary" onClick={() => setReportLevel('month')}>
                <ArrowLeft size={16} /> กลับรายเดือน
              </button>
            </div>
            {(() => {
              const record = filteredPunches.find(item => item.date === reportDay);
              const time = (value: string | null | undefined) => value
                ? new Date(value).toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok',
                  hour: '2-digit', minute: '2-digit' }) : '—';
              return <div className="hr-day-grid">
                <div><span>เวลาเข้า</span><strong>{time(record?.checkIn)}</strong></div>
                <div><span>เวลาออก</span><strong>{time(record?.checkOut)}</strong></div>
                <div><span>ข้อมูล</span><strong>{record ? 'มีรายการทดลอง' : 'ยังไม่มีรายการ'}</strong></div>
              </div>;
            })()}
          </section>}
          <p className="hr-helper-note">รายงานและเวลาที่แสดงเป็นข้อมูลทดลองจากหน้านี้ ยังไม่เชื่อมการลงเวลาจริงหรือระบบส่งออก Excel รายงาน</p>
        </>}
                  </main>
          <footer className="hr-footer"><RefreshCcw size={15} /> {live?'ข้อมูลพนักงานบันทึกใน Firebase':'ข้อมูลทดลองจะถูกล้างเมื่อรีเฟรชหน้าเว็บ'}</footer>
        </div>
      </div>
    </div>
  );
}
