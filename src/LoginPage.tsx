import { useLayoutEffect, useRef } from 'react';
import { RotateCcw, ShieldAlert, LogOut } from 'lucide-react';
import { useGoogleAuth } from './useGoogleAuth';
import { installRotationRecovery } from './domain/employeeRotationRecovery';
import './login.css';

function GoogleMark() {
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 48 48">
    <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15z"/>
    <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.2 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44z"/>
    <path fill="#FBBC05" d="M12.6 27.5a12 12 0 0 1 0-7V15H5.8a20 20 0 0 0 0 18z"/>
    <path fill="#EA4335" d="M24 12c3 0 5.6 1 7.7 3l5.8-5.8A19.3 19.3 0 0 0 24 4 20 20 0 0 0 5.8 15l6.8 5.5C14.2 15.6 18.7 12 24 12z"/>
  </svg>;
}

export default function LoginPage() {
  const { authUser, authReady, authBusy, authError, handleGoogleSignIn, handleGoogleSignOut } = useGoogleAuth();
  const shellRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#ffffff');
    const root = document.documentElement;
    delete root.dataset.view;
    delete root.dataset.period;
    delete root.dataset.calendarOpen;
    return shellRef.current ? installRotationRecovery(shellRef.current) : undefined;
  }, []);

  return <>
    <main ref={shellRef} className="login-screen" aria-label="เข้าสู่ระบบ Attendance">
      <div className="login-inner">
        <div className="login-brand">
          <img src={import.meta.env.BASE_URL + 'brand-mark.svg'} alt="" width="150" height="113" />
          <h1>Attendance</h1>
          <p>ระบบบันทึกเวลาทำงาน</p>
        </div>
        <section className="login-actions" aria-label="บัญชี Google">
          {!authReady ? <div className="login-loading" role="status"><span className="login-spinner" aria-hidden="true"/> กำลังตรวจสอบบัญชี</div>
            : authUser ? <>
              <div className="login-access" role="status">
                <ShieldAlert size={26} aria-hidden="true"/>
                <h2>ยังไม่ได้รับสิทธิ์เข้าใช้งาน</h2>
                <p className="login-email">{authUser.email || authUser.displayName || 'บัญชี Google'}</p>
                <p>ยืนยันบัญชี Google แล้ว แต่ระบบกำหนดสิทธิ์พนักงานยังไม่เปิดใช้งาน</p>
              </div>
              <button type="button" className="login-google" disabled={authBusy} onClick={handleGoogleSignOut}>
                <LogOut size={21} aria-hidden="true"/>{authBusy ? 'กำลังดำเนินการ...' : 'ออกจากระบบ / เปลี่ยนบัญชี'}
              </button>
            </> : <button type="button" className="login-google" disabled={authBusy} onClick={handleGoogleSignIn}>
                {authBusy ? <span className="login-spinner" aria-hidden="true"/> : <GoogleMark/>}
                {authBusy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google'}
              </button>}
          {authError && <p className="login-error" role="alert">{authError}</p>}
          <footer className="login-note">
            <p>สำหรับพนักงานที่ได้รับอนุญาตเท่านั้น</p>
            <p>หากเข้าใช้งานไม่ได้ กรุณาติดต่อผู้ดูแลระบบ</p>
          </footer>
        </section>
      </div>
    </main>
      <div className="portrait-orientation-notice" role="status">
        <span className="portrait-orientation-notice__icon" aria-hidden="true">
          <RotateCcw size={36} strokeWidth={2} />
        </span>
        <strong className="portrait-orientation-notice__landscape">กรุณาหมุนโทรศัพท์เป็นแนวตั้ง</strong>
        <p className="portrait-orientation-notice__landscape">แอปตอกบัตรใช้งานได้ดีที่สุดในแนวตั้ง</p>
        <strong className="portrait-orientation-notice__recovering">กำลังจัดหน้าจอใหม่</strong>
      </div>
  </>;
}
