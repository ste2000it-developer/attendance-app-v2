import React from 'react';
import {createRoot} from 'react-dom/client';
import type {User} from 'firebase/auth';
import ProfilePage from '../src/ProfilePage';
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
const noop=()=>{};
const role={role:'dev' as const,active:true,code:'QA',firstName:'ทดสอบ',lastName:'ระบบ'};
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
const isSites=location.search.includes('sites=1');
const sites=[{id:'qa',name:'ศูนย์ทดสอบจุดตอกบัตรที่มีชื่อสถานที่ยาว',kind:'site' as const,latitude:13.7,longitude:100.5,radiusMeters:100,enabled:true}];
createRoot(document.getElementById('root')!).render(isSandbox?<AppScreen sandbox onExitSandbox={noop}/>:isSuccess?<div className="app-shell" data-period={successNight?'night':'day'} data-view="home"><div className="dialog-backdrop"><section className="app-dialog app-dialog--success" role="dialog" aria-labelledby="dialog-title"><PunchSuccess open={false} date="2026-12-10" time="2026-12-10T10:12:00Z" location="สถานที่ทดสอบชื่อยาวสำหรับตรวจสอบการตัดบรรทัด" onClose={noop}/></section></div></div>:isPush?<PushFixture/>:isGps?<React.StrictMode><GpsFixture/></React.StrictMode>:isSites?<dialog open className="dev-sites-sheet"><div className="dev-sites-sheet__inner"><div className="dev-sites-sheet__content"><SitesPanelView compact source={{sites,ready:true,error:''}}/></div></div></dialog>:isForm?
 <main className="live-access"><section className="live-panel live-register"><div className="live-fields">
 <label>ชื่อ<input id="qa-name" placeholder="ชื่อ"/></label>
 <label>ผิดพลาด<input id="qa-invalid" aria-invalid="true" defaultValue=""/></label>
 <label>ปิดใช้งาน<input id="qa-disabled" disabled/></label>
 <label>ประเภท<AttendanceSelect aria-label="ประเภทพื้นที่" defaultValue="site"><option value="site">ไซต์งาน</option><option value="office">สำนักงาน</option></AttendanceSelect></label>
 <label>วันที่<AttendanceDate aria-label="วันที่เริ่มงาน" defaultValue="2026-12-08"/></label>
 </div></section></main>:
 <div className="app-shell" data-view="profile" data-period="night"><div className="app-scroll"><ProfilePage account={role} authUser={user} authReady authBusy={false} authError={null} onBack={noop} onHistory={noop} onLeave={noop} onGoogleSignIn={noop} onGoogleSignOut={noop}/></div></div>);
