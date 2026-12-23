import assert from 'node:assert/strict';
const {chromium}=await import('playwright').catch(()=>import('playwright-core'));
const base=process.env.UI_BASE||'http://127.0.0.1:4175/attendance-app-v2/';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{} )});
try{
 for(const width of [320,390,1280]){
  const context=await browser.newContext({viewport:{width,height:width===320?568:844},hasTouch:width<768,isMobile:width<768,reducedMotion:'reduce'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
  const page=await context.newPage();page.setDefaultTimeout(12000);
  const fit=async selector=>{const el=page.locator(selector).first();await el.waitFor();const b=await el.boundingBox();assert(b&&b.x>=-1&&b.x+b.width<=width+1,selector+' overflows at '+width);};
  await page.goto(base+'?employee-preview=1');
  await page.getByRole('button',{name:'การลา',exact:true}).click();
  await page.locator('.leave-page').waitFor();
  // Both active states can be cancelled. Back from confirmation must change nothing.
  for(const state of ['approved','pending']){
   await page.locator('.leave-filter').filter({hasText:'ทั้งหมด'}).click();
   await page.locator('.leave-request').filter({has:page.locator('.leave-status--'+state)}).first().click();
   const detail=page.getByRole('dialog',{name:'รายละเอียดคำขอ'});
   await detail.getByRole('button',{name:'ยกเลิกใบลา',exact:true}).click();
   const confirm=page.getByRole('dialog',{name:'ยืนยันยกเลิกใบลา',exact:true});
   await fit('.leave-confirm-sheet');
   await confirm.getByRole('button',{name:'กลับ',exact:true}).click();
   await confirm.waitFor({state:'hidden'});
   assert.equal(await detail.locator('.leave-status--'+state).count(),1);
   await detail.getByRole('button',{name:'ยกเลิกใบลา',exact:true}).click();
   await confirm.getByRole('button',{name:'ยืนยันยกเลิกใบลา',exact:true}).click();
   await detail.waitFor({state:'hidden'});
   await page.getByText('ยกเลิกใบลาทดลองแล้ว',{exact:true}).waitFor();
   await page.locator('.leave-request .leave-status--cancelled').first().waitFor();
   await page.locator('.leave-request').first().click();
   assert.equal(await detail.getByRole('button',{name:'ยกเลิกใบลา',exact:true}).count(),0);
   await detail.getByRole('button',{name:'ปิดรายละเอียด',exact:true}).click();
   await detail.waitFor({state:'hidden'});
  }
  assert.equal(await page.locator('.leave-request').count(),2);
  await fit('.leave-page');
  // HR may cancel approved and pending across employees. Rejected/previously
  // cancelled records remain historical; none can be approved again.
  await page.goto(base+'?hr-preview=1&hr-page=leave&hr-sample=1&hr-theme=light');
  for(const state of ['approved','pending']){
   await page.locator('.hr-leave-filters [data-filter='+state+']').click();
   await page.locator('.hr-leave-summary').first().click();
   await page.getByRole('button',{name:'ยกเลิกใบลา',exact:true}).click();
   const confirm=page.getByRole('dialog',{name:'ยืนยันยกเลิกใบลา',exact:true});
   await fit('.hr-leave-dialog');
   await confirm.getByRole('button',{name:'กลับ',exact:true}).click();
   await confirm.waitFor({state:'hidden'});
   await page.getByRole('button',{name:'ยกเลิกใบลา',exact:true}).click();
   await confirm.getByRole('button',{name:'ยืนยันยกเลิก',exact:true}).click();
   await confirm.waitFor({state:'hidden'});
   await page.locator('.hr-leave-status--cancelled').first().waitFor();
   assert.equal(await page.locator('.hr-leave-filters [data-filter=cancelled]').getAttribute('aria-pressed'),'true');
   await page.locator('.hr-leave-summary').first().click();
   assert.equal(await page.getByRole('button',{name:'ยกเลิกใบลา',exact:true}).count(),0);
   assert.equal(await page.getByRole('button',{name:'อนุมัติ',exact:true}).count(),0);
   if(width<768)await page.getByRole('button',{name:'ปิดรายละเอียดใบลา',exact:true}).click();
   else await page.locator('.hr-leave-summary').first().click();
  }
  assert.equal(await page.locator('.hr-leave-request').count(),2);
  await fit('.hr-leave-panel');
  assert(await page.locator('.hr-leave-panel').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  // Each status button must fit its own cell, not merely the viewport.
  assert(await page.locator('.hr-leave-filters button').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1)));
  await context.close();
  console.log('PASS employee & HR leave cancellation, confirm/back, cancelled history and responsive '+width+'px');
 }
}finally{await browser.close();}
