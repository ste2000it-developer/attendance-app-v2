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

// Published names can be entered in several forms, including "วันพ่อ
// (หยุดชดเชย)" and official royal birthday names.
const compactName=name=>name.normalize('NFC').replace(/[๐-๙]/g,d=>String(d.charCodeAt(0)-0x0e50)).replace(/[\s()（）.]/g,'');
const observedBase=name=>{
 const compact=compactName(name);
 return compact.includes('ชดเชย')?compact.replace(/(?:วันหยุด|หยุด)?ชดเชย/g,''):null;
};
const nameKey=name=>{
 const compact=compactName(name);
 if(/วันพ่อ|(?:พระบรมราชสมภพ|พระราชสมภพ).*(?:รัชกาลที่9|ร9|ภูมิพล)|ภูมิพล.*(?:พระบรมราชสมภพ|พระราชสมภพ)/.test(compact)||compact==='วันชาติ')return 'father-day';
 if(!compact||/^(?:วัน)?หยุด(?:บริษัท)?(?:ยังไม่ได้ระบุชื่อ)?$/.test(compact))return '';
 return compact.replace(/^วันหยุด/,'').replace(/^วัน/,'');
};
function observedOrigin(row,entries,used){
 const {date,name}=row;
 const base=observedBase(name);
 const fatherSubstitute=date==='2026-12-07'&&(nameKey(base??name)==='father-day'||!nameKey(base??name));
 // Legacy 2026 records sometimes contain a nameless/duplicated Monday or
 // an independently saved holiday job. The signed calendar identifies
 // Saturday December 5 as the original holiday.
 if(fatherSubstitute&&(entries.has('2026-12-05')||base!==null&&nameKey(base)==='father-day'))return '2026-12-05';
 if(base===null)return undefined;
 const candidates=[];
 for(let d=previous(date);validDate(d);d=previous(d)){
  if(!entries.has(d)&&!weeklyDayOff(d,'office'))break;
  const originals=(entries.get(d)??[]).filter(r=>observedBase(r.name)===null);
  if(weeklyDayOff(d,'office')&&originals.length&&(!used.has(d)||used.get(d)===date))candidates.push({date:d,originals});
 }
 const key=nameKey(base);
 const match=key==='เสาร์'||key==='อาทิตย์'?candidates.find(c=>dayOf(c.date)===(key==='เสาร์'?6:0)):key?candidates.find(c=>c.originals.some(r=>nameKey(r.name)===key)):candidates.length===1?candidates[0]:undefined;
 return match?.date;
}
const addTitle=(map,date,name)=>{
 if(!map.has(date))map.set(date,new Set());
 map.get(date).add(name);
};
const sortedTitles=map=>new Map([...map].sort(([a],[b])=>a.localeCompare(b)).map(([date,titles])=>[date,[...titles].join(' / ')]));
/**
 * Actual calendar holidays apply to both schedules. Only employees whose
 * weekly day off coincides with the original holiday receive its substitute.
 * Holiday jobs (e.g. outing) remain all-staff unless they are a named
 * substitute, and never generate an extra day off on their own.
 */
export function resolveHolidayContext(calendars,eventTitles=new Map()){
 const raw=companyHolidayTitles(calendars);
 const entries=new Map();
 const add=(date,name,calendar)=>{
  if(!validDate(date)||typeof name!=='string'||!name.trim())return;
  if(!entries.has(date))entries.set(date,[]);
  entries.get(date).push({date,name:name.trim(),calendar});
 };
 for(const [date,name] of raw)add(date,name,true);
 for(const [date,names] of eventTitles)for(const name of names)add(date,name,false);
 const all=[...entries].sort(([a],[b])=>a.localeCompare(b)).flatMap(([,rows])=>rows);
 const links=new Map(),used=new Map();
 for(const row of all){
  const source=observedOrigin(row,entries,used);
  if(source){links.set(row,source);used.set(source,row.date);}
 }
 const resolve=pattern=>{
  const days=new Map(),calendar=new Map(),events=new Map(),covered=new Set();
  for(const row of all){
   const {date,name}=row,source=links.get(row);
   if(source&&!weeklyDayOff(source,pattern))continue;
   if(source)covered.add(source);
   addTitle(days,date,name);
   addTitle(row.calendar?calendar:events,date,name);
  }
  // Only saved company-calendar holidays generate automatic substitutes.
  // An explicitly named substitution event can satisfy that entitlement.
  for(const row of all){
   const {date,name}=row;
   if(!row.calendar||!calendar.get(date)?.has(name)||!weeklyDayOff(date,pattern)||covered.has(date))continue;
   let substitute=next(date);
   while(weeklyDayOff(substitute,pattern)||days.has(substitute))substitute=next(substitute);
   const title='ชดเชย'+(observedBase(name)===null?name:observedBase(name)||'วันหยุดบริษัท');
   addTitle(days,substitute,title);addTitle(calendar,substitute,title);
   covered.add(date);
  }
  return {combined:sortedTitles(days),calendar:sortedTitles(calendar),events};
 };
 const office=resolve('office'),field=resolve('field');
 return {combined:{office:office.combined,field:field.combined},calendar:{office:office.calendar,field:field.calendar},events:{office:office.events,field:field.events}};
}
export function resolveCompanyHolidays(calendars,eventTitles){
 return resolveHolidayContext(calendars,eventTitles).combined;
}
