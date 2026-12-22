// Transcribed from STE's signed company holiday announcement for 2569 (2026).
// Only explicitly listed dates. Substitution is calculated by work pattern.
export const COMPANY_HOLIDAYS_2026 = {
  '2026-01-01':'วันขึ้นปีใหม่',
  '2026-01-02':'วันขึ้นปีใหม่',
  '2026-01-03':'วันขึ้นปีใหม่',
  '2026-01-04':'วันขึ้นปีใหม่',
  '2026-03-03':'วันมาฆบูชา',
  '2026-04-06':'วันจักรี',
  '2026-04-11':'วันสงกรานต์',
  '2026-04-13':'วันสงกรานต์',
  '2026-04-14':'วันสงกรานต์',
  '2026-04-15':'วันสงกรานต์',
  '2026-05-01':'วันแรงงาน',
  '2026-06-01':'ชดเชยวันวิสาขบูชา',
  '2026-06-03':'วันเฉลิมพระชนมพรรษา พระราชินี',
  '2026-07-28':'วันเฉลิมพระชนมพรรษารัชกาลที่ 10',
  '2026-07-29':'วันอาสาฬหบูชา',
  '2026-07-30':'วันเข้าพรรษา',
  '2026-08-12':'วันแม่แห่งชาติ',
  '2026-10-13':'วันคล้ายวันสวรรคต รัชกาลที่ 9',
  '2026-10-23':'วันปิยมหาราช',
  '2026-12-05':'วันพ่อ',
  '2026-12-31':'วันสิ้นปี',
};

const DAY=86400000;
const validDate=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)
 && Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;
const dayOf=date=>new Date(date+'T00:00:00Z').getUTCDay();
const next=date=>new Date(Date.parse(date+'T00:00:00Z')+DAY).toISOString().slice(0,10);
const previous=date=>new Date(Date.parse(date+'T00:00:00Z')-DAY).toISOString().slice(0,10);
export const weeklyDayOff=(date,pattern)=>dayOf(date)===0||(pattern==='office'&&dayOf(date)===6);

// Read only saved dates, using the known announcement solely as the fallback name.
export function companyHolidayTitles(calendars){
 const entries=new Map();
 for(const calendar of calendars){
  if(!Array.isArray(calendar?.dates))continue;
  for(const date of calendar.dates){
   if(!validDate(date))continue;
   const name=calendar.names?.[date];
   entries.set(date,typeof name==='string'&&name.trim()&&!['วันหยุด','วันหยุดบริษัท'].includes(name.trim())
    ?name.trim():COMPANY_HOLIDAYS_2026[date]||'วันหยุดบริษัท (ยังไม่ได้ระบุชื่อ)');
  }
 }
 return new Map([...entries].sort(([a],[b])=>a.localeCompare(b)));
}

// Match already-published substitutes to the original weekend holiday where
// the original is present in the calendar. Never credit the same holiday twice.
const observedBase=name=>{
 const compact=name.normalize('NFC').replace(/\s+/g,'');
 if(/^(?:วันหยุด)?ชดเชย/.test(compact))return compact.replace(/^(?:วันหยุด)?ชดเชย/,'');
 if(/\(?ชดเชย\)?$/.test(compact))return compact.replace(/\(?ชดเชย\)?$/,'');
 return null;
};
const nameKey=name=>name.normalize('NFC').replace(/\s+/g,'').replace(/^วันหยุด/,'').replace(/^วัน/,'');
function observedOrigins(entries){
 const links=new Map(),used=new Set();
 for(const [date,name] of entries){
  const base=observedBase(name);
  if(base===null)continue;
  const candidates=[];
  // A substitute follows the weekend/holiday break. Stop at the first
  // ordinary weekday without a holiday, so annual names cannot match across years.
  for(let d=previous(date);validDate(d);d=previous(d)){
   if(!entries.has(d)&&!weeklyDayOff(d,'office'))break;
   if(entries.has(d)&&weeklyDayOff(d,'office')&&observedBase(entries.get(d))===null&&!used.has(d))
    candidates.push(d);
  }
  const key=nameKey(base);
  const source=key?candidates.find(d=>nameKey(entries.get(d))===key):candidates.length===1?candidates[0]:undefined;
  if(source){links.set(date,source);used.add(source);}
 }
 return links;
}

/**
 * Office works Mon–Fri; field Mon–Sat. Actual declared holidays apply to both.
 * A holiday coinciding with a group's weekly day off moves one entitlement to
 * the next available working day. Existing matching substitutes are reused.
 * Company job/outing holidays are intentionally separate from this calculation.
 */
export function resolveCompanyHolidays(calendars){
 const raw=companyHolidayTitles(calendars);
 const links=observedOrigins(raw);
 const resolve=pattern=>{
  const days=new Map(),covered=new Set();
  for(const [date,name] of raw){
   const source=links.get(date);
   if(source&&!weeklyDayOff(source,pattern))continue;
   if(source)covered.add(source);
   days.set(date,name);
  }
  for(const [date,name] of [...days]){
   if(!weeklyDayOff(date,pattern)||covered.has(date))continue;
   let substitute=next(date);
   while(weeklyDayOff(substitute,pattern)||days.has(substitute))substitute=next(substitute);
   days.set(substitute,'ชดเชย'+(observedBase(name)===null?name:observedBase(name)||'วันหยุดบริษัท'));
  }
  return new Map([...days].sort(([a],[b])=>a.localeCompare(b)));
 };
 return {office:resolve('office'),field:resolve('field')};
}
