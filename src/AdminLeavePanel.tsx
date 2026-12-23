import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronRight, ClipboardList, Download, ExternalLink, FileSpreadsheet, Paperclip, Plus, Search, X } from 'lucide-react';
import { canCancelLeave, LEAVE_STATUS_LABELS as statusNames, type Employee } from './domain/attendanceRules';
import type { StoredLeave } from './liveLeave';
import './hr-leave-review.css';
import LeavePdf from './LeavePdf';
import AdminEmployeeAvatar from './AdminEmployeeAvatar';
import { useAdminTouchLayout } from './useAdminTouchLayout';
import { useSheetSwipe } from './useSheetSwipe';

export type LeaveFilter = StoredLeave['status'] | 'all';
type ReviewStatus = 'approved' | 'rejected' | 'cancelled';
type Props = {
  leaves: StoredLeave[];
  photosEnabled?:boolean;
  employees: Employee[];
  ready: boolean;
  error: string;
  employeesReady: boolean;
  employeesError: string;
  filter: LeaveFilter;
  onFilter: (filter: LeaveFilter) => void;
  onReview: (request: StoredLeave, status: ReviewStatus) => Promise<void>;
  onExport: (request: StoredLeave) => Promise<void>;
  readAttachment?: (request: StoredLeave) => Promise<Blob>;
  onCreate?: () => void;
};

const filters: LeaveFilter[] = ['pending', 'approved', 'rejected', 'cancelled', 'all'];
const prettyDate = (date: string) => date.split('-').reverse().join('/');
const period = (r: StoredLeave) => r.startDate === r.endDate ? prettyDate(r.startDate) : prettyDate(r.startDate) + ' – ' + prettyDate(r.endDate);
const portion = (r: StoredLeave) => r.portion === 'morning' ? 'ครึ่งวันเช้า' : r.portion === 'afternoon' ? 'ครึ่งวันบ่าย' : 'เต็มวัน';
const fullName = (employee?: Employee) => employee ? [employee.firstName, employee.lastName].filter(Boolean).join(' ') || 'ไม่ระบุชื่อ' : 'ไม่พบข้อมูลพนักงาน';
function personColor(id: string) {
  let hash = 0;
  for (const char of id) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return hash % 6;
}

function Attachment({ request, read }: { request: StoredLeave; read?: Props['readAttachment'] }) {
  const [file, setFile] = useState<{ url: string; type: string; blob: Blob } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  const urlRef = useRef('');
  const busy = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);
  const load = async () => {
    if (!read || busy.current || file) return;
    busy.current = true;
    setLoading(true);
    setError('');
    try {
      const blob = await read(request);
      if (!mounted.current) return;
      if (!['image/jpeg', 'image/png', 'application/pdf'].includes(blob.type)) throw new Error('รูปแบบเอกสารไม่รองรับ');
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      setFile({ url, type: blob.type, blob });
    } catch (e) {
      const code = typeof e === 'object' && e && 'code' in e ? String(e.code) : '';
      const messages: Record<string,string> = {
        'storage/unauthorized':'บัญชีนี้ไม่มีสิทธิ์อ่านเอกสารแนบ กรุณาตรวจสอบสิทธิ์ใน Firebase Storage',
        'storage/unauthenticated':'กรุณาเข้าสู่ระบบใหม่เพื่อดูเอกสารแนบ',
        'storage/object-not-found':'ไม่พบไฟล์แนบของใบลานี้ในพื้นที่จัดเก็บ',
        'storage/retry-limit-exceeded':'โหลดเอกสารไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง',
      };
      if (mounted.current) setError(messages[code] || (e instanceof Error && e.message === 'รูปแบบเอกสารไม่รองรับ' ? 'ไฟล์เสียหายหรือไม่ใช่ JPG, PNG หรือ PDF' : 'ไม่สามารถเปิดเอกสารแนบได้ กรุณาลองใหม่'));
    } finally {
      busy.current = false;
      if (mounted.current) setLoading(false);
    }
  };
  return <section className="hr-leave-attachment" aria-label="เอกสารแนบ">
    <h4>เอกสารแนบ</h4>
    {!request.attachmentName ? <p>ไม่มีเอกสารแนบ</p> : <>
      <div className="hr-leave-filename"><Paperclip size={17} aria-hidden="true" /><span>{request.attachmentName}</span></div>
      {read && !file && <button type="button" className="hr-leave-action" disabled={loading} onClick={() => void load()}><Paperclip size={17} aria-hidden="true" />{loading ? 'กำลังโหลดเอกสาร...' : 'ดูเอกสารแนบ'}</button>}
      {error && <p className="hr-leave-error" role="alert">{error}</p>}
      {file && <>
        {file.type==='application/pdf' && <LeavePdf blob={file.blob}/>}
        {file.type.startsWith('image/') && <img className="hr-leave-image" src={file.url} alt={request.attachmentName} />}
        <div className="hr-leave-file-actions">
          <a className="hr-leave-action" href={file.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={17} aria-hidden="true" />{file.type === 'application/pdf' ? 'เปิด PDF' : 'เปิดรูปเต็ม'}</a>
          <a className="hr-leave-action" href={file.url} download={request.attachmentName.replace(/[\\/]/g, '_')}><Download size={17} aria-hidden="true" />ดาวน์โหลด</a>
        </div>
      </>}
    </>}
  </section>;
}

