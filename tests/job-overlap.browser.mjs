import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.UI_BASE||'http://127.0.0.1:4175/attendance-app-v2/';
const browser=await chromium.launch({headless:true});
try{
 for(const width of [390,1280]){
  const ctx=await browser.newContext({viewport:{width,height:844},locale:'th-TH',reducedMotion:'reduce'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
  const page=await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-24T12:00:00+07:00'));
  await page.goto(base+'?calendar-editor-preview=1');
  const openDate=async day=>page.locator('button.calendar-day').filter({has:page.locator('.calendar-day__number').filter({hasText:new RegExp('^'+day+'$')})}).click();
  const closeDate=async()=>{await page.getByRole('button',{name:'ปิดรายละเอียดกำหนดการ'}).click();await page.locator('.calendar-day-popup').waitFor({state:'hidden'});};
  const create=async title=>{
   await page.getByRole('button',{name:'เพิ่มกำหนดการ',exact:true}).click();
   const composer=page.getByRole('dialog',{name:'เพิ่มกำหนดการ',exact:true});
   await composer.getByLabel('ชื่องาน',{exact:true}).fill(title);
   return composer;
  };
  const select=async composer=>composer.getByText('สมชาย ตัวอย่าง (ชาย)',{exact:true}).click();
  const submit=composer=>composer.getByRole('button',{name:'บันทึกกำหนดการ',exact:true});
  await openDate(24);
  let form=await create('QA งาน 24–26');
  await form.getByRole('button',{name:'วันที่สิ้นสุด',exact:true}).click();
  const picker=page.getByRole('dialog',{name:'เลือกวันที่'});
  await picker.getByRole('button',{name:'วัน 24',exact:true}).click();
  await picker.getByRole('button',{name:'26',exact:true}).click();
  await picker.getByRole('button',{name:'ยืนยัน',exact:true}).click();
  await picker.waitFor({state:'hidden'});
  await select(form);await submit(form).click();
  await form.waitFor({state:'hidden'});
  for(const day of [24,25,26]){
   if(day!==24)await openDate(day);
   await page.locator('.calendar-event').filter({hasText:'QA งาน 24–26'}).getByText('08:00 – 17:00',{exact:true}).waitFor();
   if(day!==26)await closeDate();
  }
  form=await create('QA งานเลี้ยง');
  await form.getByLabel('เวลาเริ่ม',{exact:true}).fill('1800');
  await form.getByLabel('เวลาสิ้นสุด',{exact:true}).fill('2200');
  await select(form);
  assert(await submit(form).isEnabled(),'Dinner must not conflict with the day job');
  // Changing only the clock must recheck availability.
  await form.getByLabel('เวลาเริ่ม',{exact:true}).fill('1600');
  await form.getByText('เวลาทับซ้อนกับงานอื่น',{exact:true}).waitFor();
  assert(await submit(form).isDisabled(),'Real overlap requires confirmation');
  await form.getByLabel('เวลาเริ่ม',{exact:true}).fill('1800');
  await submit(form).waitFor({state:'visible'});
  await submit(form).click();
  await form.waitFor({state:'hidden'});
  await page.locator('.calendar-event').filter({hasText:'QA งานเลี้ยง'}).getByText('18:00 – 22:00',{exact:true}).waitFor();
  await ctx.close();
  console.log('PASS 24–26 daytime job and 26 evening dinner '+width+'px');
 }
}finally{await browser.close();}
