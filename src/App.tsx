import {isClock24} from './domain/clock24';
import {AttendanceTime} from './AttendanceControls';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useGoogleAuth } from './useGoogleAuth';
import type { LiveAccount } from './liveAccount';
import {canSwitchToAdmin,canAccessEngineer} from './domain/adminAccess';
import { useAttendance, useSites, punch, useForegroundLocation } from './liveAttendance';
import { useAssignments } from './liveAssignments';
import TodayWorkCard,{demoTodayWork} from './TodayWorkCard';
import { listenEmployeePush } from './employeePush';
import { useAppUpdate } from './useAppUpdate';
import AppUpdateSheet from './AppUpdateSheet';
import { toThaiDate, validateCheckIn, bangkokInstant, type AttendanceRecord } from './domain/attendanceRules';
import {
  CalendarDays,
  ChevronRight,
  Clock3,
  LoaderCircle,
  MapPin,
  History,
  House,
  FilePenLine,
  FlaskConical,
  Moon,
  Palette,
  RotateCcw,
  Sun,
  Sunrise,
  Sunset,
  UserRound,
  X,
} from 'lucide-react';
import HistoryPage from './HistoryPage';
import CalendarPage from './CalendarPage';
import { useSheetSwipe } from './useSheetSwipe';
import { installEmployeeZoomGuard } from './domain/employeeZoomGuard';
import { installRotationRecovery } from './domain/employeeRotationRecovery';
import LeavePage from './LeavePage';
import ProfilePage from './ProfilePage';
import PunchSuccess from './PunchSuccess';
import {
  getBangkokPeriod,
  type AttendanceDisplayState,
  type DayPeriod,
} from './theme';

type InfoDialog = { title: string; description: string; action?:()=>void; actionLabel?:string; success?:{date:string;open:boolean;time:string|null} };
type Dialog = InfoDialog | 'preview' | null;
type ThemeSelection = DayPeriod | null;

const navigation = [
  { key: 'home', label: 'หน้าหลัก', Icon: House },
  { key: 'calendar', label: 'ปฏิทิน', Icon: CalendarDays },
  { key: 'leave', label: 'การลา', Icon: FilePenLine },
  { key: 'profile', label: 'โปรไฟล์', Icon: UserRound },
] as const;

const themeOptions = [
  { id: 'morning', label: 'เช้า', Icon: Sunrise },
  { id: 'day', label: 'เที่ยง', Icon: Sun },
  { id: 'evening', label: 'เย็น', Icon: Sunset },
  { id: 'night', label: 'กลางคืน', Icon: Moon },
] as const;

const dateFormatter = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Bangkok',day:'2-digit',month:'2-digit',year:'numeric'});

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// Match the calendar backdrop's rgba(6, 21, 32, .60) on iOS's native
// status-bar canvas, where a web overlay cannot dim the system-owned area.
function dimForCalendar(hex: string): string {
  const backdrop = [6, 21, 32];
  const channels = [1, 3, 5].map((at, index) => {
    const original = Number.parseInt(hex.slice(at, at + 2), 16);
    return Math.round(original * 0.4 + backdrop[index] * 0.6)
      .toString(16).padStart(2, '0');
  });
  return '#' + channels.join('');
}

