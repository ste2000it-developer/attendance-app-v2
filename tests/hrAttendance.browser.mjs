import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.UI_BASE||'http://127.0.0.1:4175/attendance-app-v2/';
const browser=await chromium.launch({headless:true});
try{
 for(const width of [320,390,768,1280]){
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',locale:width===390||width===1280?'en-US':'th-TH'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
  const page=await context.newPage();page.setDefaultTimeout(15000);
  await page.clock.setFixedTime(new Date('2026-12-22T03:00:00Z'));
  await page.goto(base+'?hr-preview=1&hr-sample=1');
  await page.locator('.daily-summary button[data-kind=manual]').click();
  await page.locator('.daily-row').first().click();
  await page.locator('.daily-manual button').first().click();
  const detail=page.locator('.hr-day-details');
  await detail.waitFor();
  await detail.getByRole('button',{name:'กลับรายเดือน'}).click();
  const today=page.locator('.hr-report-timecard--live tbody tr').filter({hasText:'22/12/2026'});
  await today.getByRole('button',{name:'เพิ่มเวลา',exact:true}).click();
  await detail.getByRole('button',{name:'เพิ่มเวลาทำงาน'}).click();
  await detail.getByLabel('เวลาเข้าใหม่').fill('0800');
  assert.equal(await detail.getByLabel('เวลาเข้าใหม่').inputValue(),'08:00');
  // The shared control now uses the original 24-hour wheel without opening
  // the OS keyboard. Desktop typed entry remains supported by the field.
  assert.equal(await detail.getByLabel('เวลาเข้าใหม่').getAttribute('inputmode'),'none');
  assert.equal(await detail.getByLabel('เวลาเข้าใหม่').getAttribute('aria-haspopup'),'dialog');
  const form=detail.locator('.hr-correction-form');
  assert(await form.evaluate(e=>{const b=e.getBoundingClientRect();return b.left>=-1&&b.right<=innerWidth+1&&[...e.querySelectorAll('input,textarea,button')].filter(x=>x.getClientRects().length).every(x=>{const q=x.getBoundingClientRect();return q.left>=b.left-1&&q.right<=b.right+1;});}));
  await detail.getByLabel('เหตุผลการแก้ไข').fill('HR เพิ่มเวลาเข้าวันนี้');
  await detail.getByRole('button',{name:'บันทึกเวลา',exact:true}).click();
  await detail.getByText('บันทึกตัวอย่างแล้ว · ไม่ได้เขียนข้อมูลจริง',{exact:true}).waitFor();
  assert((await detail.innerText()).includes('08:00'));
  await detail.getByRole('button',{name:'เพิ่มเวลาทำงาน'}).click();
  assert(await detail.getByLabel('เวลาเข้าใหม่').isDisabled());
  await detail.getByLabel('เวลาออกใหม่').fill('0900');
  assert.equal(await detail.getByLabel('เวลาออกใหม่').inputValue(),'09:00');
  await detail.getByLabel('เหตุผลการแก้ไข').fill('HR เพิ่มเวลาออกวันนี้');
  await detail.getByRole('button',{name:'บันทึกเวลา',exact:true}).click();
  await detail.getByText('บันทึกตัวอย่างแล้ว · ไม่ได้เขียนข้อมูลจริง',{exact:true}).waitFor();
  assert.equal(await detail.getByRole('button',{name:'เพิ่มเวลาทำงาน'}).count(),0);
  assert((await detail.innerText()).includes('09:00'));
  await detail.locator('.hr-correction-history summary').click();
  assert((await detail.locator('.hr-correction-history').innerText()).includes('HR เพิ่มเวลาเข้าวันนี้'));
  assert((await detail.locator('.hr-correction-history').innerText()).includes('HR เพิ่มเวลาออกวันนี้'));
  // Removing a selected time must not erase the other; cancellation without
  // confirmation leaves the values untouched.
  await detail.getByRole('button',{name:'ลบเวลาเข้า–ออก',exact:true}).click();
  const removal=detail.locator('.hr-time-removal');
  await removal.getByRole('checkbox',{name:/ลบเวลาออก/}).check();
  assert(await removal.getByRole('button',{name:'ยืนยันลบเวลา',exact:true}).isDisabled());
  await removal.getByLabel('เหตุผลการลบ').fill('ตอกออกผิด');
  assert(await removal.evaluate(e=>{const b=e.getBoundingClientRect();return b.left>=-1&&b.right<=innerWidth+1&&[...e.querySelectorAll('input,textarea,button')].filter(x=>x.getClientRects().length).every(x=>{const q=x.getBoundingClientRect();return q.left>=b.left-1&&q.right<=b.right+1;});}));
  await removal.getByRole('button',{name:'ยกเลิก',exact:true}).click();
  assert((await detail.locator('.hr-day-grid').innerText()).includes('09:00'));
  await detail.getByRole('button',{name:'ลบเวลาเข้า–ออก',exact:true}).click();
  await removal.getByRole('checkbox',{name:/ลบเวลาออก/}).check();
  await removal.getByLabel('เหตุผลการลบ').fill('ตอกออกผิด');
  await removal.getByRole('button',{name:'ยืนยันลบเวลา',exact:true}).click();
  await detail.getByText('บันทึกตัวอย่างแล้ว · ไม่ได้เขียนข้อมูลจริง',{exact:true}).waitFor();
  assert((await detail.locator('.hr-day-grid').innerText()).includes('08:00'));
  assert(!(await detail.locator('.hr-day-grid').innerText()).includes('09:00'));
  // The last slot can also be removed, leaving an absent/no-punch day.
  await detail.getByRole('button',{name:'ลบเวลาเข้า–ออก',exact:true}).click();
  await removal.getByLabel('เหตุผลการลบ').fill('ตอกเข้าผิด');
  await removal.getByRole('button',{name:'ยืนยันลบเวลา',exact:true}).click();
  await detail.getByText('บันทึกตัวอย่างแล้ว · ไม่ได้เขียนข้อมูลจริง',{exact:true}).waitFor();
  assert.equal(await detail.getByRole('button',{name:'ลบเวลาเข้า–ออก',exact:true}).count(),0);
  assert.equal(await detail.getByRole('button',{name:'เพิ่มเวลาทำงาน',exact:true}).count(),1);
  assert(!(await detail.locator('.hr-day-grid').innerText()).includes('08:00'));
  assert((await detail.locator('.hr-correction-history').innerText()).includes('ตอกเข้าผิด'));
  await detail.getByRole('button',{name:'กลับรายเดือน'}).click();
  assert(!(await today.innerText()).includes('08:00'));
  assert(!(await today.innerText()).includes('09:00'));
  await context.close();
  console.log('PASS HR add/remove time, cancellation and audit history at width',width);
 }
}finally{await browser.close();}
