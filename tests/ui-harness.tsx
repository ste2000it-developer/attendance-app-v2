import React from 'react';
import {createRoot} from 'react-dom/client';
import type {User} from 'firebase/auth';
import ProfilePage from '../src/ProfilePage';
import AdminEmployeeAvatar,{AdminAvatarCacheProvider,type AvatarSource} from '../src/AdminEmployeeAvatar';
import HistoryPage from '../src/HistoryPage';
import AdminLeavePanel, {type LeaveFilter} from '../src/AdminLeavePanel';
import type {Employee} from '../src/domain/attendanceRules';
import type {StoredLeave} from '../src/liveLeave';
import {AppScreen} from '../src/App';
import PunchSuccess from '../src/PunchSuccess';
import {useForegroundLocation} from '../src/liveAttendance';
import {awaitPushTest} from '../src/employeePush';
import {SitesPanelView} from '../src/LiveAttendanceAdmin';
import '../src/hr-preview.css';
import '../src/hr-redesign.css';
import {AttendanceSelect,AttendanceDate} from '../src/AttendanceControls';
import '../src/live-access.css';
import '../src/styles.css';
import '../src/hr-touch-app.css';
import '../src/hr-leave-native.css';
import '../src/hr-employees-compact.css';
const noop=()=>{};
const roleParam=new URLSearchParams(location.search).get('role');
const role={role:roleParam==='employee'?'employee' as const:'dev' as const,active:roleParam!=='inactive-dev',code:'QA',firstName:'ทดสอบ',lastName:'ระบบ'};
const user={uid:'ui-qa-fixture',email:'qa@example.invalid'} as User;
document.documentElement.dataset.view='profile';document.documentElement.dataset.period='night';
const isForm=location.search.includes('form=1');
const isSandbox=location.search.includes('sandbox=1');
const isSuccess=location.search.includes('success=1');
const successNight=!location.search.includes('light=1');
const isGps=location.search.includes('gps=1');
const isPush=location.search.includes('push=1');
function PushFixture(){
 const [status,setStatus]=React.useState('idle');
 const begin=()=>{setStatus('pending');void awaitPushTest(()=>new Promise(()=>{})).then(r=>setStatus(r.received&&r.displayed?'received':'unconfirmed'),()=>setStatus('error'));};
 return <div><button onClick={begin}>test push</button><output id="qa-push">{status}</output></div>;
}
function GpsFixture(){
 const state=useForegroundLocation(true);
 return <div><output id="qa-gps">{state.reading?'ready':state.error||'checking'}</output><output id="qa-gps-lat">{state.reading?.latitude??''}</output><button onClick={state.request}>retry</button><button onClick={()=>state.publishFix({latitude:13.999,longitude:100.5,accuracyMeters:10},Date.now())}>publish punch fix</button></div>;
}
const isAdminLeave=location.search.includes('admin-leave=1');
const testEmployees:Employee[]=[
 {id:'qa-a',code:'QA001',firstName:'สมชาย',lastName:'ทดสอบระบบชื่อยาวสำหรับจอมือถือ',nickname:'ชาย',department:'ฝ่ายช่าง',position:'ช่าง',startDate:'2026-01-01',workPattern:'field',active:true},
 {id:'qa-b',code:'QA002',firstName:'สมหญิง',lastName:'ทดลอง',department:'สำนักงาน',position:'ธุรการ',startDate:'2026-01-01',workPattern:'office',active:true},
];
const testLeaves:StoredLeave[]=[
 {id:'qa-one',employeeId:'qa-a',type:'ลาป่วย',startDate:'2026-12-18',endDate:'2026-12-18',portion:'morning',status:'pending',reason:'เหตุผลทดลองที่ต้องอ่านได้ครบทุกอุปกรณ์',attachmentName:'test-medical-document-long-file-name.png'},
 {id:'qa-two',employeeId:'qa-b',type:'ลาเพื่อฝึกอบรม/พัฒนาความรู้',startDate:'2026-12-17',endDate:'2026-12-19',portion:'full',status:'pending',reason:'ทดสอบการลาอบรม'},
 {id:'qa-three',employeeId:'qa-b',type:'อื่น ๆ',startDate:'2026-12-09',endDate:'2026-12-09',portion:'afternoon',status:'approved'},
 {id:'qa-four',employeeId:'qa-a',type:'ลาฉุกเฉิน',startDate:'2026-12-08',endDate:'2026-12-08',portion:'full',status:'rejected'},
];
function AdminLeaveFixture(){
 const [leaves,setLeaves]=React.useState(testLeaves);
 const [filter,setFilter]=React.useState<LeaveFilter>('pending');
 const [fail,setFail]=React.useState(true);
 React.useEffect(()=>{
  document.documentElement.classList.add('hr-admin-active');
  document.body.classList.add('hr-admin-active');
  return()=>{document.documentElement.classList.remove('hr-admin-active');document.body.classList.remove('hr-admin-active');};
 },[]);
 return <div className="hr-page" data-hr-view="leave" data-hr-dark={location.search.includes("leave-night=1") ? "true" : undefined}><aside className="hr-sidebar"><strong>Attendance</strong></aside><div className="hr-workspace"><header className="hr-header"><h1>การลา</h1></header><main className="hr-content-area"><AdminLeavePanel leaves={leaves} employees={testEmployees} ready error="" employeesReady employeesError="" filter={filter} onFilter={setFilter}
  onReview={async(request,status)=>{if(fail){setFail(false);throw new Error('บันทึกไม่สำเร็จ ทดลองใหม่');}setLeaves(old=>old.map(r=>r.id===request.id?{...r,status}:r));}}
  onExport={async()=>{}}
  readAttachment={async()=>new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lfoAAAAASUVORK5CYII='),c=>c.charCodeAt(0))],{type:'image/png'})}
 /></main></div></div>;
}
function AvatarSyncFixture(){
 const generation=React.useRef(1);
 const present=React.useRef(true);
 const [reads,setReads]=React.useState(0);
 const [checks,setChecks]=React.useState(0);
 const [second,setSecond]=React.useState(false);
 const source=React.useMemo<AvatarSource>(()=>({
   version:async()=>{setChecks(n=>n+1);if(!present.current)throw Object.assign(new Error('missing'),{code:'storage/object-not-found'});return String(generation.current);},
   read:async()=>{setReads(n=>n+1);if(!present.current)throw Object.assign(new Error('missing'),{code:'storage/object-not-found'});return new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="'+(generation.current===1?'#1547b4':'#06bb35')+'"/></svg>'],{type:'image/svg+xml'});}
 }),[]);
 const refresh=()=>window.dispatchEvent(new Event('focus'));
 return <AdminAvatarCacheProvider><div className="hr-page"><AdminEmployeeAvatar uid="qa-photo" enabled source={source}/>{second&&<AdminEmployeeAvatar uid="qa-photo" enabled source={source} className="qa-second-avatar"/>}<button onClick={()=>setSecond(v=>!v)}>toggle second avatar</button><output id="qa-avatar-reads">{reads}</output><output id="qa-avatar-checks">{checks}</output><button onClick={refresh}>refresh avatar</button><button onClick={()=>{generation.current++;present.current=true;refresh();}}>change avatar</button><button onClick={()=>{present.current=false;refresh();}}>delete avatar</button></div></AdminAvatarCacheProvider>;
}
const isSites=location.search.includes('sites=1');
const sites=[{id:'qa',name:'ศูนย์ทดสอบจุดตอกบัตรที่มีชื่อสถานที่ยาว',kind:'site' as const,latitude:13.7,longitude:100.5,radiusMeters:100,enabled:true}];
createRoot(document.getElementById('root')!).render(location.search.includes('avatar-sync=1')?<AvatarSyncFixture/>:location.search.includes('overnight=1')?<div className="app-shell" data-view="history" data-period="day"><div className="app-scroll"><HistoryPage sandbox initialDate="2026-12-07" records={[{id:'2026-12-07',employeeId:'preview',date:'2026-12-07',checkIn:'2026-12-07T01:00:00Z',checkOut:null}]} onBack={noop}/></div></div>:isAdminLeave?<AdminLeaveFixture/>:isSandbox?<AppScreen sandbox onExitSandbox={noop}/>:isSuccess?<div className="app-shell" data-period={successNight?'night':'day'} data-view="home"><div className="dialog-backdrop"><section className="app-dialog app-dialog--success" role="dialog" aria-labelledby="dialog-title"><PunchSuccess open={false} date="2026-12-10" time="2026-12-10T10:12:00Z" location="สถานที่ทดสอบชื่อยาวสำหรับตรวจสอบการตัดบรรทัด" onClose={noop}/></section></div></div>:isPush?<PushFixture/>:isGps?<React.StrictMode><GpsFixture/></React.StrictMode>:isSites?<dialog open className="dev-sites-sheet"><div className="dev-sites-sheet__inner"><div className="dev-sites-sheet__content"><SitesPanelView compact source={{sites,ready:true,error:''}}/></div></div></dialog>:isForm?
 <main className="live-access"><section className="live-panel live-register"><div className="live-fields">
 <label>ชื่อ<input id="qa-name" placeholder="ชื่อ"/></label>
 <label>ผิดพลาด<input id="qa-invalid" aria-invalid="true" defaultValue=""/></label>
 <label>ปิดใช้งาน<input id="qa-disabled" disabled/></label>
 <label>ประเภท<AttendanceSelect aria-label="ประเภทพื้นที่" defaultValue="site"><option value="site">ไซต์งาน</option><option value="office">สำนักงาน</option></AttendanceSelect></label>
 <label>วันที่<AttendanceDate aria-label="วันที่เริ่มงาน" defaultValue="2026-12-08"/></label>
 </div></section></main>:
<ProfileFixture/>);
function ProfileFixture(){
 const [opened,setOpened]=React.useState(false);
 return <div className="app-shell" data-view="profile" data-period="night"><div className="app-scroll"><ProfilePage account={role} authUser={user} authReady authBusy={false} authError={null} onBack={noop} onHistory={noop} onLeave={noop} onGoogleSignIn={noop} onGoogleSignOut={noop} onOpenAdmin={()=>setOpened(true)}/><output id="qa-admin-open" hidden>{String(opened)}</output></div></div>;
}

