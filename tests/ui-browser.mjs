import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.UI_BASE||'http://127.0.0.1:4175/attendance-app-v2/';
const sizes=[{width:320,height:568},{width:390,height:844},{width:768,height:1024},{width:1280,height:800}];
const check=async(page,selector)=>{
  const el=page.locator(selector).first();await el.waitFor({state:'visible'});await el.scrollIntoViewIfNeeded();
  const b=await el.boundingBox();const v=page.viewportSize();
  assert(b&&b.x>=-1&&b.x+b.width<=v.width+1,selector+' horizontal overflow at '+v.width);
};
const focusCheck=async(page,selector)=>{
  await check(page,selector);const el=page.locator(selector).first();await el.focus();
  const s=await el.evaluate(e=>{const c=getComputedStyle(e);return {outline:c.outlineStyle,shadow:c.boxShadow,radius:c.borderRadius,font:parseFloat(c.fontSize),border:c.borderTopColor}});
  assert.equal(s.outline,'none',selector+' has external outline');
  assert(s.shadow.includes('inset'),selector+' missing internal focus');
  assert(s.font>=16,selector+' font below 16px');
  return s;
};
for(const [engine,launcher] of [['chromium',chromium],['webkit',webkit]]){
 const browser=await launcher.launch({headless:true});
 try{for(const viewport of sizes){
  const context=await browser.newContext({viewport,reducedMotion:'reduce',locale:'th-TH'});
  // Fixtures must never read or write Firebase.
  await context.route('**/*',route=>{const url=new URL(route.request().url());return url.hostname==='127.0.0.1'?route.continue():route.abort();});
  const page=await context.newPage();
  await page.goto(base+'tests/ui-harness.html');
  await page.getByRole('button',{name:'ล้างข้อมูลทุกคน'}).click();
  await check(page,'.dev-reset-sheet__check');
  const input=page.locator('.dev-reset-sheet__phrase input');
  await focusCheck(page,'.dev-reset-sheet__phrase input');
  await input.fill('reset all');
  assert.equal(await input.inputValue(),'RESET ALL');
  const confirm=page.locator('.dev-reset-sheet__confirm');
  assert(await confirm.isDisabled());
  await page.locator('.dev-reset-sheet__check input').check();
  assert(await confirm.isEnabled());
  // Never trigger the destructive action.
  await page.locator('.dev-reset-sheet__actions button').first().click();
  await page.locator('.dev-reset-sheet').waitFor({state:'hidden'});
  await page.goto(base+'tests/ui-harness.html?form=1');
  await focusCheck(page,'#qa-name');
  const invalid=await focusCheck(page,'#qa-invalid');assert.equal(invalid.border,'rgb(180, 35, 24)');
  assert(await page.locator('#qa-disabled').isDisabled());
  await page.getByRole('button',{name:'ประเภทพื้นที่'}).click();
  await check(page,'.attendance-picker-sheet');
  await page.getByRole('button',{name:'สำนักงาน',exact:true}).click();
  await page.locator('.attendance-picker-sheet').waitFor({state:'hidden'});
  assert((await page.getByRole('button',{name:'ประเภทพื้นที่'}).innerText()).includes('สำนักงาน'));
  await page.getByRole('button',{name:'วันที่เริ่มงาน'}).click();
  await check(page,'.attendance-picker-sheet');
  await page.locator('.attendance-date-dropdown').first().click();
  await check(page,'.attendance-date-options');
  await page.locator('.attendance-date-actions button').first().click();
  await page.locator('.attendance-picker-sheet').waitFor({state:'hidden'});
  await context.close();
  console.log('PASS '+engine+' '+viewport.width+'x'+viewport.height);
 }}finally{await browser.close();}
}
