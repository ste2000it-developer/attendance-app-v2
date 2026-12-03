import type { User } from 'firebase/auth';
import type { LiveAccount } from './liveAccount';
import {
  ArrowLeft, CalendarDays, ChevronRight, ClipboardList,
  ContactRound, Info, LogIn, LogOut, ShieldCheck, UserRound,
} from 'lucide-react';
import './profile.css';
import DevSitesSheet from './DevSitesSheet';
import { useState } from 'react';
import { MapPin } from 'lucide-react';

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
          <span className="profile-hero__eyebrow">EMPLOYEE PROFILE</span>
          <span className="profile-hero__hint">Google Authentication</span>
        </div>
        <div className="profile-hero__body">
          <span className="profile-hero__avatar" aria-hidden="true">
            <UserRound size={39} strokeWidth={1.55} />
          </span>
          <div className="profile-hero__identity">
            <h2>{account ? [account.firstName, account.lastName].filter(Boolean).join(' ') : authUser?.displayName || 'ข้อมูลพนักงาน'}</h2>
            <p>{authUser?.email || 'เข้าสู่ระบบด้วย Google เพื่อยืนยันตัวตน'}</p>
          </div>
        </div>
        <div className="profile-hero__status">
          <span className="profile-hero__status-dot" aria-hidden="true" />
          {!authReady ? 'กำลังตรวจสอบบัญชี Google'
            : authUser ? (account ? 'บัญชีพนักงานเชื่อมแล้ว' : 'ยืนยันตัวตนแล้ว · ยังไม่ได้ผูกสิทธิ์พนักงาน')
              : 'ยังไม่ได้เข้าสู่ระบบ'}
        </div>
      </section>

      <section className="profile-google-auth" aria-label="เชื่อมบัญชี Google">
        <button type="button" className="profile-google-auth__button"
          onClick={authUser ? onGoogleSignOut : onGoogleSignIn}
          disabled={!authReady || authBusy}>
          {authUser ? <LogOut size={19} aria-hidden="true" /> : <LogIn size={19} aria-hidden="true" />}
          {authBusy ? 'กำลังดำเนินการ...' : authUser ? 'ออกจากระบบ Google' : 'เข้าสู่ระบบด้วย Google'}
        </button>
        <p>{authUser
          ? (account ? 'ข้อมูลพนักงานเชื่อมกับ Firebase แล้ว' : 'เชื่อม Google สำเร็จแล้ว แต่ยังไม่เปิดสิทธิ์เข้าถึงข้อมูลพนักงานจริง')
          : 'ทดสอบ Google Login ได้ โดยยังไม่มีการตอกบัตรหรือบันทึกข้อมูลจริง'}</p>
        {authError && <p className="profile-google-auth__error" role="alert">{authError}</p>}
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
              <small>ดูข้อมูลการเข้างานและออกงาน</small>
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
      <div className="profile-security">
        <ShieldCheck size={19} strokeWidth={1.8} aria-hidden="true" />
        <div>
          <strong>ข้อมูลปลอดภัยและเป็นส่วนตัว</strong>
          <span>พนักงานเข้าถึงข้อมูลของบัญชีตนเองตามสิทธิ์ที่กำหนด</span>
        </div>
      </div>

      <p className="profile-footnote">
        <Info size={14} aria-hidden="true" /> {account ? 'เชื่อมข้อมูลพนักงานแล้ว · ระบบตอกบัตรเชื่อมแล้ว · การลายังไม่เปิดใช้งานจริง' : 'เชื่อม Google Login แล้ว แต่ข้อมูลและสิทธิ์พนักงานยังไม่เปิดใช้งานจริง'}
      </p>
    </main>
  );
}
