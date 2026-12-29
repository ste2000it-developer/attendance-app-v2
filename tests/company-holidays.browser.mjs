import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.UI_BASE||'http://127.0.0.1:4175/attendance-app-v2/';
const browser=await chromium.launch({headless:true});
const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
await ctx.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
await ctx.route('**/node_modules/.vite/deps/firebase_firestore.js*',async route=>{
 const response=await route.fetch();
 let body=await response.text();
 assert(body.includes('  onSnapshot,'));
 assert(body.includes('  runTransaction,'));
 body=body.replace('  onSnapshot,','  qaOnSnapshot as onSnapshot,').replace('  runTransaction,','  qaHolidayTransaction as runTransaction,')+`
 function qaCalendar(path){
   const duplicate=location.search.includes('duplicate=1');
   if(path==='companyHolidays/2026'&&location.search.includes('range=1'))return {dates:['2026-12-05','2026-12-31'],names:{'2026-12-05':'วันพ่อ','2026-12-31':'วันสิ้นปี'}};
   if(path==='companyHolidays/2026')return {dates:duplicate?['2026-12-05','2026-12-07']:['2026-12-05'],names:{'2026-12-05':'วันพ่อ'}};
   if(path==='companyHolidays/2027'&&location.search.includes('range=1'))return {dates:['2027-04-13'],names:{'2027-04-13':'สงกรานต์'}};
   return undefined;
 }
 async function qaHolidayTransaction(db,fn){
   const writes=[];
   const tx={
     get:async ref=>{if(writes.length)throw Error('All reads must precede writes');let data=qaCalendar(ref.path);
       if(ref.path==='companyHolidays/2026'&&location.search.includes('range=1'))data={dates:['2026-12-31','2026-12-10','2026-12-05'],names:{'2026-12-31':'วันสิ้นปี','2026-12-10':'วันรัฐธรรมนูญ','2026-12-05':'วันพ่อ'}};
       return {exists:()=>!!data,data:()=>data};},
     set:(ref,data)=>{writes.push({path:ref.path,data});return tx;}
   };
   await fn(tx);
   window.__holidayWrites=writes;
 }
 function qaOnSnapshot(ref,...args){
   const cb=args.find(a=>typeof a==='function');
   const path=ref.path||ref._query?.path?.canonicalString()||'';
   const metadata={fromCache:false,hasPendingWrites:false};
   const duplicate=location.search.includes('duplicate=1');
   const data=qaCalendar(path);
   let docs=[];
   if(path==='attendance/field/days'&&location.search.includes('mode=company')){
    docs=['2026-12-05','2026-12-07'].map(id=>({id,metadata,data:()=>({checkIn:{toDate:()=>new Date(id+'T01:00:00Z')},checkOut:{toDate:()=>new Date(id+'T10:00:00Z')}})}));
   }
   if(path==='companyJobs'&&duplicate){
    docs=[{id:'substitute',metadata,data:()=>({title:'ชดเชยวันพ่อแห่งชาติ',holiday:true,status:'assigned',startsAt:{toMillis:()=>Date.parse('2026-12-07T08:00:00+07:00')},endsAt:{toMillis:()=>Date.parse('2026-12-07T17:00:00+07:00')}})}];
   }
   queueMicrotask(()=>cb({metadata,docs,empty:!docs.length,size:docs.length,exists:()=>!!data,data:()=>data}));
   return ()=>{};
 }`;
 await route.fulfill({response,body});
});
const page=await ctx.newPage();
page.setDefaultTimeout(16000);
page.on('pageerror',e=>console.error('PAGEERROR',e.message));
await page.clock.setFixedTime(new Date('2026-12-22T06:00:00Z'));
const go=async query=>page.goto(base+'tests/company-holidays-ui.html?'+query);
try{
 for(const pattern of ['office','field']){
  await go('mode=history&pattern='+pattern);
  const historyRow=d=>page.locator('.history-timecard__row--entry').filter({has:page.getByText(d,{exact:true})});
  await historyRow('05/12').locator('.history-timecard__special').getByText('วันพ่อ',{exact:true}).waitFor();
  const monday=historyRow('07/12');
  if(pattern==='office')await monday.locator('.history-timecard__special').getByText('ชดเชยวันพ่อ',{exact:true}).waitFor();
  else assert.equal(await monday.locator('.history-timecard__special').count(),0);
  await go('mode=report&pattern='+pattern);
  const rows=page.locator('.hr-report-timecard--live tbody tr');
  await rows.first().waitFor();
  const row=rows.filter({hasText:'07/12/2026'});
  console.log('REPORT',pattern,await row.innerText());
  assert((await row.innerText()).includes(pattern==='office'?'ชดเชยวันพ่อ':'ขาด'));
  assert(!(await row.innerText()).includes(pattern==='office'?'ขาด':'ชดเชยวันพ่อ'));
  await go('mode=calendar&pattern='+pattern);
  await page.getByText('วันหยุดตามที่บริษัทกำหนด',{exact:true}).waitFor();
  console.log('CALENDAR',pattern,await page.getByText('ชดเชยวันพ่อ',{exact:true}).count());
  // Calendar highlights the relevant group even when the holiday is before today.
  const day=page.getByRole('button',{name:/^07\/12\/2026/});
  await day.click();
  const popup=page.locator('.calendar-day-popup');
  await popup.waitFor();
  assert.equal(await popup.getByText('ชดเชยวันพ่อ',{exact:true}).count(),pattern==='office'?1:0);
 }
 await go('mode=calendar&pattern=field&manager=1');
 await page.getByText('วันหยุดตามที่บริษัทกำหนด',{exact:true}).waitFor();
 await page.getByRole('button',{name:/^07\/12\/2026/}).click();
 await page.locator('.calendar-day-popup').getByText('ชดเชยวันพ่อ (เฉพาะสำนักงาน)',{exact:true}).waitFor();
 await go('mode=company');
 const field=page.locator('.company-person').filter({hasText:'Field'});
 await field.locator('.company-detail-toggle').waitFor();
 console.log('COMPANY FIELD',await field.innerText());
 await field.locator('.company-detail-toggle').click();
 assert((await field.locator('.company-details').innerText()).includes('8 ชม.'));
 await go('mode=company&duplicate=1');
 const duplicateField=page.locator('.company-person').filter({hasText:'Field'});
 await duplicateField.locator('.company-detail-toggle').waitFor();
 await duplicateField.locator('.company-detail-toggle').click();
 const holidayOT=duplicateField.locator('.company-details>div').filter({has:page.getByText('OT วันหยุด',{exact:true})}).locator('strong');
 assert.equal(await holidayOT.innerText(),'8 ชม. 0 นาที','Saturday and duplicate Monday must not both count as holiday OT');
 await go('mode=holiday');
 await page.getByText('บันทึกแล้ว · 1 วัน',{exact:true}).waitFor();
 await page.getByText('วันหยุดชดเชยตามตารางงาน (1 วัน)',{exact:true}).click();
 await page.getByText('ชดเชยวันพ่อ (เฉพาะสำนักงาน)',{exact:true}).waitFor();
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 // Actual annual editor: cross-year range must persist both documents at once.
 await page.setViewportSize({width:390,height:844});
 await go('mode=holiday&range=1');
 await page.getByRole('button',{name:'แก้ไขวันหยุดบริษัท',exact:true}).click();
 const openCalendar=()=>page.getByRole('button',{name:'เลือกช่วงวันหยุด',exact:true}).click();
 const picker=page.getByRole('dialog',{name:'เลือกช่วงวันหยุด',exact:true});
 const dateButton=date=>picker.getByRole('button',{name:date,exact:true});
 await openCalendar();
 await dateButton('29/12/2026').click();
 await picker.getByRole('button',{name:'ยืนยัน',exact:true}).click();
 await picker.waitFor({state:'hidden'});
 await page.getByText('ช่วงวันหยุด 1 วัน',{exact:true}).waitFor();
 await openCalendar();
 await dateButton('29/12/2026').click();
 await picker.getByRole('button',{name:'เดือนถัดไป',exact:true}).click();
 await dateButton('03/01/2027').click();
 assert.equal(await dateButton('01/01/2027').getAttribute('aria-pressed'),'true');
 await picker.getByRole('button',{name:'ยืนยัน',exact:true}).click();
 await picker.waitFor({state:'hidden'});
 const save=page.getByRole('button',{name:'บันทึกวันหยุด',exact:true});
 assert(await save.isDisabled(),'incomplete form cannot save');
 await page.getByRole('textbox',{name:'ชื่อวันหยุด'}).fill('หยุดปีใหม่');
 await page.getByText('ช่วงวันหยุด 6 วัน · รวมปี 2027 · พร้อมบันทึก',{exact:true}).waitFor();
 for(const d of ['2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']){
  await page.getByRole('button',{name:'ลบวันหยุด '+d,exact:true}).waitFor();
 }
 await page.getByText('สงกรานต์',{exact:true}).waitFor();
 assert(await save.isDisabled());
 const confirm=page.getByRole('checkbox',{name:/ยืนยันว่ารายการนี้ถูกต้องและครบทั้งปี 2026 .* และปี 2027/});
 await confirm.check();
 // No click on add: save must include the visible range.
 await save.click();
 await page.getByText('บันทึกวันหยุดบริษัทแล้ว',{exact:true}).waitFor();
 const writes=await page.evaluate(()=>window.__holidayWrites);
 assert.equal(writes.length,2);
 assert.deepEqual(writes.map(w=>w.path),['companyHolidays/2026','companyHolidays/2027']);
 assert.deepEqual(writes[0].data.dates,['2026-12-05','2026-12-10','2026-12-29','2026-12-30','2026-12-31']);
 assert.deepEqual(writes[1].data.dates,['2027-01-01','2027-01-02','2027-01-03','2027-04-13']);
 for(const {path,data} of writes){
   const y=path.slice(-4);
   assert.equal(data.coverageFrom,y+'-01-01');assert.equal(data.coverageTo,y+'-12-31');
   for(const d of data.dates.filter(d=>d==='2026-12-29'||d.startsWith('2026-12-3')||d.startsWith('2027-01-')))assert.equal(data.names[d],'หยุดปีใหม่');
 }
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 console.log('PASS calendar picker, direct cross-year save, unrelated concurrent changes preserved');
 await page.clock.setFixedTime(new Date('2026-12-07T02:00:00Z'));
 await go('mode=daily');
 await page.locator('.daily-row').filter({hasText:'Office'}).getByText('วันหยุด',{exact:true}).waitFor();
 await page.locator('.daily-row').filter({hasText:'Field'}).getByText('ยังไม่ตอกเข้า',{exact:true}).waitFor();
 console.log('PASS employee timecard, admin report, calendar, company OT, holiday list, daily dashboard');
}finally{await browser.close();}
