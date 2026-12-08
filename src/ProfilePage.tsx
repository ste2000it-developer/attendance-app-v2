import type { User } from 'firebase/auth';
import type { LiveAccount } from './liveAccount';
import {
  ArrowLeft, CalendarDays, ChevronRight, ClipboardList,
  ContactRound, Info, LogIn, LogOut, ShieldCheck, UserRound,
} from 'lucide-react';
import './profile.css';
import DevSitesSheet from './DevSitesSheet';
import { useEffect, useRef, useState } from 'react';
import { MapPin, Bell, Trash2 } from 'lucide-react';
import { enableEmployeePush, disableEmployeePush, pushEnabledHere, testEmployeePush, resetDevTestData } from './employeePush';

type ProfilePageProps = {
  account?: LiveAccount;
  onBack: () => void;
  onHistory: () => void;
  onLeave: () => void;
  authUser: User | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
};

/**
 * Employee profile design preview.
 * Identity / role values intentionally remain empty until Firebase Auth
 * and the actual employee record are connected. No invented personal data.
 */
export default function ProfilePage({
  onBack, onHistory, onLeave, account,
  authUser, authReady, authBusy, authError, onGoogleSignIn, onGoogleSignOut,
}: ProfilePageProps) {
  const [showSites,setShowSites]=useState(false);
  const [pushOn,setPushOn]=useState(()=>!!authUser&&pushEnabledHere(authUser.uid));
  const [pushBusy,setPushBusy]=useState(false);
  const [pushNote,setPushNote]=useState('');
  const pushLock=useRef(false);
  const resetLock=useRef(false);
  const resetDialog=useRef<HTMLDialogElement>(null);
  const [resetBusy,setResetBusy]=useState(false);
  const [resetNote,setResetNote]=useState('');
  const [resetConfirmed,setResetConfirmed]=useState(false);
  const [resetScope,setResetScope]=useState<'self'|'all'>('self');
  const [resetPhrase,setResetPhrase]=useState('');
  const canReset=resetConfirmed&&(resetScope==='self'||resetPhrase==='RESET ALL');
  const openReset=(scope:'self'|'all')=>{setResetScope(scope);setResetConfirmed(false);setResetPhrase('');setResetNote('');resetDialog.current?.showModal();};
  const resetData=async()=>{if(!authUser||account?.role!=='dev'||!canReset||resetLock.current)return;resetLock.current=true;setResetBusy(true);setResetNote('');try{const result=await resetDevTestData(authUser.uid,resetScope,resetPhrase);setResetNote('ล้างข้อมูลแล้ว: เวลา '+result.attendance+' รายการ · ใบลา '+result.leaves+' รายการ'+(resetScope==='all'?' · งาน '+result.assignments+' รายการ':'')+(result.attachmentErrors?' · ไฟล์แนบบางส่วนยังลบไม่ได้':''));resetDialog.current?.close();setResetConfirmed(false);}catch(e){setResetNote(e instanceof Error?e.message:'ล้างข้อมูลไม่สำเร็จ');}finally{resetLock.current=false;setResetBusy(false);}};
  useEffect(()=>()=>{resetDialog.current?.close();},[]);
  const changePush=async(test=false)=>{if(!authUser||pushLock.current)return;pushLock.current=true;setPushBusy(true);setPushNote('');try{if(test){setPushNote('กำลังส่งและรอยืนยันการรับจากอุปกรณ์นี้...');const result=await testEmployeePush();setPushNote(result.sent?(result.received?(result.displayed?'อุปกรณ์นี้ได้รับข้อความและสั่งแสดงแจ้งเตือนแล้ว':'อุปกรณ์นี้ได้รับข้อความ แต่ไม่สามารถแสดงแจ้งเตือนระบบได้'):'Firebase รับคำขอส่งแล้ว แต่ยังไม่ได้รับการยืนยันจากเครื่องนี้ กรุณาตรวจสิทธิ์แจ้งเตือนและลองอีกครั้ง'):result.devices===0?'เซิร์ฟเวอร์ไม่พบอุปกรณ์ที่ลงทะเบียน กรุณาปิดและเปิดการแจ้งเตือนใหม่':result.errors?.includes('messaging/registration-token-not-registered')||result.errors?.includes('messaging/installation-id-not-registered')?'ทะเบียนอุปกรณ์หมดอายุ กรุณาปิดและเปิดการแจ้งเตือนใหม่':result.errors?.length?'Firebase ส่งไม่สำเร็จ ('+result.devices+' อุปกรณ์): '+result.errors.join(', '):'ส่งไม่สำเร็จ กรุณาตรวจสอบการลงทะเบียนอุปกรณ์');}else if(pushOn){await disableEmployeePush(authUser.uid);setPushOn(false);setPushNote('ปิดการแจ้งเตือนอุปกรณ์นี้แล้ว');}else{await enableEmployeePush(authUser.uid,true,setPushNote);setPushOn(true);setPushNote('เปิดการแจ้งเตือนแล้ว');}}catch(e){setPushNote(e instanceof Error?e.message:'ดำเนินการไม่สำเร็จ');}finally{pushLock.current=false;setPushBusy(false);}};
  return (
    <main className="profile-page">
      <header className="profile-heading">
        <button className="profile-heading__back" type="button" onClick={onBack} aria-label="กลับหน้าหลัก">
          <ArrowLeft size={22} strokeWidth={1.9} aria-hidden="true" />
        </button>
        <span className="profile-heading__icon" aria-hidden="true">
          <UserRound size={23} strokeWidth={1.9} />
        </span>
        <div className="profile-heading__text">
          <h1>โปรไฟล์</h1>
          <p>ข้อมูลส่วนตัวและเมนูของฉัน</p>
        </div>
      </header>

      <section className="profile-hero" aria-label="บัญชีผู้ใช้งาน">
        <div className="profile-hero__top">
          <strong>S.TUNTIVIVAT ENGINEERING 2000</strong>
          <span>EMPLOYEE PROFILE</span>
        </div>
        <div className="profile-hero__body">
          <span className="profile-hero__avatar" aria-hidden="true"><UserRound size={42} strokeWidth={1.6}/></span>
          <div className="profile-hero__identity">
            <h2>{account ? [account.firstName, account.lastName].filter(Boolean).join(' ') : authUser?.displayName || 'ข้อมูลพนักงาน'}</h2>
            <p>{account?.code ? 'รหัสพนักงาน '+account.code : 'บัญชีพนักงาน'}</p>
            <p className="profile-hero__email">{authUser?.email || 'ยังไม่ได้เข้าสู่ระบบ'}</p>
          </div>
        </div>
        <div className="profile-hero__status" role="status">
          <span className={'profile-hero__status-dot'+(account&&authUser?' is-connected':'')} aria-hidden="true"/>
          {!authReady?'กำลังตรวจสอบบัญชี':authUser?(account?'บัญชีพร้อมใช้งาน':'ยืนยันบัญชี Google แล้ว'):'ยังไม่ได้เข้าสู่ระบบ'}
        </div>
      </section>

      <section className="profile-section" aria-labelledby="profile-personal-title">
        <div className="profile-section__heading">
          <div className="profile-section__title">
            <ContactRound size={19} strokeWidth={1.9} aria-hidden="true" />
            <h2 id="profile-personal-title">ข้อมูลส่วนตัว</h2>
          </div>
          <span className="profile-section__readonly">อ่านอย่างเดียว</span>
        </div>
        <div className="profile-details">
          <div className="profile-details__row">
            <span>ชื่อ-นามสกุล</span><strong>{account ? [account.firstName, account.lastName].filter(Boolean).join(' ') : '—'}</strong>
          </div>
          <div className="profile-details__row">
            <span>รหัสพนักงาน</span><strong>{account?.code || '—'}</strong>
          </div>
          <div className="profile-details__row">
            <span>แผนก</span><strong>{account?.department || '—'}</strong>
          </div>
          <div className="profile-details__row">
            <span>ตำแหน่ง</span><strong>{account?.position || '—'}</strong>
          </div>
        </div>
      </section>

      <section className="profile-section profile-shortcuts" aria-labelledby="profile-menu-title">
        <div className="profile-section__heading">
          <div className="profile-section__title">
            <ClipboardList size={19} strokeWidth={1.9} aria-hidden="true" />
            <h2 id="profile-menu-title">เมนูของฉัน</h2>
          </div>
        </div>
        <div className="profile-shortcuts__list">
          <button type="button" className="profile-shortcut" onClick={onHistory}>
            <span className="profile-shortcut__icon"><CalendarDays size={21} strokeWidth={1.8} aria-hidden="true" /></span>
            <span className="profile-shortcut__body">
              <strong>ประวัติการทำงาน</strong>
              <small>ดูเวลาเข้างานและเลิกงาน</small>
            </span>
            <ChevronRight size={19} aria-hidden="true" />
          </button>
          <button type="button" className="profile-shortcut" onClick={onLeave}>
            <span className="profile-shortcut__icon"><ClipboardList size={21} strokeWidth={1.8} aria-hidden="true" /></span>
            <span className="profile-shortcut__body">
              <strong>คำขอลาของฉัน</strong>
              <small>ดูรายการลาและสถานะคำขอ</small>
            </span>
            <ChevronRight size={19} aria-hidden="true" />
          </button>
          {account?.role==='dev'&&<button type="button" className="profile-shortcut" aria-haspopup="dialog" aria-expanded={showSites} onClick={()=>setShowSites(true)}><span className="profile-shortcut__icon"><MapPin size={21}/></span><span className="profile-shortcut__body"><strong>จัดการจุดตอกบัตร</strong><small>เพิ่มหรือลบพื้นที่ที่อนุญาต</small></span><ChevronRight size={19}/></button>}
        </div>
      </section>
      {account?.role==='dev'&&showSites&&<DevSitesSheet onDismiss={()=>setShowSites(false)}/>}
      {account&&authUser&&<section className="profile-section" aria-label="การแจ้งเตือน"><div className="profile-section__heading"><div className="profile-section__title"><Bell size={19}/><h2>การแจ้งเตือน</h2></div></div><div className="profile-details"><div className="profile-details__row"><span>Push Notification</span><strong>{pushOn?'เปิดบนอุปกรณ์นี้':'ปิด'}</strong></div><button type="button" className="profile-google-auth__button" disabled={pushBusy} onClick={()=>void changePush()}>{pushBusy?'กำลังดำเนินการ...':pushOn?'ปิดการแจ้งเตือน':'เปิดการแจ้งเตือน'}</button>{pushOn&&<button type="button" className="profile-google-auth__button" style={{marginTop:8}} disabled={pushBusy} onClick={()=>void changePush(true)}>ทดสอบการแจ้งเตือน</button>}<p style={{fontSize:12,lineHeight:1.5}} role="status">{pushNote||'แจ้งเตือนตอกบัตรและงานที่ได้รับมอบหมาย · iPhone/iPad ให้เพิ่มแอปบนหน้าจอโฮมก่อน'}</p></div></section>}
      {account?.role==='dev'&&authUser&&<section className="profile-section" aria-label="เครื่องมือ Dev">
        <div className="profile-section__heading"><div className="profile-section__title"><Trash2 size={19}/><h2>เครื่องมือ Dev</h2></div></div>
        <div className="profile-details"><button type="button" className="profile-google-auth__button" style={{color:'#b42318',borderColor:'#e9b7b2'}} disabled={resetBusy||pushBusy} onClick={()=>openReset('self')}>ล้างข้อมูลทดสอบของฉัน</button><button type="button" className="profile-google-auth__button" style={{marginTop:8,color:'#fff',background:'#b42318',borderColor:'#b42318'}} disabled={resetBusy||pushBusy} onClick={()=>openReset('all')}>ล้างข้อมูลทดสอบทุกคน</button><p role="status">{resetNote||'ล้างข้อมูลลงเวลา ใบลา และงานที่ได้รับมอบหมาย โดยไม่ลบบัญชี จุดตอกบัตร วันหยุด หรือการตั้งค่า Push'}</p></div>
        <dialog ref={resetDialog} aria-label="ยืนยันล้างข้อมูลทดสอบ" onCancel={e=>{if(resetLock.current)e.preventDefault();}} style={{width:'min(90%,420px)',border:'1px solid #dfe5ef',borderRadius:20,padding:20,background:'#fff',color:'#20242c',fontFamily:'Kanit,sans-serif'}}>
          <h2 style={{fontSize:21,margin:'0 0 12px'}}>{resetScope==='all'?'ล้างข้อมูลทดสอบทุกคน?':'ล้างข้อมูลทดสอบของฉัน?'}</h2><p>{resetScope==='all'?'เวลาเข้า–ออก สถานะค้าง ใบลา งานที่ได้รับมอบหมาย และประวัติทดสอบ Push ของพนักงานทุกคนจะถูกลบถาวร กรุณาหยุดการทดสอบบนเครื่องอื่นก่อนดำเนินการ':'เวลาเข้า–ออกทั้งหมดและใบลาของบัญชีนี้จะถูกลบถาวร รวมถึงรายการที่ค้างอยู่'}</p><p>ไม่ลบบัญชีผู้ใช้ จุดตอกบัตร วันหยุด หรือการตั้งค่าแจ้งเตือน</p>
          <label style={{display:'flex',gap:10,alignItems:'center',margin:'16px 0'}}><input type="checkbox" checked={resetConfirmed} disabled={resetBusy} onChange={e=>setResetConfirmed(e.target.checked)}/> ยืนยันว่าข้อมูลในขอบเขตที่เลือกเป็นข้อมูลทดสอบทั้งหมด</label>
          {resetScope==='all'&&<label style={{display:'grid',gap:6,marginBottom:12}}>พิมพ์ RESET ALL เพื่อยืนยัน<input value={resetPhrase} onChange={e=>setResetPhrase(e.target.value)} disabled={resetBusy} autoComplete="off" spellCheck={false} placeholder="RESET ALL" style={{padding:12,fontSize:16,border:'1px solid #dfe5ef',borderRadius:10}}/></label>}
          {resetNote&&<p role="alert">{resetNote}</p>}
          <button type="button" className="profile-google-auth__button" disabled={resetBusy||!canReset} onClick={()=>void resetData()} style={{background:'#b42318',color:'#fff',borderColor:'#b42318'}}>{resetBusy?'กำลังล้างข้อมูล...':'ยืนยันล้างข้อมูล'}</button>
          <button type="button" className="profile-google-auth__button" disabled={resetBusy} onClick={()=>resetDialog.current?.close()}>ยกเลิก</button>
        </dialog>
      </section>}
      <section className="profile-google-auth" aria-label="เชื่อมบัญชี Google">
        <button type="button" className="profile-google-auth__button"
          onClick={authUser ? onGoogleSignOut : onGoogleSignIn}
          disabled={!authReady || authBusy}>
          {authUser ? <LogOut size={19} aria-hidden="true" /> : <LogIn size={19} aria-hidden="true" />}
          {authBusy ? 'กำลังดำเนินการ...' : authUser ? 'ออกจากระบบ' : 'เข้าสู่ระบบด้วย Google'}
        </button>
        <p>{authUser
          ? (account ? 'เข้าสู่ระบบด้วยบัญชี Google' : 'เชื่อม Google สำเร็จแล้ว แต่ยังไม่เปิดสิทธิ์เข้าถึงข้อมูลพนักงานจริง')
          : 'ทดสอบ Google Login ได้ โดยยังไม่มีการตอกบัตรหรือบันทึกข้อมูลจริง'}</p>
        {authError && <p className="profile-google-auth__error" role="alert">{authError}</p>}
      </section>

      <div className="profile-security">
        <ShieldCheck size={19} strokeWidth={1.8} aria-hidden="true" />
        <div>
          <strong>ข้อมูลปลอดภัยและเป็นส่วนตัว</strong>
          <span>พนักงานเข้าถึงข้อมูลของบัญชีตนเองตามสิทธิ์ที่กำหนด</span>
        </div>
      </div>

      <p className="profile-footnote">
        <Info size={14} aria-hidden="true" /> {account ? 'เชื่อมข้อมูลพนักงานแล้ว · ระบบตอกบัตรและการลาเชื่อมแล้ว' : 'เชื่อม Google Login แล้ว แต่ข้อมูลและสิทธิ์พนักงานยังไม่เปิดใช้งานจริง'}
      </p>
    </main>
  );
}
