import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.UI_BASE||'http://127.0.0.1:4175/attendance-app-v2/';
for(const [engine,launcher] of [['chromium',chromium],['webkit',webkit]]){
 const browser=await launcher.launch({headless:true});
 try{
  for(const width of [320,1280]){
   const ctx=await browser.newContext({viewport:{width,height:width===320?568:800},locale:'en-US',hasTouch:width===320,reducedMotion:'reduce'});
   await ctx.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
   const page=await ctx.newPage();
   await page.goto(base+'?calendar-editor-preview=1');
   await page.locator('.calendar-day--today').click();
   await page.getByRole('button',{name:'เพิ่มกำหนดการ',exact:true}).click();
   const form=page.getByRole('dialog',{name:'เพิ่มกำหนดการ',exact:true});
   const field=form.getByLabel('เวลาเริ่ม',{exact:true});
   const picker=page.getByRole('dialog',{name:'เลือกเวลา',exact:true});
   const open=async()=>{if(width===320)await field.tap();else await field.click();await picker.waitFor();};
   await open();
   const hours=picker.getByRole('listbox',{name:'ชั่วโมง',exact:true}),minutes=picker.getByRole('listbox',{name:'นาที',exact:true});
   assert.equal(await hours.getByRole('option').count(),24);
   assert.equal(await minutes.getByRole('option').count(),60);
   assert.equal(await picker.getByText(/AM|PM/).count(),0);
   await page.waitForFunction(()=>Math.abs(document.querySelector('.attendance-time-wheel').scrollTop-8*44)<2);
   await hours.evaluate(e=>{e.scrollTop=18*44;});
   await hours.locator('[aria-selected="true"]').filter({hasText:/^18$/}).waitFor();
   await minutes.evaluate(e=>{e.scrollTop=35*44;});
   await minutes.locator('[aria-selected="true"]').filter({hasText:/^35$/}).waitFor();
   assert(await picker.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Time picker must fit screen');
   await picker.getByRole('button',{name:'ยืนยัน',exact:true}).click();
   await picker.waitFor({state:'hidden'});
   assert.equal(await field.inputValue(),'18:35');
   await open();
   await hours.press('Home');
   await minutes.press('Home');
   await picker.getByRole('button',{name:'ยกเลิก',exact:true}).click();
   await picker.waitFor({state:'hidden'});
   assert.equal(await field.inputValue(),'18:35','Cancel must preserve the old value');
   await open();
   await hours.press('Home');await minutes.press('Home');
   await picker.getByRole('button',{name:'ยืนยัน',exact:true}).click();
   await picker.waitFor({state:'hidden'});
   assert.equal(await field.inputValue(),'00:00');
   assert(await form.isVisible(),'Closing picker must not close enclosing form');
   await ctx.close();
   console.log('PASS 24-hour scroll picker '+engine+' '+width+'px');
  }
 }finally{await browser.close();}
}
