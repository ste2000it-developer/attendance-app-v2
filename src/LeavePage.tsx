import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft, ArrowRight, CalendarCheck2, CalendarDays, Check,
  ChevronLeft, ChevronRight, ClipboardList, Clock3,
  HeartPulse, Info, MoreHorizontal, Paperclip,
  Palmtree, Plus, Send, X, GraduationCap, Shield, BookOpen,
  Baby, Stethoscope, Siren,
} from 'lucide-react';
import './leave.css';
import { useLiveLeaves, submitLeave, cancelLeave, attachmentType, attachmentLimitMB, downloadLeaveAttachment } from './liveLeave';
import { canCancelLeave, LEAVE_STATUS_LABELS as statusLabels, type LeaveStatus, type LeaveType as DomainLeaveType } from './domain/attendanceRules';

type LeaveType =
  | 'ลาพักร้อนประจำปี'
  | 'ลาป่วย'
  | 'ลาเพื่อฝึกอบรม/พัฒนาความรู้'
  | 'ลารับราชการทหาร'
  | 'ลาอุปสมบท'
  | 'ลาคลอด'
  | 'ลาเพื่อทำหมัน'
  | 'ลากิจโดยไม่รับค่าจ้าง'
  | 'ลาฉุกเฉิน'
  | 'อื่นๆ';
type LeaveDuration = 'full' | 'morning' | 'afternoon';
type LeaveFilter = 'all' | LeaveStatus;
type LeaveRequest = {
  id: string;
  attachmentName?:string;
  type: LeaveType;
  start: string;
  end: string;
  reason: string;
  duration?: LeaveDuration;
  status: LeaveStatus;
};
type Modal = 'form' | 'detail' | null;
type SlidingSheet = 'form' | 'calendar';
type SheetDrag = { pointerId: number; startY: number; lastY: number; startedAt: number; kind: SlidingSheet };

const demoRequests: LeaveRequest[] = [
  { id: 'demo-1', type: 'ลากิจโดยไม่รับค่าจ้าง', start: '2026-11-03', end: '2026-11-03', reason: 'ธุระส่วนตัว (ข้อมูลตัวอย่าง)', status: 'pending' },
  { id: 'demo-2', type: 'ลาป่วย', start: '2026-10-16', end: '2026-10-16', reason: 'พักรักษาตัว (ข้อมูลตัวอย่าง)', status: 'approved' },
  { id: 'demo-3', type: 'ลาพักร้อนประจำปี', start: '2026-09-22', end: '2026-09-23', reason: 'วันพักผ่อน (ข้อมูลตัวอย่าง)', status: 'rejected' },
];
// Original V1 leave categories and rules retained for the V2 design preview.
// Actual company holiday counting and real approval remain unconnected.
const leaveOptions = [
  { type: 'ลาพักร้อนประจำปี', detail: 'ยื่นล่วงหน้าอย่างน้อย 1 วัน', Icon: Palmtree, advance: true, noteRequired: false },
  { type: 'ลาป่วย', detail: 'ไม่ต้องยื่นล่วงหน้า', Icon: HeartPulse, advance: false, noteRequired: false },
  { type: 'ลาเพื่อฝึกอบรม/พัฒนาความรู้', detail: 'ยื่นล่วงหน้าอย่างน้อย 1 วัน', Icon: GraduationCap, advance: true, noteRequired: false },
  { type: 'ลารับราชการทหาร', detail: 'ยื่นล่วงหน้าอย่างน้อย 1 วัน', Icon: Shield, advance: true, noteRequired: false },
  { type: 'ลาอุปสมบท', detail: 'ยื่นล่วงหน้าอย่างน้อย 1 วัน', Icon: BookOpen, advance: true, noteRequired: false },
  { type: 'ลาคลอด', detail: 'ยื่นล่วงหน้าอย่างน้อย 1 วัน', Icon: Baby, advance: true, noteRequired: false },
  { type: 'ลาเพื่อทำหมัน', detail: 'ยื่นล่วงหน้าอย่างน้อย 1 วัน', Icon: Stethoscope, advance: true, noteRequired: false },
  { type: 'ลากิจโดยไม่รับค่าจ้าง', detail: 'ยื่นล่วงหน้าอย่างน้อย 1 วัน', Icon: ClipboardList, advance: true, noteRequired: false },
  { type: 'ลาฉุกเฉิน', detail: 'ไม่ต้องยื่นล่วงหน้า · ต้องระบุหมายเหตุ', Icon: Siren, advance: false, noteRequired: true },
  { type: 'อื่นๆ', detail: 'ไม่ต้องยื่นล่วงหน้า · ต้องระบุหมายเหตุ', Icon: MoreHorizontal, advance: false, noteRequired: true },
] as const;
const filterOptions: { id: LeaveFilter; label: string }[] = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'pending', label: 'รออนุมัติ' },
  { id: 'approved', label: 'อนุมัติแล้ว' },
  { id: 'rejected', label: 'ไม่อนุมัติ' },
  { id: 'cancelled', label: 'ยกเลิกแล้ว' },
];
const weekdays = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'] as const;
const thaiMonth = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
});
function formatDate(iso: string) {
  return iso.split('-').reverse().join('/');
}
function formatRange(start: string, end: string) {
  return start === end ? formatDate(start) : formatDate(start) + ' – ' + formatDate(end);
}
const durationLabels: Record<LeaveDuration, string> = {
  full: 'เต็มวัน', morning: 'ครึ่งวันเช้า', afternoon: 'ครึ่งวันบ่าย',
};
function leaveDurationSummary(request: Pick<LeaveRequest, 'start' | 'end' | 'duration'>) {
  const duration = request.duration ?? 'full';
  return duration === 'full'
    ? countCalendarDays(request.start, request.end) + ' วันตามปฏิทิน'
    : '0.5 วัน · ' + durationLabels[duration];
}
function countCalendarDays(start: string, end: string) {
  const first = Date.parse(start + 'T12:00:00Z');
  const last = Date.parse(end + 'T12:00:00Z');
  return Number.isFinite(first) && Number.isFinite(last) && last >= first
    ? Math.round((last - first) / 86_400_000) + 1 : 0;
}
function bangkokToday(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return [part('year'), part('month'), part('day')].join('-');
}
function isoFromUtc(year: number, month: number, day: number) {
  return [year, String(month + 1).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}
function modalFocusables(root: HTMLElement | null) {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(
    'button:not(:disabled), input:not(:disabled):not([type="hidden"]), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
  )).filter((item) => item.getClientRects().length > 0);
}