const v1TimeFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function V1Clock({fixed}:{fixed?:Date}={}){
  const [instant,setInstant]=useState(()=>new Date());
  useEffect(()=>{const tick=()=>setInstant(new Date());const timer=window.setInterval(tick,1000);document.addEventListener('visibilitychange',tick);return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',tick);};},[]);
  return <time className="v1-clock-time" dateTime={(fixed??instant).toISOString()}>{v1TimeFormatter.format(fixed??instant)}</time>;
}
type SandboxGps='allowed'|'outside'|'unavailable'|'server-error';
export function AppScreen({account:liveAccount,sandbox=false,onEnterSandbox,onExitSandbox,onOpenAdmin}:{account?:LiveAccount;sandbox?:boolean;onEnterSandbox?:()=>void;onExitSandbox?:()=>void;onOpenAdmin?:()=>void}={}){
  const account=sandbox?undefined:liveAccount;
  const [realNow,setNow]=useState(()=>new Date());
  const [sandboxTime,setSandboxTime]=useState('');
  const [sandboxGps,setSandboxGps]=useState<SandboxGps>('allowed');
  const [sandboxRecord,setSandboxRecord]=useState<AttendanceRecord|null>(null);
  const sandboxTimeValid=!sandboxTime||isClock24(sandboxTime);
  const fixedSandboxTime=sandbox&&isClock24(sandboxTime);
  const now=fixedSandboxTime?new Date(bangkokInstant(toThaiDate(realNow),sandboxTime)):realNow;
  const [previewTheme, setPreviewTheme] = useState<ThemeSelection>(null);
  const [previewAttendance, setPreviewAttendance] = useState<AttendanceDisplayState | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (shellRef.current) return installRotationRecovery(shellRef.current);
  }, []);
  const [activeTab, setActiveTab] = useState<'home' | 'history' | 'leave' | 'profile'>('home');
  const { authUser, authReady, authBusy, authError, handleGoogleSignIn, handleGoogleSignOut } = useGoogleAuth();
  const live=useAttendance(account?authUser?.uid:undefined,toThaiDate(now),activeTab==='history');
  const sites=useSites(!!account);
  const location=useForegroundLocation(!!account&&!!authUser);
  const updateAvailable=useAppUpdate(!!account);
  const [dismissedVersion,setDismissedVersion]=useState<string|null>(null);
  useEffect(()=>{if(!account)return;let disposed=false;let stop=()=>{};void listenEmployeePush((title,description)=>{if(!disposed)setDialog({title,description});}).then(unsub=>{if(disposed)unsub();else stop=unsub;}).catch(()=>{});return()=>{disposed=true;stop();};},[!!account]);
  const [punchBusy,setPunchBusy]=useState(false);
  const [punchStage,setPunchStage]=useState('');
  const punchLock=useRef(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarClosing, setCalendarClosing] = useState(false);
  const calendarDialogRef = useRef<HTMLElement>(null);
  const closeCalendar = () => {
    if (calendarOpen && !calendarClosing) setCalendarClosing(true);
  };
  const calendarSwipe = useSheetSwipe(closeCalendar, calendarClosing);
  // React 18 does not reliably forward a boolean inert attribute.
  // Apply it to the actual DOM nodes, leaving the dialogs interactive.
  useLayoutEffect(()=>{
    const nodes=[scrollRef.current,shellRef.current?.querySelector('.bottom-nav')];
    for(const node of nodes)node?.toggleAttribute('inert',dialog!==null||calendarOpen);
    return()=>{for(const node of nodes)node?.removeAttribute('inert');};
  },[dialog,calendarOpen]);


  useEffect(() => {
    if (!calendarClosing) return;
    const timeout = window.setTimeout(() => {
      setCalendarOpen(false);
      setCalendarClosing(false);
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 360);
    return () => window.clearTimeout(timeout);
  }, [calendarClosing]);

  const period = previewTheme ?? getBangkokPeriod(now);
  const today=toThaiDate(now);
  const assignments=useAssignments(!!account&&!!authUser?.uid,authUser?.uid);
  const workPreview=!account&&!sandbox&&new URLSearchParams(window.location.search).get('work-preview')==='1';
  const workDemo=workPreview?demoTodayWork(today):undefined;
  const todaysWork=workDemo?.rows??assignments.rows.filter(r=>r.date===today&&r.status==='assigned');
  const detailedWork=(!!account||workPreview)&&todaysWork.length>0;
  const openWorkCalendar=()=>{setCalendarClosing(false);setCalendarOpen(true);};
  const previousOpenDate=account&&live.state?.open&&live.state.date<today?live.state.date:undefined;
  const previousOpenLabel=previousOpenDate?.split('-').reverse().join('/');
  const shownRecord=sandbox?sandboxRecord:live.records.find(r=>r.date===(live.state?.open?live.state.date:today));
  const state: AttendanceDisplayState = sandbox?(sandboxRecord?.checkOut?'finished':sandboxRecord?.checkIn?'working':'before'):account ? (live.state?.open?'working':(live.state?.date===today&&live.state.open===false&&!!shownRecord?.checkIn)||shownRecord?.checkOut?'finished':'before') : previewAttendance??'before';
  const isPreviewingAttendance = !account && previewAttendance !== null;
  const isDemo = !account && (previewTheme !== null || isPreviewingAttendance);
  const active = state === 'working';
  const finished = state === 'finished';
  const checkIn=(account||sandbox)?(shownRecord?.checkIn?timeFormatter.format(new Date(shownRecord.checkIn)):'--:--'):state==='before'?'--:--':'08:32';
  const checkOut=(account||sandbox)?(shownRecord?.checkOut?timeFormatter.format(new Date(shownRecord.checkOut)):'--:--'):finished?'17:45':'--:--';
  const elapsed=shownRecord?.checkIn&&shownRecord.checkOut?Math.max(0,Math.floor((Date.parse(shownRecord.checkOut)-Date.parse(shownRecord.checkIn))/60000)):null;
  const workHours=(account||sandbox)?(elapsed===null?'--':Math.floor(elapsed/60)+' ชม. '+elapsed%60+' นาที'):finished?'9 ชม. 13 นาที':active?'ตัวอย่าง':'--';
  const localMinute=new Date(now.getTime()+7*3600000).getUTCHours()*60+new Date(now.getTime()+7*3600000).getUTCMinutes();
  const checkoutLocked=(!!account||sandbox)&&active&&!previousOpenDate&&localMinute>=361&&localMinute<720;
  const noonRemaining=Math.max(0,Math.ceil((Date.parse(today+'T12:00:00+07:00')-now.getTime())/1000));
  const checkoutCountdown=[Math.floor(noonRemaining/3600),Math.floor(noonRemaining%3600/60),noonRemaining%60].map(n=>String(n).padStart(2,'0')).join(':');
  const loadingPunch=!!account&&!finished&&(!live.ready||(!active&&!sites.ready))&&!live.error&&(active||!sites.error);
  const cardTitle=punchBusy?(punchStage||'กำลังบันทึกเวลา'):loadingPunch?'กำลังโหลดข้อมูล':checkoutLocked?checkoutCountdown:finished?'เลิกงานแล้ว':previousOpenDate?'เลิกงาน (ข้ามวัน)':active?'เลิกงาน':'เข้างาน';
  const statusLabel=sandbox?(finished?'สิ้นสุดการทำงานวันนี้ (ทดลอง)':checkoutLocked?'เข้างานแล้ว · เลิกงานได้ตั้งแต่ 12:00 (ทดลอง)':active?'กำลังทำงาน (ทดลอง)':'ยังไม่ได้เข้างาน (ทดลอง)'):account?(live.error||(!active&&sites.error)||(finished?'สิ้นสุดการทำงานวันนี้':!live.ready||(!active&&!sites.ready)?'กำลังโหลดข้อมูล':previousOpenDate?'ค้างจาก '+previousOpenLabel+' · แตะเพื่อแก้ไข':checkoutLocked?'เข้างานแล้ว · เลิกงานได้ตั้งแต่ 12:00':active?'กำลังทำงาน':'ยังไม่ได้เข้างาน')):finished?'สิ้นสุดการทำงานวันนี้ (สาธิต)':active?'กำลังทำงาน (สาธิต)':'ยังไม่ได้เชื่อมข้อมูลการลงเวลา';
  const eligibleSites=sites.sites.filter(s=>s.enabled);
  const locationDecision=location.reading?validateCheckIn(location.reading,eligibleSites):null;
  const siteLabel=sandbox?({allowed:'สำนักงานทดสอบ · อยู่ในพื้นที่',outside:'นอกพื้นที่ที่อนุญาต (ทดลอง)',unavailable:'ตรวจตำแหน่งไม่สำเร็จ (ทดลอง)','server-error':'สำนักงานทดสอบ · จำลองข้อผิดพลาดเซิร์ฟเวอร์'}[sandboxGps]):!account?'สถานที่ตัวอย่าง':location.checking?'กำลังตรวจตำแหน่ง...':location.error|| (sites.error?'โหลดพื้นที่ไม่สำเร็จ':!sites.ready?'กำลังโหลดพื้นที่...':!location.reading?'แตะเพื่อตรวจตำแหน่ง':locationDecision?.status==='allowed'?locationDecision.site?.name||'อยู่ในพื้นที่ที่อนุญาต':!eligibleSites.length?'ยังไม่มีพื้นที่ตอกบัตร':locationDecision?.status==='outside'?'นอกพื้นที่ที่อนุญาต':locationDecision?.note||'ตรวจตำแหน่งไม่สำเร็จ');

  useEffect(() => {
    // Apply to every employee screen and popup, not just the Home scroller.
    // The old Home touch-action:manipulation still allowed browser pinch zoom.
    return installEmployeeZoomGuard(document);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  useEffect(() => {
    // The Home screen is intentionally not scrollable. Blocking every touchmove
    // there used to cancel genuine taps when a finger moved a few pixels.
    // On the other screens, prevent iOS rubber-banding only for deliberate
    // edge swipes on plain content. Never interfere with controls or dialogs.
    const scroller = scrollRef.current;
    if (!scroller || activeTab === 'home') return;
    let startTouchY: number | null = null;
    let lastTouchY: number | null = null;

    const clearGesture = () => {
      startTouchY = null;
      lastTouchY = null;
    };
    const onTouchStart = (event: TouchEvent) => {
      clearGesture();
      if (event.touches.length !== 1 || scroller.scrollHeight <= scroller.clientHeight + 1) return;
      const target = event.target;
      if (!(target instanceof Element) || target.closest(
        'button, a, input, textarea, select, summary, [role="button"], [role="dialog"], [data-sheet-drag]',
      )) return;
      startTouchY = event.touches[0].clientY;
      lastTouchY = startTouchY;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 1 || startTouchY === null || lastTouchY === null) return;
      const touchY = event.touches[0].clientY;
      const deltaY = touchY - lastTouchY;
      lastTouchY = touchY;
      // iOS can send tiny movements for a normal tap. Preserve its click.
      if (Math.abs(touchY - startTouchY) < 10) return;
      const atTop = scroller.scrollTop <= 0;
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
      if (event.cancelable && ((deltaY > 0 && atTop) || (deltaY < 0 && atBottom))) {
        event.preventDefault();
      }
    };
    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    scroller.addEventListener('touchend', clearGesture);
    scroller.addEventListener('touchcancel', clearGesture);
    return () => {
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', clearGesture);
      scroller.removeEventListener('touchcancel', clearGesture);
    };
  }, [activeTab]);

  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, checkoutLocked?1000:15000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [checkoutLocked]);

  useLayoutEffect(() => {
    // Synchronize the browser chrome before the employee screen paints.
    // Other screens use a white system bar in light mode and the app's
    // dark background in night mode, regardless of the time-of-day sky.
    const chromeColor = period === 'night' ? '#0e233b'
      : (activeTab === 'home' || activeTab === 'profile' ? '#efefef' : '#ffffff');
    const visibleChromeColor = calendarOpen ? dimForCalendar(chromeColor) : chromeColor;
    const root=document.documentElement;
    const sync=()=>{
      delete root.dataset.bootTheme;
      root.dataset.period=period;root.dataset.view=activeTab;root.dataset.calendarOpen=calendarOpen?'true':'false';
      if(calendarOpen)root.style.setProperty('--calendar-chrome-color',visibleChromeColor);
      else root.style.removeProperty('--calendar-chrome-color');
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content',visibleChromeColor);
    };
    sync();
    // Safari may apply the initial theme after restoring the standalone window.
    const frame=requestAnimationFrame(sync);
    const retry=window.setTimeout(sync,350);
    const visible=()=>{if(document.visibilityState==='visible')sync();};
    window.addEventListener('pageshow',sync);document.addEventListener('visibilitychange',visible);
    return()=>{cancelAnimationFrame(frame);clearTimeout(retry);window.removeEventListener('pageshow',sync);document.removeEventListener('visibilitychange',visible);};
  }, [period, activeTab, calendarOpen]);

  useEffect(() => {
    if (!dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus({preventScroll:true});
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {event.preventDefault();setDialog(null);return;}
      if(event.key!=='Tab')return;
      const panel=closeRef.current?.closest('.app-dialog');
      const controls=Array.from(panel?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),[tabindex="0"]')??[]).filter(el=>el.getClientRects().length>0);
      if(!controls.length)return;
      const first=controls[0],last=controls[controls.length-1];
      if(!panel?.contains(document.activeElement)||(event.shiftKey&&document.activeElement===first)||(!event.shiftKey&&document.activeElement===last)){
        event.preventDefault();(event.shiftKey?last:first).focus({preventScroll:true});
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus({preventScroll:true});
    };
  }, [dialog]);

  useEffect(() => {
    if (!calendarOpen) return;
    const dialogElement = calendarDialogRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogElement?.querySelector<HTMLButtonElement>('.calendar-close')?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      // Day details are a second dialog above the calendar. Let that dialog
      // handle Escape/Tab first, so Esc closes only the selected day.
      if (document.querySelector('.calendar-day-overlay')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeCalendar();
      }
      if (event.key !== 'Tab' || !dialogElement) return;
      const focusable = Array.from(dialogElement.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.getClientRects().length > 0);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus();
    };
  }, [calendarOpen]);

  const openInfo = (title: string, description: string) => setDialog({ title, description });
  const setExampleState=(value:AttendanceDisplayState|null)=>{
    if(!sandbox){setPreviewAttendance(value);return;}
    if(!value||value==='before'){setSandboxRecord(null);return;}
    const at=new Date(Math.min(now.getTime(),bangkokInstant(today,'08:00'))).toISOString();
    setSandboxRecord({id:today,employeeId:'sandbox',date:today,checkIn:at,checkOut:value==='finished'?new Date(Math.max(Date.parse(at),bangkokInstant(today,'17:45'))).toISOString():null});
  };
  const openClockInfo=async(confirmedPrevious=false)=>{
    if(sandbox){
      if(punchLock.current||finished||checkoutLocked)return;
      if(active&&!confirmedPrevious){setDialog({title:'ยืนยันการเลิกงาน',description:'บันทึกเวลาเลิกงานในโหมดทดลองเท่านั้น',actionLabel:'ยืนยันเลิกงาน',action:()=>{setDialog(null);void openClockInfo(true);}});return;}
      if(sandboxGps==='unavailable'||(!active&&sandboxGps==='outside')){openInfo('ไม่สามารถบันทึกเวลาได้',siteLabel);return;}
      if(sandboxGps==='server-error'){openInfo('ไม่สามารถบันทึกเวลาได้','จำลองเซิร์ฟเวอร์ไม่ตอบกลับ · ไม่มีการบันทึกจริง');return;}
      const time=now.toISOString();
      if(active&&sandboxRecord?.checkIn&&Date.parse(time)<Date.parse(sandboxRecord.checkIn)){openInfo('เวลาไม่ถูกต้อง','เวลาทดลองต้องไม่ก่อนเวลาเข้างาน');return;}
      const record:AttendanceRecord=active&&sandboxRecord?{...sandboxRecord,checkOut:time}:{id:today,employeeId:'sandbox',date:today,checkIn:time,checkOut:null};
      setSandboxRecord(record);
      setDialog({title:active?'เลิกงานสำเร็จ':'เข้างานสำเร็จ',description:siteLabel,success:{date:record.date,open:!active,time}});
      return;
    }
    if(!account){openInfo('ระบบตอกบัตรยังไม่เปิดใช้งาน','นี่คือหน้าออกแบบสำหรับทดลองใช้งาน');return;}
    if(punchLock.current)return;
    if(live.error||!live.ready||(!active&&(sites.error||!sites.ready))||!authUser){openInfo('ยังไม่พร้อมตอกบัตร',live.error||(!active&&sites.error)||'กรุณารอโหลดข้อมูล');return;}
    if(finished){openInfo('เลิกงานแล้ว','วันนี้บันทึกเวลาเรียบร้อยแล้ว');return;}
    if(checkoutLocked){openInfo('ยังไม่ถึงเวลาเลิกงาน','สามารถกดเลิกงานได้ตั้งแต่ 12:00 น.');return;}
    if(active&&!confirmedPrevious&&!previousOpenDate){
      setDialog({title:'ยืนยันการเลิกงาน',description:'คุณต้องการบันทึกเวลาเลิกงานใช่ไหม',actionLabel:'ยืนยันเลิกงาน',action:()=>{setDialog(null);void openClockInfo(true);}});
      return;
    }
    if(previousOpenDate&&!confirmedPrevious){
      setDialog({title:'ยังมีรายการเข้างานค้าง',description:'รายการวันที่ '+previousOpenLabel+' ยังไม่มีเวลาออก หากลืมตอกออก ให้กรอกเวลาจริงในประวัติการทำงาน หากยังทำงานต่อเนื่องจริงจึงกดยืนยันเลิกงาน',actionLabel:'ยืนยันเลิกงานตอนนี้',action:()=>{setDialog(null);void openClockInfo(true);}});
      return;
    }
    punchLock.current=true;setPunchBusy(true);setPunchStage('กำลังตรวจตำแหน่ง');
    try{
      const result=await punch(authUser.uid,active,sites.ready&&!sites.error?sites.sites:[],account.workPattern==='field',setPunchStage,location.publishFix);
      setPunchStage('กำลังอัปเดตข้อมูล');
      live.confirmPunch(result);
      setNow(new Date());
      setDialog({title:result.open?'เข้างานสำเร็จ':'เลิกงานสำเร็จ',description:sites.sites.find(s=>s.id===result.siteId)?.name??(result.open?'บันทึกตำแหน่งแล้ว':'บันทึกพิกัดเลิกงานแล้ว'),success:{date:result.date,open:result.open,time:(result.open?result.record?.checkIn:result.record?.checkOut)??null}});
    }catch(e){openInfo('ไม่สามารถบันทึกเวลาได้',e instanceof Error?e.message:'กรุณาลองใหม่');}
    finally{punchLock.current=false;setPunchBusy(false);setPunchStage('');}
  };

  return (
    <>
    <div ref={shellRef} className="app-shell" data-sandbox={sandbox?'true':undefined} data-period={period} data-view={activeTab} data-work-details={detailedWork?'true':undefined} data-calendar-open={calendarOpen ? 'true' : undefined}>
      {/* Remount the fixed color source when theme OR screen changes so iOS
          resamples it without changing the hero or safe-area layout. */}
      <div key={period + '-' + activeTab + (calendarOpen ? '-dimmed' : '')} className="status-bar-tint" aria-hidden="true" />
      {sandbox&&<div className="sandbox-bar"><span><FlaskConical size={15}/> DEV · ข้อมูลทดลอง</span><button type="button" onClick={()=>setDialog('preview')}>ตัวควบคุม</button><button type="button" onClick={onExitSandbox}>ออกจากโหมด</button></div>}
      <div className="app-scroll" ref={scrollRef}>
        {activeTab === 'home' ? (
          <>
        <section className="hero v1-home-header" aria-label="เมนูหน้าหลัก">

          <header className="app-header">
            <div className="header-actions">
              {!account&&!sandbox&&<button
                className="header-icon header-icon--preview"
                type="button"
                onClick={() => setDialog('preview')}
                aria-label="ทดลองดูธีมเวลาและสถานะต่าง ๆ"
                title="ทดลองดูธีม"
              >
                <Palette size={22} strokeWidth={1.9} />
              </button>}
              <button
                className="header-icon header-icon--history"
                type="button"
                onClick={() => setActiveTab('history')}
                aria-label="เปิดประวัติการทำงาน"
                title="ประวัติการทำงาน"
              >
                <History size={22} strokeWidth={1.9} />
              </button>
              <button
                className="header-icon"
                type="button"
                onClick={() => setActiveTab('profile')}
                aria-label="โปรไฟล์"
              >
                <UserRound size={23} strokeWidth={1.9} />
              </button>
            </div>
          </header>

        </section>

        <main className="home-content v1-home-content">
          <section className="v1-home-shell" aria-label="บันทึกเวลาทำงาน">
            <div className="v1-time-card">
              <div className="v1-time-heading"><Clock3 size={27} strokeWidth={1.8}/><span>เวลาปัจจุบัน</span></div>
              <V1Clock fixed={fixedSandboxTime?now:undefined}/>
              <div className="v1-time-divider"/>
              <p className="v1-date">{dateFormatter.format(now)}</p>
              <div className="v1-work-times">
                <span>เข้างาน: <strong>{checkIn}</strong></span>
                <span>เลิกงาน: <strong>{checkOut}</strong></span>
              </div>
              {finished&&<p className="v1-work-duration">เวลาทำงาน {workHours}</p>}
            </div>
            <button type="button" className="v1-location-row" title={siteLabel} aria-label={'สถานที่: '+siteLabel} onClick={()=>{if(sandbox){setDialog('preview');}else if(account&&!locationDecision){if(!location.checking)location.request();}else openInfo('สถานที่ตอกบัตร',siteLabel);}}>
              <span className="v1-location-pin"><MapPin size={22} strokeWidth={2} aria-hidden="true"/></span>
              <span className="v1-location-text"><small>สถานที่</small><strong>{locationDecision?.status==='allowed'?siteLabel.replace(/^บริษัท\s*/,'').replace(/\s*จำกัด\s*(\(มหาชน\))?$/,''):siteLabel}</strong></span>
              <ChevronRight size={17} aria-hidden="true"/>
            </button>
            <button type="button" className={'v1-main-action v1-main-action--'+state}
              onClick={()=>void openClockInfo()} disabled={punchBusy||loadingPunch||finished||checkoutLocked||dialog!==null}
              aria-busy={punchBusy||loadingPunch} aria-label={cardTitle}>
              {cardTitle}{(punchBusy||loadingPunch)&&<LoaderCircle className="attendance-card__spinner" size={22} strokeWidth={2.5} aria-hidden="true"/>}
            </button>
          </section>

          <button
            className="status-strip"
            type="button"
            onClick={() => previousOpenDate?setActiveTab('history'):openInfo('สถานะวันนี้',statusLabel)}
          >
            <span className={'status-strip__indicator status-strip__indicator--' + state} aria-hidden="true" />
            <span>{statusLabel}</span>
            <ChevronRight size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>

          {detailedWork?<TodayWorkCard rows={todaysWork} previewJobs={workDemo?.jobs} onOpen={openWorkCalendar}/>:<section className="work-section" aria-labelledby="work-title">
            <button
              className="work-today-card"
              type="button"
              onClick={() => (account||sandbox)?(setCalendarClosing(false),setCalendarOpen(true)):openInfo('งานวันนี้','กำหนดการตัวอย่าง')}
              aria-label="งานวันนี้ ดูรายละเอียดและกำหนดการทั้งหมด"
            >
              <span className="work-today-card__icon" aria-hidden="true">
                <CalendarDays size={24} strokeWidth={1.85} />
              </span>
              <span className="work-today-card__content">
                <strong id="work-title">งานวันนี้</strong>
                <span>{sandbox?'งานทดสอบ · ตรวจสอบหน้างาน':isPreviewingAttendance
                  ? 'งานปกติ · 08:30 – 17:30 (ตัวอย่าง)'
                  : account?(assignments.error?'โหลดงานไม่สำเร็จ':!assignments.ready?'กำลังโหลดงาน...':todaysWork.length===0?'ยังไม่มีงานที่ได้รับมอบหมาย':todaysWork.length===1?todaysWork[0].title:todaysWork.length+' งาน · '+todaysWork[0].title):'ยังไม่มีข้อมูลตารางงาน'}</span>
              </span>
              <ChevronRight className="work-today-card__arrow" size={22} strokeWidth={1.9} aria-hidden="true" />
            </button>
          </section>}

          <p className="preview-notice" role="status">
            {sandbox?'โหมดทดลอง · ไม่มีการบันทึกข้อมูลจริง':account?'บันทึกเวลาเซิร์ฟเวอร์ · ตรวจตำแหน่งไซต์งาน':isDemo ? 'กำลังแสดงธีม/สถานะตัวอย่าง · ไม่มีการบันทึกข้อมูลจริง' : 'เวอร์ชันทดลองดีไซน์ · ยังไม่เชื่อมระบบบันทึกเวลา'}
          </p>
        </main>
          </>
        ) : activeTab === 'history' ? (
          <HistoryPage initialDate={previousOpenDate} onBack={() => setActiveTab('home')} account={account} uid={sandbox?undefined:authUser?.uid} records={sandbox?(sandboxRecord?[sandboxRecord]:[]):live.records} sandbox={sandbox} loading={!!account&&!live.ready} error={live.error}/>
        ) : activeTab === 'leave' ? (
          <LeavePage now={now} onBack={() => setActiveTab('home')} live={!!account} uid={sandbox?undefined:authUser?.uid}/>
        ) : (
          <ProfilePage
            onBack={() => setActiveTab('home')}
            onHistory={() => setActiveTab('history')}
            onLeave={() => setActiveTab('leave')}
            account={account}
            authUser={sandbox?null:authUser}
            authReady={sandbox?false:authReady}
            authBusy={authBusy}
            authError={sandbox?null:authError}
            sandbox={sandbox}
            onEnterSandbox={onEnterSandbox}
            onOpenAdmin={canSwitchToAdmin(account)&&!sandbox?onOpenAdmin:undefined}
            onGpsDiagnostics={account?.role==='dev'&&!sandbox?()=>openInfo('ตรวจสอบ GPS',[
              'Build: '+(import.meta.env.VITE_BUILD_ID||'local').slice(0,12),
              'Mode: '+(window.matchMedia('(display-mode: standalone)').matches?'standalone':'browser'),
              'Permission at auto-check: '+location.permissionState,
              'Auto-check: '+location.automaticState,
              'Last request: '+location.lastRequest,
              'Last result: '+location.lastResult,
              'GPS fix: '+(location.reading?'received':'none'),
              'Sites: '+(sites.ready?String(eligibleSites.length):'loading'),
              'Area: '+(locationDecision?.status??'not-checked'),
            ].join(' · ')):undefined}
            onGoogleSignIn={sandbox?()=>{}:handleGoogleSignIn}
            onGoogleSignOut={sandbox?()=>{}:handleGoogleSignOut}
          />
        )}
      </div>

      <nav className="bottom-nav" aria-label="เมนูหลัก">
        {navigation.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            className={'bottom-nav__item' + ((key === 'calendar' ? calendarOpen : key === activeTab) ? ' bottom-nav__item--active' : '')}
            aria-current={key !== 'calendar' && key === activeTab && !calendarOpen ? 'page' : undefined}
            aria-haspopup={key === 'calendar' ? 'dialog' : undefined}
            aria-expanded={key === 'calendar' ? calendarOpen : undefined}
            onClick={() => {
              if (key === 'home') setActiveTab('home');
              else if (key === 'calendar') { setCalendarClosing(false); setCalendarOpen(true); }
              else if (key === 'leave') setActiveTab('leave');
              else if (key === 'profile') setActiveTab('profile');
            }}
          >
            <Icon size={24} strokeWidth={((key === 'calendar' ? calendarOpen : key === activeTab) ? 2.3 : 1.85)} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {calendarOpen && (
        <div className={'calendar-popup-overlay' + (calendarClosing ? ' is-closing' : '')}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeCalendar();
          }}>
          <section
            className="calendar-popup"
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-popup-title"
            ref={calendarDialogRef}
            {...calendarSwipe}
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget &&
                  event.animationName === 'calendar-sheet-exit' && calendarClosing) {
                setCalendarOpen(false);
                setCalendarClosing(false);
              }
            }}
          >
            <div className="calendar-popup__handle" data-sheet-drag aria-hidden="true" />
            <CalendarPage now={now} onClose={closeCalendar} sandbox={sandbox} live={!!account} canManage={canAccessEngineer(account)} workPattern={account?.workPattern} assignments={assignments.rows} assignmentReady={assignments.ready} assignmentError={assignments.error} />
          </section>
        </div>
      )}

      {account&&updateAvailable&&updateAvailable!==dismissedVersion&&activeTab==='home'&&dialog===null&&!calendarOpen&&!punchBusy&&!loadingPunch&&<AppUpdateSheet key={updateAvailable} version={updateAvailable} onDismiss={()=>setDismissedVersion(updateAvailable)}/>}
      {dialog !== null && (
        <div className="dialog-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setDialog(null);
        }}>
          <section className={'app-dialog'+(dialog!=='preview'&&dialog.success?' app-dialog--success':dialog!=='preview'&&dialog.action?' app-dialog--confirm':'')} role="dialog" aria-modal="true" aria-labelledby="dialog-title">
            {(dialog==='preview'||(!dialog.action&&!dialog.success))&&<button className="dialog-close" ref={closeRef} onClick={() => setDialog(null)} aria-label="ปิดหน้าต่าง" type="button">
              <X size={23} />
            </button>}
            {dialog === 'preview' ? (
              <>
                <div className="dialog-icon" aria-hidden="true"><Palette size={28} /></div>
                <h2 id="dialog-title">{sandbox?'ตัวควบคุม Dev Mode':'ทดลองดูดีไซน์'}</h2>
                <p className="dialog-description">เลือกช่วงเวลาและสถานะเพื่อดูหน้าตาแอป โดยไม่แก้ข้อมูลการทำงานจริง</p>
                <h3 className="preview-heading">ธีมตามช่วงเวลา</h3>
                <div className="theme-options">
                  <button type="button" aria-pressed={previewTheme === null} className={previewTheme === null ? 'is-selected' : ''} onClick={() => setPreviewTheme(null)}>อัตโนมัติ</button>
                  {themeOptions.map(({ id, label, Icon }) => (
                    <button type="button" key={id} aria-pressed={previewTheme === id} className={previewTheme === id ? 'is-selected' : ''} onClick={() => setPreviewTheme(id)}>
                      <Icon size={18} /> {label}
                    </button>
                  ))}
                </div>
                <h3 className="preview-heading">ตัวอย่างสถานะการทำงาน</h3>
                <div className="state-options">
                  <button type="button" aria-pressed={sandbox?state==='before':previewAttendance===null} className={(sandbox?state==='before':previewAttendance===null)?'is-selected':''} onClick={() => setExampleState(null)}>ยังไม่มีข้อมูล</button>
                  <button type="button" aria-pressed={(sandbox?state:previewAttendance)==='working'} className={(sandbox?state:previewAttendance)==='working'?'is-selected':''} onClick={()=>setExampleState('working')}>เข้างานแล้ว</button>
                  <button type="button" aria-pressed={(sandbox?state:previewAttendance)==='finished'} className={(sandbox?state:previewAttendance)==='finished'?'is-selected':''} onClick={()=>setExampleState('finished')}>เลิกงานแล้ว</button>
                </div>
                {sandbox?<div className="sandbox-controls">
                  <label>เวลาจำลอง (ประเทศไทย)<AttendanceTime value={sandboxTime} onChange={e=>setSandboxTime(e.target.value)}/></label>
                  {!sandboxTimeValid&&<p className="preview-explanation" role="status">กรอกเวลาให้ครบในรูปแบบ 24 ชั่วโมง เช่น 17:30</p>}
                  <button type="button" className="sandbox-reset-time" onClick={()=>setSandboxTime('')}>ใช้เวลาปัจจุบัน</button>
                  <h3 className="preview-heading">จำลอง GPS / เซิร์ฟเวอร์</h3>
                  <div className="theme-options">{([['allowed','อยู่ในพื้นที่'],['outside','นอกพื้นที่'],['unavailable','GPS ไม่พร้อม'],['server-error','บันทึกไม่สำเร็จ']] as const).map(([value,label])=><button key={value} type="button" aria-pressed={sandboxGps===value} className={sandboxGps===value?'is-selected':''} onClick={()=>setSandboxGps(value)}>{label}</button>)}</div>
                  <button type="button" className="sandbox-reset-time" onClick={()=>openInfo('แจ้งเตือนทดลอง','เตือนตอกบัตรเข้า · อีก 5 นาทีถึงเวลาเข้างาน (จำลองบนหน้าจอเท่านั้น)')}>จำลองการแจ้งเตือน</button>
                  <p className="preview-explanation">ข้อมูลทดลองอยู่ในหน่วยความจำ ไม่เขียน Firestore ไม่ส่ง Push จริง และไม่ใช้ GPS จริง</p>
                </div>:<p className="preview-explanation">เวลาที่แสดงบนหน้าจอยังคงเป็นเวลาประเทศไทยจริง ส่วนเวลาตอกบัตรในโหมดสาธิตเป็นเพียงตัวอย่าง</p>}
                <button className="dialog-primary" type="button" disabled={sandbox&&!sandboxTimeValid} onClick={() => setDialog(null)}>ดูตัวอย่างหน้าจอ</button>
              </>
            ) : dialog.success ? (
              <PunchSuccess open={dialog.success.open} date={dialog.success.date}
                time={dialog.success.time??(dialog.success.open?live.records.find(r=>r.date===dialog.success?.date)?.checkIn:live.records.find(r=>r.date===dialog.success?.date)?.checkOut)??null}
                location={dialog.description} simulated={sandbox} buttonRef={closeRef} onClose={()=>setDialog(null)}/>
            ) : (
              <>
                <div className="dialog-icon" aria-hidden="true"><Clock3 size={28} /></div>
                <h2 id="dialog-title">{dialog.title}</h2>
                <p className="dialog-description">{dialog.description}</p>
                {dialog.action?<div className="dialog-confirm-actions">
                  <button className="dialog-secondary" ref={closeRef} type="button" onClick={()=>setDialog(null)}>ยกเลิก</button>
                  <button className="dialog-primary" type="button" onClick={dialog.action}>{dialog.actionLabel}</button>
                </div>:<button className="dialog-primary" type="button" onClick={()=>setDialog(null)}>เข้าใจแล้ว</button>}
              </>
            )}
          </section>
        </div>
      )}
    </div>
      {/* Keep the notice outside the shell during viewport recovery. */}
      <div className="portrait-orientation-notice" role="status">
        <span className="portrait-orientation-notice__icon" aria-hidden="true">
          <RotateCcw size={36} strokeWidth={2} />
        </span>
        <strong className="portrait-orientation-notice__landscape">กรุณาหมุนโทรศัพท์เป็นแนวตั้ง</strong>
        <p className="portrait-orientation-notice__landscape">แอปตอกบัตรใช้งานได้ดีที่สุดในแนวตั้ง</p>
        <strong className="portrait-orientation-notice__recovering">กำลังจัดหน้าจอใหม่</strong>
      </div>
    </>
  );
}

export default function App({account,onOpenAdmin}:{account?:LiveAccount;onOpenAdmin?:()=>void}={}){
  const [test,setTest]=useState(false);
  const allowed=account?.active===true&&account.role==='dev';
  useEffect(()=>{if(!allowed)setTest(false);},[allowed]);
  // The real account is never passed into the simulation screen. Remount on
  // entry/exit to discard simulated state and recreate live subscriptions.
  if(test&&allowed)return <AppScreen key="sandbox" sandbox onExitSandbox={()=>setTest(false)}/>;
  return <AppScreen key="real" account={account} onEnterSandbox={allowed?()=>setTest(true):undefined} onOpenAdmin={canSwitchToAdmin(account)?onOpenAdmin:undefined}/>;
}
