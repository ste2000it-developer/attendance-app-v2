import { getFirestore } from 'firebase/firestore';
import { firebaseApp } from './firebase';

export const db = getFirestore(firebaseApp);
export type LiveAccount = {
  role: 'admin' | 'employee' | 'engineer' | 'dev';
  roles?: ('employee'|'engineer'|'admin')[];
  active: boolean;
  email?: string;
  code?: string;
  firstName?: string;
  lastName?: string;
  nickname?: string;
  department?: string;
  position?: string;
  startDate?: string;
  workPattern?: 'office' | 'field';
};
export function bangkokYear() {
  return Number(new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'Asia/Bangkok' }).format(new Date()));
}