export default function LeavePage({ now, onBack, live=false, uid }: { now: Date; onBack: () => void; live?:boolean; uid?:string }) {
  const today = bangkokToday(now);
  // Preview only: no employee identity, Firebase writes or real approvals.
  const [previewRequests, setRequests] = useState<LeaveRequest[]>(demoRequests);
  const data=useLiveLeaves(live&&!!uid,uid);
  const requests:LeaveRequest[]=live?data.rows.map(r=>({id:r.id,type:r.type==='อื่น ๆ'?'อื่นๆ':r.type,start:r.startDate,end:r.endDate,reason:r.reason??'',duration:r.portion,status:r.status,attachmentName:r.attachmentName})):previewRequests;
  const [sending,setSending]=useState(false);
  const sendingRef=useRef(false);
  const [sendError,setSendError]=useState('');
  const [filter, setFilter] = useState<LeaveFilter>('all');
  const [modal, setModal] = useState<Modal>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [leaveType, setLeaveType] = useState<LeaveType | null>(null);
  const [typeOpen, setTypeOpen] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [modalExiting, setModalExiting] = useState(false);
  const [datePickerExiting, setDatePickerExiting] = useState(false);
  const [draftStart, setDraftStart] = useState<string | null>(null);
  const [draftEnd, setDraftEnd] = useState<string | null>(null);
  const [pickerMonth, setPickerMonth] = useState(() => new Date(today + 'T12:00:00Z'));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [duration, setDuration] = useState<LeaveDuration>('full');
  const [attachmentName, setAttachmentName] = useState('');
  const [attachment,setAttachment]=useState<File|null>(null);
  const [downloading,setDownloading]=useState(false);
  const [downloadError,setDownloadError]=useState('');
  const [formError, setFormError] = useState('');
  const [errorField, setErrorField] = useState<'type' | 'date' | 'reason' | 'file' | null>(null);
  const [feedback, setFeedback] = useState('');
  const previousFocus = useRef<HTMLElement | null>(null);
  const modalPanelRef = useRef<HTMLElement>(null);
  const modalCloseRef = useRef<HTMLButtonElement>(null);
  const pickerPanelRef = useRef<HTMLElement>(null);
  const pickerCloseRef = useRef<HTMLButtonElement>(null);
  const dateTriggerRef = useRef<HTMLButtonElement | null>(null);
  const typeTriggerRef = useRef<HTMLButtonElement | null>(null);
  const typePanelRef = useRef<HTMLElement>(null);
  const typeCloseRef = useRef<HTMLButtonElement>(null);
  const confirmPanelRef = useRef<HTMLElement>(null);
  const confirmCloseRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<SheetDrag | null>(null);
  const dragTargetRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const reset = () => {
      const drag = dragRef.current;
      const target = dragTargetRef.current;
      dragRef.current = null;
      dragTargetRef.current = null;
      if (drag && target?.hasPointerCapture(drag.pointerId)) target.releasePointerCapture(drag.pointerId);
      for (const panel of [modalPanelRef.current, pickerPanelRef.current]) {
        if (!panel) continue;
        panel.style.transition = '';
        panel.style.transform = '';
      }
    };
    document.addEventListener('employee-rotation-reset', reset);
    return () => document.removeEventListener('employee-rotation-reset', reset);
  }, []);

  const visibleRequests = requests.filter((request) => filter === 'all' || request.status === filter);
  const selectedRequest = requests.find((request) => request.id === selectedId);
  const countPending = requests.filter((request) => request.status === 'pending').length;
  const countApproved = requests.filter((request) => request.status === 'approved').length;
  const countRejected = requests.filter((request) => request.status === 'rejected').length;
  const selectedRule = leaveOptions.find((option) => option.type === leaveType);
  const clearError = () => { setFormError(''); setErrorField(null); };
  const validateLeaveRequest = () => {
    if (!selectedRule) {
      setFormError('กรุณาเลือกประเภทการลาก่อน');
      setErrorField('type');
      return false;
    }
    if (!start || !end || end < start) {
      setFormError('กรุณาเลือกวันที่ต้องการลา');
      setErrorField('date');
      return false;
    }
    if (selectedRule.advance && start <= today) {
      setFormError('ประเภทนี้ต้องยื่นล่วงหน้าอย่างน้อย 1 วัน กรุณาเลือกวันใหม่');
      setErrorField('date');
      return false;
    }
    if (duration !== 'full' && start !== end) {
      setFormError('การลาครึ่งวันต้องเลือกเพียง 1 วัน');
      setErrorField('date');
      return false;
    }
    if (selectedRule.noteRequired && !reason.trim()) {
      setFormError('กรุณาเขียนเหตุผลการลา');
      setErrorField('reason');
      return false;
    }
    clearError();
    return true;
  };

  const openModal = (next: Modal, selected: string | null = null) => {
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedId(selected);
    setDownloadError('');
    setModalExiting(false);
    setDatePickerExiting(false);
    setModal(next);
    if (next === 'form') {
      setLeaveType(null);
      setDuration('full');
      setStart('');
      setEnd('');
      setReason('');
      setAttachmentName('');setAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
    setTypeOpen(false);
    setDatePickerOpen(false);
    setConfirmOpen(false);
    setSendError('');
    clearError();
  };
  const closeDatePicker = () => {
    if (datePickerOpen && !datePickerExiting) setDatePickerExiting(true);
  };
  const closeModal = () => {
    if (!modal || modalExiting || sendingRef.current) return;
    setConfirmOpen(false);
    setTypeOpen(false);
    setDatePickerOpen(false);
    setDatePickerExiting(false);
    setModalExiting(true);
  };
  // Keep a closing sheet mounted until its exit transition finishes.
  useEffect(() => {
    if (!modalExiting) return;
    const ms = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 360;
    const timer = window.setTimeout(() => { setModal(null); setModalExiting(false); }, ms);
    return () => window.clearTimeout(timer);
  }, [modalExiting]);
  useEffect(() => {
    if (!datePickerExiting) return;
    const ms = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 360;
    const timer = window.setTimeout(() => { setDatePickerOpen(false); setDatePickerExiting(false); }, ms);
    return () => window.clearTimeout(timer);
  }, [datePickerExiting]);
  const openTypePicker = (trigger: HTMLButtonElement) => {
    typeTriggerRef.current = trigger;
    setTypeOpen(true);
  };
  const openRangePicker = (trigger: HTMLButtonElement) => {
    dateTriggerRef.current = trigger;
    setTypeOpen(false);
    setDraftStart(start || null);
    setDraftEnd(end || null);
    setPickerMonth(new Date((start || today) + 'T12:00:00Z'));
    setDatePickerExiting(false);
    setDatePickerOpen(true);
  };
  const selectRangeDate = (iso: string) => {
    if (!draftStart || draftEnd) {
      setDraftStart(iso);
      setDraftEnd(null);
      return;
    }
    if (iso < draftStart) {
      setDraftEnd(draftStart);
      setDraftStart(iso);
    } else {
      setDraftEnd(iso);
    }
  };
  const acceptRange = () => {
    if (!draftStart) return;
    const last = draftEnd || draftStart;
    setStart(draftStart);
    setEnd(last);
    if (last !== draftStart) setDuration('full');
    clearError();
    closeDatePicker();
  };

  // Swipe down on the grabber or heading; scrollable content stays untouched.
  const beginSheetDrag = (event: ReactPointerEvent<HTMLElement>, kind: SlidingSheet) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (modalExiting || datePickerExiting || sendingRef.current) return;
    if ((event.target as HTMLElement).closest('button, input, textarea, a, select')) return;
    const panel = kind === 'form' ? modalPanelRef.current : pickerPanelRef.current;
    if (!panel || panel.getAnimations().some((animation) => animation.playState === 'running')) return;
    panel.style.transition = 'none';
    dragRef.current = { pointerId: event.pointerId, startY: event.clientY, lastY: 0, startedAt: performance.now(), kind };
    dragTargetRef.current = event.currentTarget;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveSheetDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const panel = drag.kind === 'form' ? modalPanelRef.current : pickerPanelRef.current;
    if (!panel) return;
    drag.lastY = Math.max(0, event.clientY - drag.startY);
    panel.style.transform = 'translate3d(0,' + drag.lastY + 'px,0)';
  };
  const endSheetDrag = (event: ReactPointerEvent<HTMLElement>, cancelled = false) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const panel = drag.kind === 'form' ? modalPanelRef.current : pickerPanelRef.current;
    if (!panel) return;
    const dy = drag.lastY;
    const elapsed = Math.max(1, performance.now() - drag.startedAt);
    if (!cancelled && (dy > 100 || (dy > 48 && dy / elapsed > 0.55))) {
      panel.style.setProperty('--leave-sheet-drag-y', dy + 'px');
      panel.style.transition = '';
      panel.style.transform = '';
      if (drag.kind === 'form') closeModal();
      else closeDatePicker();
    } else {
      panel.style.transition = 'transform 210ms cubic-bezier(.2,.85,.2,1)';
      panel.style.transform = 'translate3d(0,0,0)';
      panel.addEventListener('transitionend', (transitionEvent) => {
        if (transitionEvent.target !== panel || transitionEvent.propertyName !== 'transform') return;
        panel.style.transition = '';
        panel.style.transform = '';
      }, { once: true });
    }
  };

  useEffect(() => {
    if (!modal) return;
    modalCloseRef.current?.focus();
    return () => { previousFocus.current?.focus(); };
  }, [modal]);

  useEffect(() => {
    if (!datePickerOpen) return;
    pickerCloseRef.current?.focus();
    return () => { dateTriggerRef.current?.focus(); };
  }, [datePickerOpen]);

  useEffect(() => {
    if (!typeOpen) return;
    typeCloseRef.current?.focus();
    return () => { typeTriggerRef.current?.focus(); };
  }, [typeOpen]);

  useEffect(() => {
    if (!confirmOpen) return;
    confirmCloseRef.current?.focus();
  }, [confirmOpen]);

  useEffect(() => {
    if (!modal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if(sendingRef.current)return;
        if (confirmOpen) setConfirmOpen(false);
        else if (datePickerOpen) closeDatePicker();
        else if (typeOpen) setTypeOpen(false);
        else closeModal();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusedPanel = confirmOpen
        ? confirmPanelRef.current
        : datePickerOpen
          ? pickerPanelRef.current
          : typeOpen
            ? typePanelRef.current
            : modalPanelRef.current;
      const elements = modalFocusables(focusedPanel);
      if (!elements.length) return;
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [modal, datePickerOpen, typeOpen, confirmOpen]);

  const submitPreview = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (validateLeaveRequest()){setSendError('');setConfirmOpen(true);}
  };

  const confirmPreview = async () => {
    const confirmedType = leaveType;
    if (!confirmedType || !start || !end || sendingRef.current) return;
    if(live){
      if(!uid||!data.ready||data.error){setSendError('ยังไม่พร้อมส่งคำขอ กรุณาตรวจสอบการเชื่อมต่อ');return;}
      sendingRef.current=true;setSending(true);setSendError('');
      try{await submitLeave(uid,{type:(confirmedType==='อื่นๆ'?'อื่น ๆ':confirmedType) as DomainLeaveType,startDate:start,endDate:end,portion:duration,reason:reason.trim()},attachment);}
      catch(e){setSendError(e instanceof Error?e.message:'ส่งคำขอไม่สำเร็จ');return;}
      finally{sendingRef.current=false;setSending(false);}
    }else setRequests((current) => [{
      id: 'preview-' + Date.now(), type: confirmedType,
      start, end, reason: reason.trim(), duration, status: 'pending',
    }, ...current]);
    setFilter('all');
    setFeedback(live?'ส่งคำขอลาแล้ว':'เพิ่มคำขอทดลองแล้ว (ยังไม่ได้ส่งจริง)');
    // The filled form stays visible while sliding away; the next open resets it.
    closeModal();
  };

  const confirmCancellation=async()=>{
    if(!selectedRequest||!canCancelLeave(selectedRequest.status)||sendingRef.current)return;
    if(live&&(!uid||!data.ready||data.error)){setSendError('ยังไม่พร้อมยกเลิกใบลา กรุณาตรวจสอบการเชื่อมต่อ');return;}
    sendingRef.current=true;setSending(true);setSendError('');
    try{
      if(live&&uid)await cancelLeave(selectedRequest.id,uid);
      else setRequests(current=>current.map(r=>r.id===selectedRequest.id&&canCancelLeave(r.status)?{...r,status:'cancelled'}:r));
    }catch(e){setSendError(e instanceof Error?e.message:'ยกเลิกใบลาไม่สำเร็จ');return;}
    finally{sendingRef.current=false;setSending(false);}
    setFilter('cancelled');
    setFeedback(live?'ยกเลิกใบลาเรียบร้อยแล้ว':'ยกเลิกใบลาทดลองแล้ว');
    closeModal();
  };

  const year = pickerMonth.getUTCFullYear();
  const month = pickerMonth.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const offset = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const grid: (number | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  while (grid.length % 7 !== 0) grid.push(null);

  return (
    <main className="leave-page">
      <header className="leave-heading">
        <button className="leave-heading__back" type="button" onClick={onBack} aria-label="กลับหน้าหลัก">
          <ArrowLeft size={22} strokeWidth={1.9} aria-hidden="true" />
        </button>
        <div className="leave-heading__text">
          <h1>การลา</h1>
          <p>จัดการคำขอและติดตามสถานะ</p>
        </div>
        {!live&&<span className="leave-heading__preview">ตัวอย่าง</span>}
      </header>

      <button className="leave-new-request" type="button" disabled={live&&(!data.ready||!!data.error||!uid)} onClick={() => openModal('form')}>
        <Plus size={21} strokeWidth={2.2} aria-hidden="true" /> ยื่นคำขอลาใหม่
        <ArrowRight size={19} aria-hidden="true" />
      </button>
      <section className="leave-overview" aria-label="สรุปจำนวนคำขอ ไม่ใช่ยอดวันลาคงเหลือ">
        <div className="leave-overview__item leave-overview__item--pending">
          <span className="leave-overview__mini"><Clock3 size={17} aria-hidden="true" /> รออนุมัติ</span>
          <strong>{live&&(!data.ready||data.error)?'—':countPending}<small> รายการ</small></strong>
        </div>
        <div className="leave-overview__item leave-overview__item--approved">
          <span className="leave-overview__mini"><Check size={17} aria-hidden="true" /> อนุมัติแล้ว</span>
          <strong>{live&&(!data.ready||data.error)?'—':countApproved}<small> รายการ</small></strong>
        </div>
        <div className="leave-overview__item leave-overview__item--rejected">
          <span className="leave-overview__mini"><X size={17} aria-hidden="true" /> ไม่อนุมัติ</span>
          <strong>{live&&(!data.ready||data.error)?'—':countRejected}<small> รายการ</small></strong>
        </div>
      </section>

      {feedback && (
        <div className="leave-feedback" role="status">
          <Check size={17} aria-hidden="true" />
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} aria-label="ปิดข้อความ"><X size={16} /></button>
        </div>
      )}

      <section className="leave-records" aria-labelledby="leave-records-title">
        <div className="leave-section-heading">
          <div><h2 id="leave-records-title">รายการคำขอ</h2><p>{live?'ติดตามคำขอของคุณ':'ข้อมูลจำลองสำหรับทดลองหน้าจอ'}</p></div>
          <span className="leave-count">{live&&(!data.ready||data.error)?'—':requests.length} รายการ</span>
        </div>
        <div className="leave-filters" role="group" aria-label="กรองสถานะคำขอ">
          {filterOptions.map((option) => (
            <button type="button" key={option.id}
              className={'leave-filter' + (filter === option.id ? ' leave-filter--active' : '')}
              aria-pressed={filter === option.id} onClick={() => setFilter(option.id)}>
              {option.label}
            </button>
          ))}
        </div>
        <div className="leave-list">
          {live&&data.error?<p role="alert">{data.error}</p>:live&&!data.ready?<p role="status">กำลังโหลดคำขอ...</p>:visibleRequests.length ? visibleRequests.map((request) => (
            <button className="leave-request" key={request.id} type="button"
              onClick={() => openModal('detail', request.id)}
              aria-label={request.type + ' ' + formatRange(request.start, request.end) + ' ' + statusLabels[request.status]}>
              <span className={'leave-request__icon leave-request__icon--' + request.status} aria-hidden="true">
                {(() => { const Icon = leaveOptions.find((option) => option.type === request.type)!.Icon; return <Icon size={23} strokeWidth={1.9} />; })()}
              </span>
              <span className="leave-request__main">
                <strong>{request.type}</strong>
                <small>{formatRange(request.start, request.end)} · {leaveDurationSummary(request)}</small>
              </span>
              <span className={'leave-status leave-status--' + request.status}>{statusLabels[request.status]}</span>
              <ChevronRight className="leave-request__arrow" size={17} aria-hidden="true" />
            </button>
          )) : (
            <div className="leave-empty">
              <ClipboardList size={29} strokeWidth={1.55} aria-hidden="true" />
              <strong>ยังไม่มีรายการในสถานะนี้</strong>
              <span>ลองเลือกสถานะอื่นเพื่อดูคำขอ</span>
            </div>
          )}
        </div>
      </section>
      <p className="leave-footnote"><Info size={14} aria-hidden="true" /> {live?'จำนวนวันตามปฏิทินยังไม่หักวันหยุดบริษัท':'ข้อมูลบนหน้านี้เป็นตัวอย่าง ยังไม่เชื่อมระบบจริง'}</p>

      {modal && createPortal(
        <>
          <div className={'leave-modal-overlay' + (modalExiting ? ' is-closing' : '')} onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}>
            <section ref={modalPanelRef} className={'leave-modal' + (modal === 'form' ? ' leave-modal--request' : '')}
              role="dialog" aria-modal="true" aria-labelledby="leave-modal-title"
              onAnimationEnd={(event) => {
                if (event.target === event.currentTarget && event.animationName === 'leave-sheet-out' && modalExiting) {
                  setModal(null);
                  setModalExiting(false);
                }
              }}>
              <div className="leave-modal__handle" aria-hidden="true"
                onPointerDown={(event) => beginSheetDrag(event, 'form')}
                onPointerMove={moveSheetDrag}
                onPointerUp={endSheetDrag}
                onPointerCancel={(event) => endSheetDrag(event, true)} />
              <header className="leave-modal__head"
                onPointerDown={(event) => beginSheetDrag(event, 'form')}
                onPointerMove={moveSheetDrag}
                onPointerUp={endSheetDrag}
                onPointerCancel={(event) => endSheetDrag(event, true)}>
                <div>
                  <span>แบบฟอร์มการลา{!live&&<> <i>•</i> โหมดทดลอง</>}</span>
                  <h2 id="leave-modal-title">{modal === 'form' ? 'ยื่นคำขอลา' : 'รายละเอียดคำขอ'}</h2>
                  <p>{modal === 'form' ? 'ประเภทการลา วันที่ และรายละเอียด' : 'ข้อมูลคำขอและสถานะปัจจุบัน'}</p>
                </div>
                <button ref={modalCloseRef} className="leave-modal__close" type="button" onClick={closeModal}
                  aria-label="ปิดหน้าต่าง"><X size={21} aria-hidden="true" /></button>
              </header>

              {modal === 'form' ? (
                <form className="leave-form leave-form--simple" onSubmit={submitPreview} noValidate>
                  <section id="leave-section-type" className="leave-simple-section" aria-labelledby="leave-simple-type">
                    <div className="leave-simple-label-row">
                      <h3 id="leave-simple-type">ประเภทการลา <em>*</em></h3>
                    </div>
                    <button type="button" className={'leave-simple-type-choice' + (selectedRule ? ' leave-simple-type-choice--selected' : '')}
                      aria-haspopup="dialog" aria-expanded={typeOpen}
                      aria-label={leaveType ? 'เปลี่ยนประเภทการลา ปัจจุบัน ' + leaveType : 'เลือกประเภทการลา'}
                      onClick={(event) => openTypePicker(event.currentTarget)}>
                      <span className="leave-simple-type-choice__icon">
                        {selectedRule ? <selectedRule.Icon size={24} strokeWidth={1.85} aria-hidden="true" /> : <ClipboardList size={24} strokeWidth={1.85} aria-hidden="true" />}
                      </span>
                      <span className="leave-simple-type-choice__text">
                        <strong>{leaveType || 'เลือกประเภทการลา'}</strong>
                        <small>{leaveType ? 'เปลี่ยนประเภทการลา' : 'แตะเพื่อเลือกจาก 10 ประเภท'}</small>
                      </span>
                      <ChevronRight size={21} aria-hidden="true" />
                    </button>
                    {selectedRule && (
                      <div className="leave-simple-rule">
                        <Info size={16} aria-hidden="true" />
                        <span>{selectedRule.advance ? 'ยื่นล่วงหน้าอย่างน้อย 1 วัน' : 'ไม่ต้องยื่นล่วงหน้า'}
                          {selectedRule.noteRequired ? ' · ต้องระบุเหตุผล' : ''}</span>
                      </div>
                    )}
                    {errorField === 'type' && <p className="leave-guide-error" role="alert">{formError}</p>}
                  </section>

                  <section id="leave-section-date" className="leave-simple-section" aria-labelledby="leave-simple-dates">
                    <div className="leave-simple-label-row">
                      <h3 id="leave-simple-dates">วันที่ต้องการลา <em>*</em></h3>
                    </div>
                    <div className="leave-simple-date-grid leave-simple-date-grid--single">
                      <button type="button" className="leave-simple-date leave-simple-date--range"
                        onClick={(event) => openRangePicker(event.currentTarget)}
                        aria-haspopup="dialog" aria-expanded={datePickerOpen}
                        aria-invalid={errorField === 'date' || undefined}
                        aria-label={start && end ? 'เปลี่ยนวันที่ลา ' + formatRange(start, end) : 'เลือกวันที่ลา'}>
                        <strong>{start && end ? formatRange(start, end) : 'เลือกวันที่ลา'}</strong>
                        <CalendarDays size={20} aria-hidden="true" />
                      </button>
                    </div>
                    <div className="leave-simple-partday" role="group" aria-label="เลือกลาเต็มวันหรือครึ่งวัน">
                      {(['full', 'morning', 'afternoon'] as const).map((option) => (
                        <button key={option} type="button" aria-pressed={duration === option}
                          disabled={option !== 'full' && Boolean(start && end && start !== end)}
                          className={'leave-simple-partday__button' + (duration === option ? ' is-active' : '')}
                          onClick={() => { setDuration(option); clearError(); }}>
                          {durationLabels[option]}
                        </button>
                      ))}
                    </div>
                    {start && end && (
                      <div className="leave-simple-duration">
                        <CalendarCheck2 size={17} aria-hidden="true" />
                        <span>{leaveDurationSummary({ start, end, duration })}</span>
                        <small>ยังไม่ตรวจวันหยุด</small>
                      </div>
                    )}
                    {errorField === 'date' && <p className="leave-guide-error" role="alert">{formError}</p>}
                  </section>

                  <section id="leave-section-reason" className="leave-simple-section" aria-labelledby="leave-simple-reason">
                    <div className="leave-simple-label-row">
                      <h3 id="leave-simple-reason">{leaveType === 'ลาป่วย' ? 'อาการ / เหตุผลการลา' : 'เหตุผลการลา'}</h3>
                      <span className="leave-simple-optional">{selectedRule?.noteRequired ? 'จำเป็น' : 'ไม่บังคับ'}</span>
                    </div>
                    <textarea className="leave-reason leave-simple-reason" rows={3} maxLength={500}
                      value={reason} aria-required={Boolean(selectedRule?.noteRequired)}
                      placeholder={leaveType === 'ลาป่วย'
                        ? 'เช่น มีไข้และต้องการพักรักษาตัว'
                        : selectedRule?.noteRequired ? 'กรุณาระบุเหตุผลการลา' : 'ระบุเหตุผล (ถ้ามี)'}
                      onChange={(event) => { setReason(event.target.value); clearError(); }} />
                    {errorField === 'reason' && <p className="leave-guide-error" role="alert">{formError}</p>}
                  </section>

                  <section id="leave-section-file" className="leave-simple-section" aria-labelledby="leave-simple-file">
                    <div className="leave-simple-label-row">
                      <h3 id="leave-simple-file">เอกสารประกอบ</h3>
                      <span className="leave-simple-optional">ไม่บังคับ</span>
                    </div>
                    <input className="leave-file-input" ref={fileInputRef} type="file"
                      accept=".jpg,.jpeg,.png,.pdf" tabIndex={-1} aria-label="เลือกเอกสารประกอบ"
                      onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        try{if(file)attachmentType(file);}
                        catch(e){setFormError(e instanceof Error?e.message:'ไฟล์ไม่ถูกต้อง');setErrorField('file');setAttachmentName('');setAttachment(null);event.currentTarget.value='';return;}
                        setAttachment(file??null);setAttachmentName(file?.name??'');clearError();
                      }} />
                    <div className="leave-attachment-row">
                      <button type="button" className="leave-simple-file" onClick={() => fileInputRef.current?.click()}>
                        <Paperclip size={20} aria-hidden="true" />
                        <span>{attachmentName || 'แนบรูปภาพหรือ PDF'}</span>
                        <Plus size={18} aria-hidden="true" />
                      </button>
                      {attachmentName && (
                        <button type="button" className="leave-attachment__remove"
                          aria-label="ลบไฟล์ที่เลือก" onClick={() => {
                            setAttachmentName('');setAttachment(null);
                            if (fileInputRef.current) fileInputRef.current.value = '';
                            clearError();
                          }}><X size={18} aria-hidden="true" /></button>
                      )}
                    </div>
                    <small className="leave-simple-file-hint">รองรับ JPG, PNG, PDF ขนาดไม่เกิน {attachmentLimitMB} MB</small>
                    {errorField === 'file' && <p className="leave-guide-error" role="alert">{formError}</p>}
                  </section>

                  <footer className="leave-simple-footer">
                    {formError && <p className="leave-guide-bottom-error" role="alert">
                      {formError}
                      <button type="button" onClick={() =>
                        document.getElementById('leave-section-' + (errorField || 'type'))
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>แก้ไขข้อมูล <ArrowRight size={16} aria-hidden="true" /></button>
                    </p>}
                    <button type="submit" className="leave-modal__primary leave-simple-submit">
                      ตรวจสอบใบลา <ArrowRight size={19} aria-hidden="true" />
                    </button>
                    <small>{live?'ตรวจสอบข้อมูลก่อนส่งให้ Admin':'โหมดทดลอง ยังไม่ส่งคำขอจริง'}</small>
                  </footer>
                </form>
              ) : selectedRequest ? (
                <div className="leave-detail">
                  <div className="leave-detail__banner">
                    <span className="leave-detail__banner-icon"><CalendarCheck2 size={24} aria-hidden="true" /></span>
                    <div><span>ประเภทการลา</span><strong>{selectedRequest.type}</strong></div>
                    <span className={'leave-status leave-status--' + selectedRequest.status}>{statusLabels[selectedRequest.status]}</span>
                  </div>
                  <div className="leave-detail__row">
                    <CalendarDays size={19} aria-hidden="true" />
                    <div><small>ช่วงวันที่ลา</small><strong>{formatRange(selectedRequest.start, selectedRequest.end)} · {leaveDurationSummary(selectedRequest)}</strong></div>
                  </div>
                  <div className="leave-detail__row">
                    <Clock3 size={19} aria-hidden="true" />
                    <div><small>สถานะคำขอ</small><strong>{statusLabels[selectedRequest.status]}{!live?' (ข้อมูลตัวอย่าง)':''}</strong></div>
                  </div>
                  <div className="leave-detail__note">
                    <span>หมายเหตุ / เหตุผลการลา</span><p>{selectedRequest.reason || 'ไม่ได้ระบุหมายเหตุ'}</p>
                  </div>
                  {live&&selectedRequest.attachmentName&&<div className="leave-detail__row"><Paperclip size={19}/><div><small>เอกสารประกอบ</small><button type="button" className="leave-simple-file" disabled={downloading} onClick={async()=>{if(!uid||!selectedRequest.attachmentName||downloading)return;setDownloading(true);setDownloadError('');try{await downloadLeaveAttachment(uid,selectedRequest.id,selectedRequest.attachmentName);}catch(e){setDownloadError(e instanceof Error?e.message:'ดาวน์โหลดไม่สำเร็จ');}finally{setDownloading(false);}}}>{downloading?'กำลังดาวน์โหลด...':selectedRequest.attachmentName}</button>{downloadError&&<p role="alert">{downloadError}</p>}</div></div>}
                  <p className="leave-form__hint"><Info size={14} aria-hidden="true" /> {live?'สถานะอัปเดตตามการพิจารณาของ Admin':'ยังไม่ใช่ข้อมูลการอนุมัติจริงจากบริษัท'}</p>
                  {canCancelLeave(selectedRequest.status)&&<button className="leave-confirm__edit leave-cancel-request" type="button" disabled={sending||live&&(!data.ready||!!data.error||!uid)} onClick={()=>{setSendError('');setConfirmOpen(true);}}>ยกเลิกใบลา</button>}
                  <button className="leave-modal__primary" type="button" onClick={closeModal}>ปิดรายละเอียด</button>
                </div>
              ) : null}
            </section>
          </div>

          {typeOpen && (
            <div className="leave-type-overlay leave-type-overlay--popup" onMouseDown={(event) => {
              if (event.target === event.currentTarget) setTypeOpen(false);
            }}>
              <section className="leave-type-sheet leave-type-sheet--popup" ref={typePanelRef}
                role="dialog" aria-modal="true" aria-labelledby="leave-type-title">
                <div className="leave-picker__handle" aria-hidden="true" />
                <div className="leave-type-sheet__content">
                  <header className="leave-type-sheet__header">
                    <div>
                      <h3 id="leave-type-title">เลือกประเภทการลา</h3>
                      <p>เลือก 1 ประเภท จากทั้งหมด 10 ประเภท</p>
                    </div>
                    <button type="button" ref={typeCloseRef} className="leave-type-sheet__back"
                      onClick={() => setTypeOpen(false)} aria-label="ปิดหน้าต่างเลือกประเภทการลา">
                      <X size={21} strokeWidth={1.9} aria-hidden="true" />
                    </button>
                  </header>
                  <div className="leave-type-options leave-type-options--grid" role="group" aria-label="ประเภทการลาทั้ง 10 ประเภท">
                    {leaveOptions.map(({ type, Icon }) => (
                      <button type="button" key={type} aria-pressed={leaveType === type}
                        className={'leave-type-option leave-type-option--tile' + (leaveType === type ? ' leave-type-option--selected' : '')}
                        onClick={() => { setLeaveType(type); setTypeOpen(false); clearError(); }}>
                        <span className="leave-type-option__icon leave-type-option__icon--tile">
                          <Icon size={26} strokeWidth={1.85} aria-hidden="true" />
                        </span>
                        <span className="leave-type-option__name">{type}</span>
                        {leaveType === type && <Check className="leave-type-option__check" size={16} aria-hidden="true" />}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          )}

          {datePickerOpen && (
            <div className={'leave-picker-overlay' + (datePickerExiting ? ' is-closing' : '')} onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeDatePicker();
            }}>
              <section className="leave-picker" ref={pickerPanelRef} role="dialog" aria-modal="true"
                aria-labelledby="leave-picker-title"
                onAnimationEnd={(event) => {
                  if (event.target === event.currentTarget && event.animationName === 'leave-sheet-out' && datePickerExiting) {
                    setDatePickerOpen(false);
                    setDatePickerExiting(false);
                  }
                }}>
                <div className="leave-picker__handle" aria-hidden="true"
                  onPointerDown={(event) => beginSheetDrag(event, 'calendar')}
                  onPointerMove={moveSheetDrag}
                  onPointerUp={endSheetDrag}
                  onPointerCancel={(event) => endSheetDrag(event, true)} />
                <header className="leave-picker__head"
                  onPointerDown={(event) => beginSheetDrag(event, 'calendar')}
                  onPointerMove={moveSheetDrag}
                  onPointerUp={endSheetDrag}
                  onPointerCancel={(event) => endSheetDrag(event, true)}>
                  <div><span>เลือกวันเดียวหรือเลือกช่วงวันที่ลา</span>
                    <h3 id="leave-picker-title">เลือกวันที่ลา</h3>
                  </div>
                  <button ref={pickerCloseRef} type="button" className="leave-picker__close"
                    onClick={closeDatePicker} aria-label="ปิดปฏิทินเลือกวัน"><X size={21} aria-hidden="true" /></button>
                </header>
                <div className="leave-picker__month">
                  <button type="button" onClick={() => setPickerMonth(new Date(Date.UTC(year, month - 1, 1)))}
                    aria-label="เดือนก่อนหน้า"><ChevronLeft size={21} aria-hidden="true" /></button>
                  <strong>{thaiMonth.format(pickerMonth)}</strong>
                  <button type="button" onClick={() => setPickerMonth(new Date(Date.UTC(year, month + 1, 1)))}
                    aria-label="เดือนถัดไป"><ChevronRight size={21} aria-hidden="true" /></button>
                </div>
                <div className="leave-picker__weekdays" aria-hidden="true">
                  {weekdays.map((name) => <span key={name}>{name}</span>)}
                </div>
                <div className="leave-picker__grid" role="group" aria-label="เลือกวันลา หรือเลือกวันเริ่มและวันสิ้นสุด">
                  {grid.map((day, index) => {
                    if (day === null) return <span key={'empty-' + index} aria-hidden="true" />;
                    const iso = isoFromUtc(year, month, day);
                    const inRange = draftStart && draftEnd && iso > draftStart && iso < draftEnd;
                    const boundary = iso === draftStart || iso === draftEnd;
                    const isToday = iso === today;
                    return (
                      <button type="button" key={iso}
                        className={'leave-picker__day'
                          + (boundary ? ' leave-picker__day--selected' : '')
                          + (inRange ? ' leave-picker__day--range' : '')
                          + (isToday ? ' leave-picker__day--today' : '')}
                        aria-pressed={Boolean(boundary || inRange)}
                        aria-label={formatDate(iso) + (boundary ? ' วันที่เลือก' : '')}
                        onClick={() => selectRangeDate(iso)}>{day}</button>
                    );
                  })}
                </div>
                 <div className="leave-picker__selection" role="status" aria-live="polite">
                   <CalendarCheck2 size={19} aria-hidden="true" />
                   <span>
                     {!draftStart
                       ? 'ยังไม่ได้เลือกวันที่ลา'
                       : formatRange(draftStart, draftEnd || draftStart) + ' · ' + countCalendarDays(draftStart, draftEnd || draftStart) + ' วัน'}
                     {draftStart && !draftEnd && <small>เลือกอีกวันหากลาหลายวัน หรือกดยืนยัน</small>}
                     <small>นับตามปฏิทิน · ยังไม่ตรวจวันหยุด</small>
                   </span>
                 </div>
                 <button className="leave-modal__primary leave-picker__apply" type="button"
                   disabled={!draftStart} onClick={acceptRange}>
                   <Check size={18} aria-hidden="true" /> ยืนยันวันที่เลือก
                 </button>
              </section>
            </div>
          )}

          {confirmOpen && (
            <div className="leave-confirm-overlay" onMouseDown={(event) => {
              if (!sendingRef.current&&event.target === event.currentTarget) setConfirmOpen(false);
            }}>
              <section ref={confirmPanelRef} className="leave-confirm-sheet"
                role="dialog" aria-modal="true" aria-labelledby="leave-confirm-title">
                <div className="leave-picker__handle" aria-hidden="true" />
                <header className="leave-picker__head">
                  <div><span>ตรวจความถูกต้องก่อนยืนยัน</span><h3 id="leave-confirm-title">{modal==='detail'?'ยืนยันยกเลิกใบลา':'ตรวจสอบคำขอลา'}</h3></div>
                  <button type="button" ref={confirmCloseRef} className="leave-picker__close"
                    disabled={sending} onClick={() => setConfirmOpen(false)} aria-label="ปิดหน้ายืนยัน"><X size={21} aria-hidden="true" /></button>
                </header>
                {modal==='detail'?<>
                  {selectedRequest&&<div className="leave-confirm__summary">
                    <div><span>ประเภทการลา</span><strong>{selectedRequest.type}</strong></div>
                    <div><span>วันที่ลา</span><strong>{formatRange(selectedRequest.start,selectedRequest.end)}</strong></div>
                    <div><span>สถานะปัจจุบัน</span><strong>{statusLabels[selectedRequest.status]}</strong></div>
                  </div>}
                  <p className="leave-form__hint leave-confirm__notice"><Info size={15} aria-hidden="true" /> ใบลานี้จะไม่ถูกนับเป็นวันลาอีก แต่ยังเก็บประวัติและเอกสารแนบไว้</p>
                  {(!selectedRequest||!canCancelLeave(selectedRequest.status))&&<p role="alert" className="leave-guide-bottom-error">สถานะคำขอเปลี่ยนแปลงแล้ว กรุณาตรวจสอบรายการล่าสุด</p>}
                  {sendError&&<p className="leave-guide-bottom-error" role="alert">{sendError}</p>}
                  <div className="leave-confirm__actions">
                    <button type="button" className="leave-confirm__edit" disabled={sending} onClick={()=>setConfirmOpen(false)}>กลับ</button>
                    <button type="button" className="leave-modal__primary leave-cancel-confirm" disabled={sending||!selectedRequest||!canCancelLeave(selectedRequest.status)} onClick={()=>void confirmCancellation()}>{sending?'กำลังยกเลิก...':'ยืนยันยกเลิกใบลา'}</button>
                  </div>
                </>:<>
                <div className="leave-confirm__summary">
                  <div><span>ประเภทการลา</span><strong>{leaveType}</strong></div>
                  <div><span>วันที่ลา</span><strong>{formatRange(start, end)}</strong></div>
                  <div><span>ระยะเวลา</span><strong>{leaveDurationSummary({ start, end, duration })} (ยังไม่หักวันหยุด)</strong></div>
                  <div><span>เหตุผลการลา</span><strong>{reason.trim() || 'ไม่ได้ระบุ'}</strong></div>
                  <div><span>เอกสารประกอบ</span><strong>{attachmentName || 'ไม่ได้เลือกไฟล์'}</strong></div>
                </div>
                <p className="leave-form__hint leave-confirm__notice"><Info size={15} aria-hidden="true" />
                  {live?'ยืนยันแล้วคำขอจะส่งถึง Admin':'นี่เป็นโหมดทดลอง ยืนยันแล้วจะแสดงคำขอจำลองเท่านั้น ไม่ส่งถึงแอดมิน'}
                </p>
                {sendError&&<p className="leave-guide-bottom-error" role="alert">{sendError}</p>}
                <div className="leave-confirm__actions">
                  <button type="button" className="leave-confirm__edit" disabled={sending} onClick={() => setConfirmOpen(false)}>แก้ไขข้อมูล</button>
                  <button type="button" className="leave-modal__primary" disabled={sending} onClick={()=>void confirmPreview()}>
                    <Send size={18} aria-hidden="true" /> {sending?'กำลังส่ง...':live?'ยืนยันส่งคำขอ':'ยืนยัน (ทดลอง)'}
                  </button>
                </div>
                </>}
              </section>
            </div>
          )}
        </>,
        document.querySelector('.app-shell') ?? document.body,
      )}
    </main>
  );
}