export default function AdminLeavePanel({ leaves, employees, photosEnabled=false, ready, error, employeesReady, employeesError, filter, onFilter, onReview, onExport, readAttachment, onCreate }: Props) {
  const touchLayout = useAdminTouchLayout();
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; status: ReviewStatus } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);
  const reviewing = useRef(false);
  const exportingRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const detailDialogRef = useRef<HTMLDialogElement>(null);
  const [detailClosing, setDetailClosing] = useState(false);
  const detailClosingTimer = useRef<number | null>(null);
  const closeDetail = () => {
    if (busy || confirm || detailClosing) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setExpanded(null);
      return;
    }
    setDetailClosing(true);
    detailClosingTimer.current = window.setTimeout(() => {
      setExpanded(null);
      setDetailClosing(false);
      detailClosingTimer.current = null;
    }, 200);
  };
  const sheetSwipe = useSheetSwipe(closeDetail, busy || !!confirm || detailClosing);
  useEffect(() => () => {
    if (detailClosingTimer.current !== null) window.clearTimeout(detailClosingTimer.current);
  }, []);
  const employeesById = new Map(employees.map(e => [e.id, e]));
  const counts = { pending: 0, approved: 0, rejected: 0, cancelled: 0, all: leaves.length };
  for (const row of leaves) counts[row.status]++;
  const search = query.trim().toLocaleLowerCase('th');
  const filtered = leaves.filter(r => {
    if (filter !== 'all' && r.status !== filter) return false;
    const employee = employeesById.get(r.employeeId);
    return !search || [employee?.firstName, employee?.lastName, employee?.nickname, employee?.code, employee?.department, r.type].join(' ').toLocaleLowerCase('th').includes(search);
  }).sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || b.startDate.localeCompare(a.startDate));
  const confirming = confirm && leaves.find(r => r.id === confirm.id);
  const confirmEmployee = confirming ? employeesById.get(confirming.employeeId) : undefined;
  const validTransition=!!confirming&&(confirm?.status==='cancelled'?canCancelLeave(confirming.status):confirming.status==='pending');
  const canReview = ready && !error && employeesReady && !employeesError;
  const visibleDetailId = touchLayout && filtered.some(r => r.id === expanded) ? expanded : null;
  useEffect(() => {
    const sheet = detailDialogRef.current;
    if (!visibleDetailId || !sheet) return;
    if (!sheet.open) sheet.showModal();
    return () => { if (sheet.open) sheet.close(); };
  }, [visibleDetailId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!confirm || !dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, [confirm]);

  const review = async () => {
    if (!confirm || !confirming || !validTransition || !confirmEmployee || !canReview || reviewing.current) return;
    reviewing.current = true;
    setBusy(true);
    setReviewError('');
    try {
      await onReview(confirming, confirm.status);
      setNotice((confirm.status === 'cancelled' ? 'ยกเลิกใบลา' : confirm.status === 'approved' ? 'อนุมัติใบลา' : 'บันทึกผลไม่อนุมัติ') + 'ของ ' + fullName(confirmEmployee) + ' เรียบร้อยแล้ว');
      if(confirm.status==='cancelled'){setExpanded(null);onFilter('cancelled');}
      setConfirm(null);
    } catch (e) {
      setReviewError(e instanceof Error ? e.message : 'บันทึกผลไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      reviewing.current = false;
      setBusy(false);
    }
  };
  const exportFile = async (request: StoredLeave) => {
    if (exportingRef.current) return;
    exportingRef.current = true;
    setExporting(request.id);
    try { await onExport(request); }
    catch { setNotice('ส่งออก Excel ไม่สำเร็จ กรุณาลองใหม่'); }
    finally { exportingRef.current = false; setExporting(null); }
  };
  const beginReview = (request: StoredLeave, status: ReviewStatus) => {
    setReviewError('');
    setConfirm({ id: request.id, status });
  };
  return <section className="hr-card hr-leave-panel" aria-labelledby="hr-leave-heading">
    <div className="hr-leave-heading">
      <h3 id="hr-leave-heading">คำขอลา</h3>
      {onCreate && <button type="button" className="hr-secondary" onClick={onCreate}><Plus size={17} aria-hidden="true" />สร้างใบลาทดลอง</button>}
    </div>
    <div className="hr-leave-filters" role="group" aria-label="กรองสถานะใบลา">
      {filters.map(key => <button key={key} type="button" data-filter={key} aria-pressed={filter === key} onClick={() => { onFilter(key); setExpanded(null); }}>
        <strong>{ready && !error ? counts[key] : '—'}</strong><span>{key === 'all' ? 'ทั้งหมด' : statusNames[key]}</span>
      </button>)}
    </div>
    <div className="hr-leave-toolbar">
      <label className="hr-leave-search"><Search size={20} aria-hidden="true" /><input type="search" name="q" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing)e.currentTarget.blur();}} aria-label="ค้นหาพนักงานหรือประเภทการลา" placeholder="ค้นหาชื่อ รหัสพนักงาน หรือประเภทการลา" value={query} onChange={e => { setQuery(e.target.value); setExpanded(null); }} /></label>
      <span className="hr-leave-result" aria-live="polite">{ready && !error ? filtered.length + ' รายการ' : ''}</span>
    </div>
    {notice && <div className="hr-leave-notice" role="status"><span>{notice}</span><button type="button" aria-label="ปิดข้อความ" onClick={() => setNotice('')}><X size={18} /></button></div>}
    {employeesError && <p className="hr-leave-error" role="alert">ไม่สามารถโหลดข้อมูลพนักงานได้ กรุณาตรวจสอบการเชื่อมต่อก่อนพิจารณาใบลา</p>}
    {error ? <p className="hr-leave-error" role="alert">{error}</p> : !ready || !employeesReady ? <div className="hr-empty-state" role="status"><ClipboardList size={26} /><strong>กำลังโหลดคำขอลา...</strong></div> : !filtered.length ? <div className="hr-empty-state hr-leave-empty">
      <ClipboardList size={28} aria-hidden="true" /><strong>{search ? 'ไม่พบรายการที่ค้นหา' : filter === 'pending' ? 'ไม่มีใบลารออนุมัติ' : 'ยังไม่มีรายการในสถานะนี้'}</strong>
      {search ? <button className="hr-secondary" type="button" onClick={() => setQuery('')}>ล้างการค้นหา</button> : filter !== 'all' && leaves.length > 0 && <button type="button" className="hr-secondary" onClick={() => onFilter('all')}>ดูคำขอทั้งหมด</button>}
    </div> : <div className="hr-leave-list">
      <div className="hr-leave-columns" aria-hidden="true"><span className="hr-leave-avatar-column"/><span>พนักงาน</span><span>ประเภทการลา</span><span>วันที่ลา</span><span>สถานะ</span><span /></div>
      {filtered.map(request => {
        const employee = employeesById.get(request.employeeId);
        const open = expanded === request.id;
        const detailsId = 'hr-leave-detail-' + request.id;
        const detail = open ? <div className="hr-leave-detail">
          <div className="hr-leave-detail-content">
            {touchLayout && <>
              <div className="hr-leave-sheet-person">
                <AdminEmployeeAvatar uid={request.employeeId} enabled={photosEnabled} className="hr-leave-avatar"/>
                <div><strong>{fullName(employee)}</strong><small>{employee ? [employee.code, employee.nickname, employee.department].filter(Boolean).join(' · ') : 'ไม่พบข้อมูลพนักงาน'}</small></div>
                <span className={'hr-leave-status hr-leave-status--' + request.status}>{statusNames[request.status]}</span>
              </div>
              <dl className="hr-leave-sheet-meta">
                <div><dt>ประเภทการลา</dt><dd>{request.type}</dd></div>
                <div><dt>วันที่ลา</dt><dd>{period(request)}</dd></div>
                <div><dt>ระยะเวลา</dt><dd>{portion(request)}</dd></div>
              </dl>
            </>}
            <div className="hr-leave-detail-grid">
              <section><h4>เหตุผลการลา</h4><p className="hr-leave-reason">{request.reason?.trim() || 'ไม่ได้ระบุเหตุผล'}</p></section>
              <Attachment key={request.id} request={request} read={readAttachment} />
            </div>
            {!employee && <p className="hr-leave-error" role="alert">ยังไม่สามารถพิจารณาหรือส่งออกใบลาได้ เพราะไม่พบข้อมูลพนักงาน</p>}
          </div>
          <div className="hr-leave-detail-actions">
            <button className="hr-leave-action hr-excel-export" type="button" disabled={!employee || exporting !== null} onClick={() => void exportFile(request)}><FileSpreadsheet size={18} aria-hidden="true" />{exporting === request.id ? 'กำลังส่งออก...' : 'Export Excel A5'}</button>
            {canCancelLeave(request.status) && <button className="hr-leave-action hr-leave-cancel" type="button" disabled={!employee || !canReview || busy} onClick={() => beginReview(request, 'cancelled')}><X size={18} aria-hidden="true" />ยกเลิกใบลา</button>}
            {request.status === 'pending' && <div className="hr-leave-review-actions">
              <button className="hr-leave-action hr-leave-reject" type="button" disabled={!employee || !canReview || busy} onClick={() => beginReview(request, 'rejected')}><X size={18} aria-hidden="true" />ไม่อนุมัติ</button>
              <button className="hr-leave-action hr-leave-approve" type="button" disabled={!employee || !canReview || busy} onClick={() => beginReview(request, 'approved')}><Check size={19} aria-hidden="true" />อนุมัติ</button>
            </div>}
          </div>
        </div> : null;
        return <article key={request.id} className={'hr-leave-request hr-leave-person-' + personColor(request.employeeId)} data-open={open}>
          <button type="button" className="hr-leave-summary" aria-expanded={open} aria-controls={detailsId} aria-haspopup={touchLayout ? 'dialog' : undefined} onClick={() => setExpanded(open ? null : request.id)}>
            <AdminEmployeeAvatar uid={request.employeeId} enabled={photosEnabled} className="hr-leave-avatar"/>
            <span className="hr-leave-person"><strong>{fullName(employee)}</strong><small>{employee ? [employee.code, employee.nickname, employee.department].filter(Boolean).join(' · ') : 'ไม่สามารถยืนยันชื่อพนักงานได้'}</small></span>
            <span className="hr-leave-kind">{request.type}{request.attachmentName && <small><Paperclip size={13} aria-hidden="true" />มีเอกสารแนบ</small>}</span>
            <span className="hr-leave-period"><span>{period(request)}</span><small>{portion(request)}</small></span>
            <span className={'hr-leave-status hr-leave-status--' + request.status}>{statusNames[request.status]}</span>
            {touchLayout ? <ChevronRight className="hr-leave-chevron" size={19} aria-hidden="true" /> : <ChevronDown className="hr-leave-chevron" size={20} aria-hidden="true" />}
          </button>
          {touchLayout && open ? <dialog id={detailsId} ref={detailDialogRef} className="hr-leave-detail-sheet" data-closing={detailClosing} aria-labelledby={'hr-leave-sheet-title-' + request.id} onCancel={event => { event.preventDefault(); closeDetail(); }} {...sheetSwipe}>
            <header className="hr-leave-sheet-header" data-sheet-drag>
              <span className="hr-leave-sheet-handle" aria-hidden="true" />
              <div><h2 id={'hr-leave-sheet-title-' + request.id}>รายละเอียดใบลา</h2><button type="button" aria-label="ปิดรายละเอียดใบลา" onClick={closeDetail}>ปิด</button></div>
            </header>
            {detail}
          </dialog> : <div id={detailsId} hidden={!open}>{detail}</div>}
        </article>;
      })}
    </div>}
    {confirm && <dialog ref={dialogRef} className="hr-leave-dialog" aria-labelledby="hr-leave-confirm-title" onCancel={event => { event.preventDefault(); if (!busy) setConfirm(null); }}>
      <h3 id="hr-leave-confirm-title">{confirm.status === 'cancelled' ? 'ยืนยันยกเลิกใบลา' : confirm.status === 'approved' ? 'ยืนยันอนุมัติใบลา' : 'ยืนยันไม่อนุมัติใบลา'}</h3>
      {confirming && <div className="hr-leave-confirm-summary"><strong>{fullName(confirmEmployee)}</strong><span>{confirming.type}</span><span><CalendarDays size={17} aria-hidden="true" />{period(confirming)} · {portion(confirming)}</span></div>}
      {!validTransition && <p className="hr-leave-error" role="alert">สถานะใบลาเปลี่ยนแปลงแล้ว กรุณาตรวจสอบรายการล่าสุด</p>}
      {reviewError && <p className="hr-leave-error" role="alert">{reviewError}</p>}
      <p>{confirm.status==='cancelled'?'ใบลานี้จะไม่ถูกนับเป็นวันลาอีก แต่ยังเก็บประวัติและเอกสารแนบไว้':onCreate ? 'การทดสอบนี้ไม่บันทึกข้อมูลจริง' : 'ผลการพิจารณาจะอัปเดตในหน้าการลาของพนักงาน'}</p>
      <div className="hr-leave-confirm-actions">
        <button className="hr-leave-action" type="button" disabled={busy} onClick={() => setConfirm(null)}>{confirm.status==='cancelled'?'กลับ':'ยกเลิก'}</button>
        <button className={'hr-leave-action ' + (confirm.status === 'approved' ? 'hr-leave-approve' : 'hr-leave-reject-solid')} type="button" disabled={busy || !validTransition || !confirmEmployee || !canReview} onClick={() => void review()}>{busy ? 'กำลังบันทึก...' : confirm.status === 'cancelled' ? 'ยืนยันยกเลิก' : confirm.status === 'approved' ? 'ยืนยันอนุมัติ' : 'ยืนยันไม่อนุมัติ'}</button>
      </div>
    </dialog>}
  </section>;
}
