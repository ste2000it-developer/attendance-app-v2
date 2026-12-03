import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';

export function useGoogleAuth() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => onAuthStateChanged(auth, (user) => {
    setAuthUser(user);
    setAuthReady(true);
    setAuthError(null);
  }, () => {
    setAuthReady(true);
    setAuthError('ไม่สามารถตรวจสอบสถานะบัญชี Google ได้');
  }), []);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      // Show the Firebase error *code* so a failed login can be diagnosed
      // without displaying access tokens, credentials or sensitive details.
      const code = typeof error === 'object' && error !== null && 'code' in error
        && typeof error.code === 'string' ? error.code : 'unknown';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        // Choosing not to sign in is not an error.
      } else {
        const descriptions: Record<string, string> = {
          'auth/popup-blocked': 'เบราว์เซอร์บล็อกหน้าต่าง Google กรุณาอนุญาต Popup',
          'auth/unauthorized-domain': 'โดเมนของเว็บไซต์ยังไม่ได้รับอนุญาตใน Authentication → Settings → Authorized domains',
          'auth/app-not-authorized': 'เว็บยังไม่ได้รับอนุญาตให้ใช้ Firebase API Key นี้',
          'auth/invalid-api-key': 'ค่า Firebase API Key ไม่ถูกต้อง',
          'auth/operation-not-allowed': 'ยังไม่ได้เปิด Google ใน Authentication → Sign-in method',
          'auth/network-request-failed': 'เชื่อมต่อบริการ Google ไม่สำเร็จ กรุณาตรวจสอบเครือข่ายและส่วนขยายเบราว์เซอร์',
          'auth/internal-error': 'Firebase หรือ Google ตอบกลับข้อผิดพลาดภายใน',
          'auth/invalid-oauth-client-id': 'การตั้งค่า OAuth Client ของ Google ไม่ถูกต้อง',
          'auth/web-storage-unsupported': 'เบราว์เซอร์ปิดกั้นการจัดเก็บข้อมูลที่จำเป็นต่อการล็อกอิน',
          'auth/too-many-requests': 'มีการพยายามเข้าสู่ระบบถี่เกินไป',
        };
        setAuthError((descriptions[code] ?? 'เข้าสู่ระบบ Google ไม่สำเร็จ')
          + ' (รหัส: ' + code + ')');
        console.error('Google sign-in failed:', code);
      }
    } finally {
      setAuthBusy(false);
    }
  };
  const handleGoogleSignOut = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const uid=auth.currentUser?.uid;
      if(uid){const push=await import('./employeePush');if(push.pushEnabledHere(uid))await push.disableEmployeePush(uid);}
      await signOut(auth);
    } catch {
      setAuthError('ออกจากระบบไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setAuthBusy(false);
    }
  };
  return { authUser, authReady, authBusy, authError, handleGoogleSignIn, handleGoogleSignOut };
}
