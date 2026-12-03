import { GoogleAuthProvider, reauthenticateWithPopup, type User } from 'firebase/auth';

type CalendarEntry = { id: string; summary?: string; summaryOverride?: string };
type CalendarEvent = { status?: string; start?: { date?: string }; end?: { date?: string } };
type Page<T> = { items?: T[]; nextPageToken?: string };

async function getPages<T>(url: string, token: string): Promise<T[]> {
  const items: T[] = [];
  let next: string | undefined;
  do {
    const target = new URL(url);
    if (next) target.searchParams.set('pageToken', next);
    const response = await fetch(target, { headers: { Authorization: 'Bearer ' + token } });
    if (!response.ok) throw new Error('Google Calendar API ตอบกลับ ' + response.status + ' (ตรวจสอบการเปิด API และสิทธิ์ปฏิทิน)');
    const data = await response.json() as Page<T>;
    items.push(...(data.items ?? []));
    next = data.nextPageToken;
  } while (next);
  return items;
}

/** Administrator grants read-only Calendar access interactively. Token stays in memory. */
export async function readCompanyHolidays(user: User, year: number): Promise<string[]> {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error('ปีไม่ถูกต้อง');
  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/calendar.readonly');
  provider.setCustomParameters({ prompt: 'consent', login_hint: user.email ?? '' });
  const result = await reauthenticateWithPopup(user, provider);
  const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
  if (!token) throw new Error('ไม่ได้รับสิทธิ์อ่าน Google Calendar');
  const calendars = await getPages<CalendarEntry>('https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=250&minAccessRole=reader', token);
  const matches = calendars.filter(c => c.summary === 'ปฏิทินบริษัท' || c.summaryOverride === 'ปฏิทินบริษัท');
  if (matches.length !== 1) throw new Error(matches.length ? 'พบปฏิทินชื่อซ้ำ กรุณาใช้ชื่อปฏิทินบริษัทเพียงรายการเดียว' : 'ไม่พบปฏิทินชื่อ ปฏิทินบริษัท ในบัญชี Google นี้');
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(matches[0].id) + '/events');
  url.searchParams.set('timeMin', year + '-01-01T00:00:00+07:00');
  url.searchParams.set('timeMax', (year + 1) + '-01-01T00:00:00+07:00');
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('showDeleted', 'false');
  url.searchParams.set('maxResults', '2500');
  const events = await getPages<CalendarEvent>(url.toString(), token);
  const days = new Set<string>();
  // Only all-day events in the specifically named holiday calendar. Never publish titles or private event metadata.
  for (const event of events) {
    if (event.status === 'cancelled' || !event.start?.date || !event.end?.date) continue;
    const start = Math.max(Date.parse(event.start.date + 'T00:00:00Z'), Date.UTC(year, 0, 1));
    const end = Math.min(Date.parse(event.end.date + 'T00:00:00Z'), Date.UTC(year + 1, 0, 1));
    for (let day = start; day < end; day += 86400000) days.add(new Date(day).toISOString().slice(0,10));
  }
  return [...days].sort();
}
