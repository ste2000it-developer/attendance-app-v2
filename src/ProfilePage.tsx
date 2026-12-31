import type { User } from 'firebase/auth';
import type { LiveAccount } from './liveAccount';
import {canSwitchToAdmin,effectiveRoles,ROLE_LABEL} from './domain/adminAccess';
import {
  ArrowLeft, CalendarDays, ChevronRight, ClipboardList,
  ContactRound, Info, LogIn, LogOut, ShieldCheck, UserRound, Settings, Camera,
} from 'lucide-react';
import './profile.css';
import DevSitesSheet from './DevSitesSheet';
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import {useProfilePhoto} from './profilePhoto';
import { createPortal } from 'react-dom';
import { useSheetSwipe } from './useSheetSwipe';
import { MapPin, Bell, Trash2, Wrench, Database, ShieldAlert, LoaderCircle } from 'lucide-react';
import { enableEmployeePush, disableEmployeePush, pushEnabledHere, testEmployeePush, testNewYearPush, resetDevTestData } from './employeePush';

type ProfilePageProps = {
  account?: LiveAccount;
  onBack: () => void;
  sandbox?:boolean;
  onEnterSandbox?:()=>void;
  onOpenAdmin?:()=>void;
  onGpsDiagnostics?:()=>void;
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
  onBack, onHistory, onLeave, account, sandbox=false, onEnterSandbox, onGpsDiagnostics, onOpenAdmin,
  authUser, authReady, authBusy, authError, onGoogleSignIn, onGoogleSignOut,
}: ProfilePageProps) {
  const [showSettings,setShowSettings]=useState(false);
  const [showSites,setShowSites]=useState(false);
  const pageRef=useRef<HTMLElement>(null);
  const photoInput=useRef<HTMLInputElement>(null);
  const photo=useProfilePhoto(account&&authUser&&['employee','engineer','dev'].includes(account.role)?authUser.uid:undefined,sandbox);
  const [removePhoto,setRemovePhoto]=useState(false);
  useLayoutEffect(()=>{pageRef.current?.closest('.app-scroll')?.scrollTo({top:0,behavior:'auto'});},[showSettings]);
  const changePhoto=(event:ChangeEvent<HTMLInputElement>)=>{
    const file=event.target.files?.[0];event.target.value='';
    if(file){setRemovePhoto(false);void photo.save(file);}
  };
  const [pushOn,setPushOn]=useState(()=>!!authUser&&pushEnabledHere(authUser.uid));
  const [pushBusy,setPushBusy]=useState(false);
  const [pushTesting,setPushTesting]=useState<boolean|'new-year'>(false);
  const [pushNote,setPushNote]=useState('');
  const pushLock=useRef(false);
  const resetLock=useRef(false);
  const resetDialog=useRef<HTMLDialogElement>(null);
  const [resetBusy,setResetBusy]=useState(false);
  const [resetClosing,setResetClosing]=useState(false);
  const [resetNote,setResetNote]=useState('');
  const [resetConfirmed,setResetConfirmed]=useState(false);
  const [resetScope,setResetScope]=useState<'self'|'all'>('self');
  const [resetPhrase,setResetPhrase]=useState('');
  const canReset=resetConfirmed&&(resetScope==='self'||resetPhrase==='RESET ALL');
  const openReset=(scope:'self'|'all')=>{if(resetLock.current||resetClosing)return;setResetScope(scope);setResetConfirmed(false);setResetPhrase('');setResetNote('');resetDialog.current?.showModal();resetDialog.current?.querySelector<HTMLButtonElement>('.dev-reset-sheet__actions button')?.focus({preventScroll:true});};
  const closeReset=()=>{if(!resetLock.current)setResetClosing(true);};
  const resetSwipe=useSheetSwipe(closeReset,resetBusy||resetClosing);
  useEffect(()=>{if(!resetClosing)return;const timer=window.setTimeout(()=>{resetDialog.current?.close();setResetClosing(false);setResetConfirmed(false);setResetPhrase('');},window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:280);return()=>window.clearTimeout(timer);},[resetClosing]);
  const resetData=async()=>{if(!authUser||account?.role!=='dev'||!canReset||resetLock.current)return;resetLock.current=true;setResetBusy(true);setResetNote('');try{const result=await resetDevTestData(authUser.uid,resetScope,resetPhrase);setResetNote('ล้างข้อมูลแล้ว: เวลา '+result.attendance+' รายการ · ใบลา '+result.leaves+' รายการ'+(resetScope==='all'?' · งาน '+result.assignments+' รายการ':'')+(result.attachmentErrors?' · ไฟล์แนบบางส่วนยังลบไม่ได้':''));setResetClosing(true);}catch(e){setResetNote(e instanceof Error?e.message:'ล้างข้อมูลไม่สำเร็จ');}finally{resetLock.current=false;setResetBusy(false);}};
  useEffect(()=>()=>{resetDialog.current?.close();},[]);
  const changePush=async(test:boolean|'new-year'=false)=>{
    if(test==='new-year'&&(sandbox||account?.role!=='dev'||account.active!==true||!pushOn))return;
    if(sandbox){
      if(test)setPushNote('จำลองการรับแจ้งเตือนสำเร็จ · ไม่ได้ส่ง Push จริง');
      else{setPushOn(!pushOn);setPushNote(pushOn?'ปิดแจ้งเตือนทดลองแล้ว':'เปิดแจ้งเตือนทดลองแล้ว');}
      return;
    }
    if(!authUser||pushLock.current)return;
    pushLock.current=true;setPushBusy(true);setPushTesting(test);setPushNote('');
    try{
      if(test){
        setPushNote('กำลังส่งและรอยืนยันการรับจากอุปกรณ์นี้...');
        const result=await (test==='new-year'?testNewYearPush(authUser.uid,setPushNote):testEmployeePush(setPushNote));
        setPushNote(result.sent?(
          result.received?(result.displayed?(test==='new-year'?'ได้รับข้อความสวัสดีปีใหม่และสั่งแสดงแจ้งเตือนบนเครื่องนี้แล้ว':'อุปกรณ์นี้ได้รับข้อความและสั่งแสดงแจ้งเตือนแล้ว'):'อุปกรณ์นี้ได้รับข้อความ แต่ไม่สามารถแสดงแจ้งเตือนระบบได้'):'Firebase รับคำขอส่งแล้ว แต่ยังไม่ได้รับการยืนยันจากเครื่องนี้ กรุณาตรวจสิทธิ์แจ้งเตือนและลองอีกครั้ง'
        ):result.devices===0?'เซิร์ฟเวอร์ไม่พบอุปกรณ์ที่ลงทะเบียน กรุณาปิดและเปิดการแจ้งเตือนใหม่':result.errors?.includes('messaging/registration-token-not-registered')||result.errors?.includes('messaging/installation-id-not-registered')?'ทะเบียนอุปกรณ์หมดอายุ กรุณาปิดและเปิดการแจ้งเตือนใหม่':result.errors?.length?'Firebase ส่งไม่สำเร็จ ('+result.devices+' อุปกรณ์): '+result.errors.join(', '):'ส่งไม่สำเร็จ กรุณาตรวจสอบการลงทะเบียนอุปกรณ์');
      }else if(pushOn){await disableEmployeePush(authUser.uid);setPushOn(false);setPushNote('ปิดการแจ้งเตือนอุปกรณ์นี้แล้ว');}
      else{await enableEmployeePush(authUser.uid,true,setPushNote);setPushOn(true);setPushNote('เปิดการแจ้งเตือนแล้ว');}
    }catch(e){setPushNote(e instanceof Error?e.message:'ดำเนินการไม่สำเร็จ');}
    finally{pushLock.current=false;setPushBusy(false);setPushTesting(false);}
  };
  return (
    <main ref={pageRef} className={'profile-page'+(showSettings?' profile-page--settings':'')}>
      <header className="profile-heading">
        <button className="profile-heading__back" type="button" onClick={showSettings?()=>setShowSettings(false):onBack} aria-label={showSettings?'กลับโปรไฟล์':'กลับหน้าหลัก'}>
          <ArrowLeft size={22} strokeWidth={1.9} aria-hidden="true" />
        </button>
        <span className="profile-heading__icon" aria-hidden="true">
          <UserRound size={23} strokeWidth={1.9} />
        </span>
        <div className="profile-heading__text">
          <h1>{showSettings?'ตั้งค่า':'โปรไฟล์'}</h1>
          <p>{showSettings?'จัดการบัญชีและการใช้งาน':'ข้อมูลส่วนตัวของพนักงาน'}</p>
        </div>
      </header>

      {!showSettings?<><section className="profile-hero" aria-label="บัญชีผู้ใช้งาน">
        <div className="profile-hero__top">
          <strong>S.TUNTIVIVAT ENGINEERING 2000</strong>
          <span>EMPLOYEE PROFILE</span>
        </div>
        <div className="profile-hero__body">
          <div className="profile-photo">
              <button type="button" className="profile-hero__avatar profile-photo__button" aria-label="เปลี่ยนรูปโปรไฟล์" disabled={!photo.enabled||photo.busy} onClick={()=>photoInput.current?.click()}>
                {photo.url?<img src={photo.url} alt="รูปโปรไฟล์"/>:<UserRound size={42} strokeWidth={1.6} aria-hidden="true"/>}
                {photo.enabled&&<span className="profile-photo__camera">{photo.busy?<LoaderCircle size={16} className="dev-reset-sheet__spinner"/>:<Camera size={16}/>}</span>}
              </button>
              <input ref={photoInput} type="file" accept="image/*" hidden aria-label="เลือกรูปโปรไฟล์" onChange={changePhoto}/>
            </div>
          <div className="profile-hero__identity">
            <h2>{account ? [account.firstName, account.lastName].filter(Boolean).join(' ') : authUser?.displayName || 'ข้อมูลพนักงาน'}</h2>
            <p>{account?.code ? 'รหัสพนักงาน '+account.code : 'บัญชีพนักงาน'}</p>
            <p className="profile-hero__email">{authUser?.email || 'ยังไม่ได้เข้าสู่ระบบ'}</p>
          </div>
        </div>
        {photo.enabled&&<div className="profile-photo__actions">
          {photo.url&&!removePhoto&&<button type="button" disabled={photo.busy} onClick={()=>setRemovePhoto(true)}>ลบรูปโปรไฟล์</button>}
          {removePhoto&&<div className="profile-photo__confirm"><span>ลบรูปโปรไฟล์?</span><button type="button" disabled={photo.busy} onClick={()=>setRemovePhoto(false)}>ยกเลิก</button><button type="button" disabled={photo.busy} onClick={()=>{setRemovePhoto(false);void photo.remove();}}>ลบรูป</button></div>}
          {photo.note&&<p role="status">{photo.note}</p>}
        </div>}
        <div className="profile-hero__status" role="status">
          <span className={'profile-hero__status-dot'+(account&&authUser?' is-connected':'')} aria-hidden="true"/>
          {sandbox?'บัญชีทดลอง · ไม่เชื่อมข้อมูลจริง':!authReady?'กำลังตรวจสอบบัญชี':authUser?(account?'บัญชีพร้อมใช้งาน':'ยืนยันบัญชี Google แล้ว'):'ยังไม่ได้เข้าสู่ระบบ'}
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

      <section className="profile-section profile-settings-entry" aria-label="ตั้งค่า">
        <div className="profile-shortcuts__list">
          <button type="button" className="profile-shortcut" onClick={()=>setShowSettings(true)}>
            <span className="profile-shortcut__icon"><Settings size={22} strokeWidth={1.8}/></span>
            <span className="profile-shortcut__body"><strong>ตั้งค่า</strong><small>เมนู การแจ้งเตือน และบัญชี</small></span>
            <ChevronRight size={19} aria-hidden="true"/>
          </button>
        </div>
      </section>
      </>:<>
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

        </div>
      </section>
      {account&&!sandbox&&<section className="profile-section" aria-label="สิทธิ์ของฉัน"><div className="profile-section__heading"><div className="profile-section__title"><ShieldCheck size={19}/><h2>สิทธิ์ของฉัน</h2></div></div><div className="profile-details"><div className="profile-details__row"><span>Role</span><strong>{effectiveRoles(account).map(r=>ROLE_LABEL[r]).join(' · ')}</strong></div></div></section>}
      {account?.role!=='dev'&&canSwitchToAdmin(account)&&onOpenAdmin&&!sandbox&&<section className="profile-section" aria-label="ระบบ Admin"><div className="profile-section__heading"><div className="profile-section__title"><ShieldCheck size={19}/><h2>Admin</h2></div></div><div className="profile-shortcuts__list"><button type="button" className="profile-shortcut" onClick={onOpenAdmin}><span className="profile-shortcut__icon"><ShieldCheck size={21}/></span><span className="profile-shortcut__body"><strong>เข้าหน้าแอดมิน</strong><small>จัดการพนักงาน ตรวจใบลา และรายงาน</small></span><ChevronRight size={19}/></button></div></section>}
      {(sandbox||account?.role==='dev')&&showSites&&<DevSitesSheet simulation={sandbox} onDismiss={()=>setShowSites(false)}/>}
      {(sandbox||account&&authUser)&&<section className="profile-section" aria-label="การแจ้งเตือน"><div className="profile-section__heading"><div className="profile-section__title"><Bell size={19}/><h2>การแจ้งเตือน</h2></div></div><div className="profile-details"><div className="profile-details__row"><span>Push Notification</span><strong>{pushOn?(sandbox?'เปิด (ทดลอง)':'เปิดบนอุปกรณ์นี้'):'ปิด'}</strong></div><button type="button" className="profile-google-auth__button" disabled={pushBusy} onClick={()=>void changePush()}>{pushBusy&&!pushTesting?'กำลังดำเนินการ...':pushOn?'ปิดการแจ้งเตือน':'เปิดการแจ้งเตือน'}</button>{pushOn&&<button type="button" className="profile-google-auth__button" style={{marginTop:8}} disabled={pushBusy} onClick={()=>void changePush(true)}>{pushTesting===true?<><LoaderCircle size={17} className="dev-reset-sheet__spinner"/> กำลังทดสอบ...</>:'ทดสอบการแจ้งเตือน'}</button>}
        {!sandbox&&account?.role==='dev'&&account.active===true&&authUser&&pushOn&&<button type="button" className="profile-google-auth__button" style={{marginTop:8}} disabled={pushBusy} onClick={()=>void changePush('new-year')}>{pushTesting==='new-year'?<><LoaderCircle size={17} className="dev-reset-sheet__spinner"/> กำลังทดสอบปีใหม่...</>:'🎉 ทดสอบแจ้งเตือนปีใหม่'}</button>}<p style={{fontSize:12,lineHeight:1.5}} role="status">{pushNote||(sandbox?'โหมดทดลอง · ไม่ส่ง Push จริง':'แจ้งเตือนตอกบัตรและงานที่ได้รับมอบหมาย · iPhone/iPad ให้เพิ่มแอปบนหน้าจอโฮมก่อน')}</p></div></section>}
      {sandbox&&<section className="profile-section profile-dev" aria-label="เครื่องมือทดลอง"><div className="profile-section__heading"><div className="profile-section__title"><Wrench size={19}/><h2>เครื่องมือทดลอง</h2></div></div><div className="profile-shortcuts__list"><button className="profile-shortcut" type="button" onClick={()=>setShowSites(true)}><span className="profile-shortcut__icon"><MapPin size={21}/></span><span className="profile-shortcut__body"><strong>จัดการจุดตอกบัตรทดลอง</strong><small>เพิ่ม แก้ไข เปิด–ปิด และลบข้อมูลจำลอง</small></span><ChevronRight size={19}/></button></div></section>}
      {account?.role==='dev'&&authUser&&<section className="profile-section profile-dev" aria-labelledby="profile-dev-title">
        <div className="profile-section__heading"><div className="profile-section__title"><Wrench size={19}/><h2 id="profile-dev-title">เครื่องมือ Dev</h2></div><span className="profile-dev__tag">DEV</span></div>
        <div className="profile-shortcuts__list profile-dev__list">
          {!sandbox&&account.active===true&&onOpenAdmin&&<button type="button" className="profile-shortcut" disabled={resetBusy||pushBusy||photo.busy} onClick={onOpenAdmin}>
            <span className="profile-shortcut__icon"><ShieldCheck size={21}/></span><span className="profile-shortcut__body"><strong>เข้าหน้าแอดมิน</strong><small>จัดการพนักงาน ตรวจใบลา และรายงาน</small></span><ChevronRight size={19}/>
          </button>}
          {onGpsDiagnostics&&<button type="button" className="profile-shortcut" onClick={onGpsDiagnostics}>
            <span className="profile-shortcut__icon"><MapPin size={21}/></span><span className="profile-shortcut__body"><strong>ตรวจสอบ GPS</strong><small>ดูสถานะสิทธิ์และผลตรวจอัตโนมัติ · ไม่ขอสิทธิ์เพิ่ม</small></span><ChevronRight size={19}/>
          </button>}
          {onEnterSandbox&&<button type="button" className="profile-shortcut" disabled={resetBusy||pushBusy||photo.busy} onClick={onEnterSandbox}>
            <span className="profile-shortcut__icon"><Wrench size={21}/></span><span className="profile-shortcut__body"><strong>Dev Mode · โหมดทดลอง</strong><small>จำลองการทำงานโดยไม่กระทบข้อมูลจริง</small></span><ChevronRight size={19}/>
          </button>}
          <button type="button" className="profile-shortcut" disabled={resetBusy} aria-haspopup="dialog" aria-expanded={showSites} onClick={()=>setShowSites(true)}>
            <span className="profile-shortcut__icon"><MapPin size={21}/></span><span className="profile-shortcut__body"><strong>จัดการจุดตอกบัตร</strong><small>เพิ่ม แก้ไข เปิด–ปิด หรือลบพื้นที่</small></span><ChevronRight size={19}/>
          </button>
          <button type="button" className="profile-shortcut" disabled={resetBusy||pushBusy} aria-haspopup="dialog" onClick={()=>openReset('self')}>
            <span className="profile-shortcut__icon profile-dev__danger-icon"><Trash2 size={21}/></span><span className="profile-shortcut__body"><strong>ล้างข้อมูลของฉัน</strong><small>เวลาเข้างาน–ออกงานและใบลา</small></span><ChevronRight size={19}/>
          </button>
          <button type="button" className="profile-shortcut" disabled={resetBusy||pushBusy} aria-haspopup="dialog" onClick={()=>openReset('all')}>
            <span className="profile-shortcut__icon profile-dev__danger-icon"><Database size={21}/></span><span className="profile-shortcut__body"><strong className="profile-dev__danger-text">ล้างข้อมูลทุกคน</strong><small>ข้อมูลทดสอบทั้งบริษัท</small></span><ChevronRight size={19}/>
          </button>
        </div>
        {resetNote&&<p className="profile-dev__result" role="status">{resetNote}</p>}
        {createPortal(<dialog ref={resetDialog} className={'dev-sites-sheet dev-reset-sheet'+(resetClosing?' is-closing':'')} aria-labelledby="dev-reset-title" onCancel={e=>{e.preventDefault();closeReset();}} onClick={e=>{if(e.target===e.currentTarget)closeReset();}} {...resetSwipe}>
          <div className="dev-sites-sheet__inner">
            <div className="dev-sites-sheet__grab" data-sheet-drag aria-hidden="true"><span/></div>
            <header className="dev-sites-sheet__heading" data-sheet-drag>
              <span className="dev-sites-sheet__icon profile-dev__danger-icon"><Trash2 size={23}/></span><div><h2 id="dev-reset-title">{resetScope==='all'?'ล้างข้อมูลทุกคน':'ล้างข้อมูลของฉัน'}</h2><p>ข้อมูลที่ลบแล้วไม่สามารถกู้คืนจากแอปได้</p></div>
            </header>
            <div className="dev-sites-sheet__content dev-reset-sheet__content">
              <div className="dev-reset-sheet__warning"><ShieldAlert size={20}/><div><strong>ลบข้อมูลทดสอบถาวร</strong><span>{resetScope==='all'?'กรุณาหยุดการทดสอบบนเครื่องอื่นก่อน':'เฉพาะบัญชีที่กำลังใช้งาน'}</span></div></div>
              <div className="dev-reset-sheet__scope"><h3>ข้อมูลที่จะล้าง</h3><ul><li>เวลาเข้า–ออกและสถานะค้าง</li><li>ใบลาและไฟล์แนบ</li>{resetScope==='all'&&<><li>งานที่ได้รับมอบหมาย</li><li>ประวัติทดสอบ Push</li></>}</ul><p>คงบัญชีผู้ใช้ จุดตอกบัตร วันหยุด และการตั้งค่าแจ้งเตือนไว้</p></div>
              <label className="dev-reset-sheet__check"><input type="checkbox" checked={resetConfirmed} disabled={resetBusy||resetClosing} onChange={e=>setResetConfirmed(e.target.checked)}/><span>ยืนยันว่าข้อมูลในขอบเขตนี้เป็นข้อมูลทดสอบทั้งหมด</span></label>
              {resetScope==='all'&&<label className="dev-reset-sheet__phrase"><span>พิมพ์ <strong>RESET ALL</strong> เพื่อยืนยัน</span><input value={resetPhrase} onChange={e=>setResetPhrase(e.target.value.toUpperCase())} disabled={resetBusy||resetClosing} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="RESET ALL"/></label>}
              {resetNote&&<p className="dev-reset-sheet__message" role="status">{resetNote}</p>}
            </div>
            <footer className="dev-sites-sheet__footer dev-reset-sheet__actions">
              <button type="button" disabled={resetBusy||resetClosing} onClick={closeReset}>ยกเลิก</button>
              <button type="button" className="dev-reset-sheet__confirm" disabled={resetBusy||resetClosing||!canReset} onClick={()=>void resetData()}>{resetBusy?<><LoaderCircle size={18} className="dev-reset-sheet__spinner"/> กำลังล้าง...</>:'ยืนยันล้างข้อมูล'}</button>
            </footer>
          </div>
        </dialog>,document.body)}
      </section>}
      {!sandbox&&<section className="profile-google-auth" aria-label="เชื่อมบัญชี Google">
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
      </section>}

      <div className="profile-security">
        <ShieldCheck size={19} strokeWidth={1.8} aria-hidden="true" />
        <div>
          <strong>ข้อมูลปลอดภัยและเป็นส่วนตัว</strong>
          <span>พนักงานเข้าถึงข้อมูลของบัญชีตนเองตามสิทธิ์ที่กำหนด</span>
        </div>
      </div>

      <p className="profile-footnote">
        <Info size={14} aria-hidden="true" /> {sandbox?'โหมดทดลอง · ไม่บันทึกข้อมูลจริง':account ? 'เชื่อมข้อมูลพนักงานแล้ว · ระบบตอกบัตรและการลาเชื่อมแล้ว' : 'เชื่อม Google Login แล้ว แต่ข้อมูลและสิทธิ์พนักงานยังไม่เปิดใช้งานจริง'}
      </p>
      </>}
    </main>
  );
}
