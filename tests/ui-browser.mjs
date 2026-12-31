import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
// Regression for the real holiday/report views, with all network calls isolated.
await import('./time-picker.browser.mjs');
await import('./leave-cancellation.browser.mjs');
await import('./company-holidays.browser.mjs');
await import('./job-overlap.browser.mjs');
const base=process.env.UI_BASE||'http://127.0.0.1:4175/attendance-app-v2/';
const sizes=[{width:320,height:568},{width:390,height:844},{width:768,height:1024},{width:1280,height:800}];
const check=async(page,selector)=>{
  const el=page.locator(selector).first();await el.waitFor({state:'visible'});await el.scrollIntoViewIfNeeded();
  const b=await el.boundingBox();const v=page.viewportSize();
  assert(b&&b.x>=-1&&b.x+b.width<=v.width+1,selector+' horizontal overflow at '+v.width);
};
// A control can extend past the edge of a padded form and still fit the screen.
const checkFields=async(page,selector,expectedTimes=0)=>{
  const scope=page.locator(selector).first();
  await scope.waitFor({state:'visible'});
  const result=await scope.evaluate(root=>{
    const errors=[];
    const fields=[...root.querySelectorAll('input:not([type=hidden],[type=file],[type=checkbox],[type=radio]),textarea,select,.attendance-picker-trigger,.attendance-date-dropdown,.leave-simple-date')]
      .filter(el=>el.getClientRects().length);
    const times=fields.filter(el=>el.classList.contains('attendance-time'));
    for(const time of times)if(time.type!=='text'||time.inputMode!=='none'||!time.pattern)errors.push(['Clock entry must be locale-independent',time.type,time.inputMode]);
    function measure(field,mode){
      const parent=field.parentElement,style=getComputedStyle(parent);
      const box=parent.getBoundingClientRect(),rect=field.getBoundingClientRect();
      const left=box.left+parseFloat(style.paddingLeft)+parseFloat(style.borderLeftWidth);
      const right=box.right-parseFloat(style.paddingRight)-parseFloat(style.borderRightWidth);
      const id=field.getAttribute('aria-label')||field.name||field.className||field.type;
      if(rect.left<left-1||rect.right>right+1||rect.left< -1||rect.right>innerWidth+1)
        errors.push([mode,id,'outside field container',rect.left,rect.right,left,right]);
      if(field.classList.contains('attendance-time')){
        const save=field.closest('.history-edit-preview__form')?.querySelector('button');
        const target=save?.getBoundingClientRect()??{left,right};
        if(Math.abs(rect.left-target.left)>1||Math.abs(rect.right-target.right)>1)
          errors.push([mode,id,'misaligned time',rect.left,rect.right,target.left,target.right]);
      }
    }
    for(const field of fields)measure(field,'normal');
    // Keep the previous box-sizing regression check for time entry fields.
    for(const field of times){
      const old=field.style.boxSizing;
      try{field.style.boxSizing='content-box';measure(field,'content-box');}
      finally{field.style.boxSizing=old;}
    }
    if(root.scrollWidth>root.clientWidth+1)errors.push(['form overflow',root.scrollWidth,root.clientWidth]);
    return {fields:fields.length,times:times.length,errors};
  });
  assert(result.fields>0,selector+' missing form fields');
  assert.equal(result.times,expectedTimes,selector+' time controls');
  assert.deepEqual(result.errors,[],selector+' at '+page.viewportSize().width);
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
  const context=await browser.newContext({viewport,reducedMotion:'reduce',locale:viewport.width===390?'en-US':'th-TH'});
  // WebKit routes local object URLs through this hook too. Allow only the
  // fixture server's origin (including its blobs), never Firebase.
  const fixture=new URL(base);
  assert.equal(fixture.hostname,'127.0.0.1');
  await context.route('**/*',route=>new URL(route.request().url()).origin===fixture.origin?route.continue():route.abort());
  const page=await context.newPage();
  // Detailed work card: all assigned jobs are readable without moving the clock.
  await page.goto(base+'?employee-preview=1&work-preview=1');
  const workList=page.getByRole('region',{name:'รายละเอียดงานวันนี้'});
  await workList.waitFor();
  assert.equal(await workList.locator('.today-work-item').count(),2);
  await workList.getByText('โครงการ: โครงการอาคาร A',{exact:true}).waitFor();
  await workList.getByText('สถานที่: ชั้น 3',{exact:true}).waitFor();
  const clockBefore=await page.locator('.v1-clock-time').boundingBox();
  await workList.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  const clockAfter=await page.locator('.v1-clock-time').boundingBox();
  assert.equal(clockBefore.y,clockAfter.y);
  const listGeometry=await workList.boundingBox(),navGeometry=await page.locator('.bottom-nav').boundingBox();
  assert(listGeometry&&listGeometry.height>0&&listGeometry.y+listGeometry.height<=navGeometry.y+1,'Work details must remain above navigation');
  console.log('PASS full today work card '+engine+' '+viewport.width+'x'+viewport.height);
  // Direct shared calendar creation with responsible staff, isolated from Firebase.
  await page.goto(base+'?calendar-editor-preview=1');
  await page.locator('.calendar-day--today').click();
  await page.getByRole('button',{name:'เพิ่มกำหนดการ',exact:true}).click();
  const composer=page.getByRole('dialog',{name:'เพิ่มกำหนดการ',exact:true});
  await composer.getByLabel('ชื่องาน',{exact:true}).fill('QA direct calendar');
  await checkFields(page,'.cal-create-scroll',2);
  const calendarStart=composer.getByLabel('เวลาเริ่ม',{exact:true});
  const startBefore=await calendarStart.inputValue();
  await calendarStart.fill('2400');
  assert.equal(await calendarStart.inputValue(),'24:00');
  assert.equal(await calendarStart.evaluate(e=>e.checkValidity()),false);
  await calendarStart.fill(startBefore.replace(':',''));
  assert.equal(await calendarStart.inputValue(),startBefore);
  assert.equal(await composer.locator('.job-color-options button').count(),5);
  assert.equal(await composer.locator('.job-color-options button small').count(),0);
  await composer.getByRole('button',{name:'สีม่วง',exact:true}).click();
  assert.equal(await composer.getByRole('button',{name:'สีม่วง',exact:true}).getAttribute('aria-pressed'),'true');
  await composer.getByText('วิศวกร ตัวอย่าง',{exact:true}).click();
  await composer.getByText('สมศักดิ์ ตัวอย่าง (ศักดิ์)',{exact:true}).click();
  const submitSchedule=composer.getByRole('button',{name:'บันทึกกำหนดการ',exact:true});
  assert(await submitSchedule.isDisabled(),'Conflicting assignment requires acknowledgement');
  await composer.getByText('ตรวจสอบงานอื่นและวันลาแล้ว ยืนยันมอบหมาย',{exact:true}).click();
  assert(await submitSchedule.isEnabled());
  await check(page,'.calendar-compose');
  await submitSchedule.click();
  await page.getByText('บันทึกกำหนดการทดลองแล้ว',{exact:true}).waitFor();
  const savedJob=page.locator('.calendar-event').filter({hasText:'QA direct calendar'});
  await savedJob.getByText('งานของคุณ',{exact:true}).waitFor();
  assert.equal(await savedJob.locator('.calendar-event__indicator').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(147, 51, 234)');
  assert(await page.locator('.calendar-day--today .calendar-day__marker').evaluateAll(els=>els.some(el=>getComputedStyle(el).backgroundColor==='rgb(147, 51, 234)')));
  console.log('PASS shared calendar creation '+engine+' '+viewport.width+'x'+viewport.height);
  // Management stays in this calendar; the retired preview URL opens it too.
  await savedJob.getByRole('button',{name:'แก้ไขกำหนดการ',exact:true}).click();
  const jobEditor=page.getByRole('dialog',{name:'แก้ไขกำหนดการ',exact:true});
  await jobEditor.getByLabel('ชื่องาน',{exact:false}).fill('QA edited schedule');
  await checkFields(page,'.eng-form-scroll',2);
  assert.equal(await jobEditor.getByRole('button',{name:'สีม่วง',exact:true}).getAttribute('aria-pressed'),'true');
  await jobEditor.getByRole('button',{name:'สีเขียว',exact:true}).click();
  await jobEditor.getByRole('button',{name:'บันทึกงาน',exact:true}).click();
  const editedJob=page.locator('.calendar-event').filter({hasText:'QA edited schedule'});
  await editedJob.waitFor();
  assert.equal(await editedJob.locator('.calendar-event__indicator').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(22, 163, 74)');
  await editedJob.getByRole('button',{name:'แก้ไขผู้รับผิดชอบ',exact:true}).click();
  const team=page.getByRole('dialog',{name:'แก้ไขผู้รับผิดชอบ',exact:true});
  await team.getByText('วิศวกร ตัวอย่าง',{exact:true}).click();
  await team.getByText('สมศักดิ์ ตัวอย่าง (ศักดิ์)',{exact:true}).click();
  await team.getByText('สมชาย ตัวอย่าง (ชาย)',{exact:true}).click();
  await team.getByRole('button',{name:'บันทึกผู้รับผิดชอบ',exact:true}).click();
  await page.getByText('บันทึกผู้รับผิดชอบเรียบร้อย',{exact:true}).waitFor();
  assert.equal(await editedJob.getByText('งานของคุณ',{exact:true}).count(),0);
  await editedJob.getByRole('button',{name:'แก้ไขกำหนดการ',exact:true}).click();
  await jobEditor.getByRole('button',{name:'ยกเลิกงาน',exact:true}).click();
  const confirmDelete=page.getByRole('dialog',{name:'ยืนยันลบกำหนดการ?',exact:true});
  await confirmDelete.waitFor();
  const confirmBox=await confirmDelete.boundingBox();
  assert(confirmBox&&Math.abs(confirmBox.y+confirmBox.height/2-viewport.height/2)<5,'Delete confirmation must be centered in viewport');
  await confirmDelete.getByRole('button',{name:'กลับไปแก้ไข',exact:true}).click();
  await confirmDelete.waitFor({state:'hidden'});
  await jobEditor.getByRole('button',{name:'ยกเลิกงาน',exact:true}).click();
  await confirmDelete.getByRole('button',{name:'ยืนยันยกเลิกงาน',exact:true}).click();
  await editedJob.waitFor({state:'detached'});
  await page.goto(base+'?engineer-preview=1');
  await page.getByRole('heading',{name:'ปฏิทินกำหนดการงาน'}).waitFor();
  assert.equal(await page.locator('.engineer-workspace').count(),0);
  console.log('PASS single calendar edit/team/cancel '+engine+' '+viewport.width+'x'+viewport.height);
  // Admin dates use the employee calendar visual language with quick month/year navigation.
  await page.goto(base+'?hr-preview=1&hr-sample=1&hr-page=employees');
  await page.getByRole('button',{name:'เพิ่มพนักงาน',exact:true}).click();
  const adminDateField=page.locator('.hr-edit-panel input[name=startDate]');
  const initialAdminDate=await adminDateField.inputValue();
  const adminDateTrigger=page.getByRole('button',{name:'วันที่เริ่มงาน',exact:true});
  await adminDateTrigger.click();
  const adminDatePicker=page.getByRole('dialog',{name:'เลือกวันที่',exact:true});
  await check(page,'.attendance-picker-sheet');
  assert(await adminDatePicker.locator('.attendance-holiday-day').count()>=28);
  assert.equal(await adminDatePicker.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)');
  assert((await adminDatePicker.evaluate(e=>getComputedStyle(e).fontFamily)).includes('Kanit'));
  await adminDatePicker.getByRole('button',{name:'เลือกเดือนและปี',exact:true}).click();
  await adminDatePicker.getByRole('button',{name:'เลือกปี',exact:true}).click();
  await adminDatePicker.getByRole('button',{name:'2024',exact:true}).click();
  await adminDatePicker.locator('.attendance-calendar-month-grid button').nth(1).click();
  await adminDatePicker.getByRole('button',{name:'29/02/2024',exact:true}).click();
  assert.equal(await adminDatePicker.getByRole('button',{name:'29/02/2024',exact:true}).getAttribute('aria-pressed'),'true');
  await adminDatePicker.getByRole('button',{name:'ยืนยัน',exact:true}).click();
  await adminDatePicker.waitFor({state:'hidden'});
  assert.equal(await adminDateField.inputValue(),'2024-02-29');
  await adminDateTrigger.click();
  await adminDatePicker.getByRole('button',{name:'01/02/2024',exact:true}).click();
  await adminDatePicker.getByRole('button',{name:'ยกเลิก',exact:true}).click();
  await adminDatePicker.waitFor({state:'hidden'});
  assert.equal(await adminDateField.inputValue(),'2024-02-29');
  assert.notEqual(initialAdminDate,'');
  console.log('PASS admin calendar date navigation '+engine+' '+viewport.width);
  // Multi-role list layout and protected accounts, without Firebase.
  await page.goto(base+'?hr-preview=1&hr-sample=1&hr-role-sample=1&hr-page=employees');
  const rolePanel=page.getByRole('region',{name:'จัดการสิทธิ์'});
  const roleRow=page.locator('.hr-employee-directory-row');
  await roleRow.filter({hasText:'DEMO01'}).click();
  await rolePanel.waitFor();
  for(const role of ['employee','engineer','admin']){
   const row=rolePanel.locator('[data-role='+role+']');
   const geometry=await row.evaluate(el=>{const i=el.querySelector('input').getBoundingClientRect(),t=el.querySelector('.hr-role-option__text').getBoundingClientRect();return {left:i.right<=t.left,aligned:Math.abs(i.y+i.height/2-t.y-t.height/2)<3,display:getComputedStyle(el).display};});
   assert.equal(geometry.display,'grid');assert(geometry.left&&geometry.aligned,'Role checkbox must align left of text');
  }
  await rolePanel.getByRole('checkbox',{name:'Engineer',exact:true}).check();
  await rolePanel.getByRole('checkbox',{name:'Admin',exact:true}).check();
  await rolePanel.getByRole('button',{name:'บันทึกสิทธิ์'}).click();
  await page.locator('.hr-message').filter({hasText:'บันทึกสิทธิ์ทดลองแล้ว · ไม่ได้แก้ข้อมูลจริง'}).waitFor();
  assert(await rolePanel.getByRole('checkbox',{name:'Admin',exact:true}).isChecked());
  await page.getByRole('button',{name:'กลับรายชื่อ',exact:true}).click();
  await roleRow.filter({hasText:'DEMO03'}).click();
  await rolePanel.getByText(/บัญชี Dev มีสิทธิ์ครบทุกระบบ/).waitFor();
  assert.equal(await rolePanel.getByRole('checkbox').count(),4);
  assert(await rolePanel.getByRole('checkbox',{name:'Dev',exact:true}).isDisabled());
  await page.goto(base+'?hr-preview=1&hr-sample=1&hr-role-sample=1&hr-page=employees&hr-role=admin');
  await roleRow.filter({hasText:'DEMO04'}).click();
  await rolePanel.getByText(/เฉพาะ Dev เท่านั้นที่จัดการสิทธิ์ได้/).waitFor();
  assert(await rolePanel.getByRole('checkbox',{name:'Engineer',exact:true}).isDisabled());
  console.log('PASS role rows and protected accounts '+engine+' '+viewport.width+'x'+viewport.height);
  // Read-only avatar sync: same revision does not download again; replacing and deleting
  // the employee's image updates the existing admin component without navigation.
  await page.goto(base+'tests/ui-harness.html?avatar-sync=1');
  const avatar=page.locator('.hr-employee-avatar').first();
  await avatar.locator('img').waitFor();
  const firstAvatar=await avatar.locator('img').getAttribute('src');
  await page.getByRole('button',{name:'toggle second avatar',exact:true}).click();
  await page.locator('.qa-second-avatar img').waitFor();
  assert.equal(await page.locator('#qa-avatar-reads').textContent(),'1');
  await page.getByRole('button',{name:'toggle second avatar',exact:true}).click();
  await page.getByRole('button',{name:'refresh avatar',exact:true}).click();
  await page.waitForFunction(()=>Number(document.querySelector('#qa-avatar-checks').textContent)>=2);
  assert.equal(await page.locator('#qa-avatar-reads').textContent(),'1');
  await page.getByRole('button',{name:'change avatar',exact:true}).click();
  await page.waitForFunction(old=>{const img=document.querySelector('.hr-employee-avatar img');return img&&img.src!==old&&img.complete&&img.naturalWidth>0;},firstAvatar);
  assert.equal(await page.locator('#qa-avatar-reads').textContent(),'2');
  await page.getByRole('button',{name:'delete avatar',exact:true}).click();
  await page.locator('.hr-employee-avatar[data-photo-state=missing]').waitFor();
  assert.equal(await avatar.locator('img').count(),0);
  await page.goto(base+'tests/ui-harness.html');
  await page.getByRole('button',{name:'เปลี่ยนรูปโปรไฟล์'}).waitFor();
  assert.equal(await page.locator('input[type=file][aria-label="เลือกรูปโปรไฟล์"]').count(),1);
  assert.equal(await page.getByRole('button',{name:'ล้างข้อมูลทุกคน'}).count(),0);
  await page.getByRole('button',{name:'ตั้งค่า',exact:false}).click();
  await page.getByRole('heading',{name:'ตั้งค่า',exact:true}).waitFor();
  await page.getByRole('button',{name:'กลับโปรไฟล์'}).click();
  await page.getByRole('heading',{name:'โปรไฟล์',exact:true}).waitFor();
  await page.getByRole('button',{name:'ตั้งค่า',exact:false}).click();
  // Active Dev can request Admin access without losing the existing tools.
  const adminEntry=page.getByRole('button',{name:'เข้าหน้าแอดมิน',exact:false});
  assert(await adminEntry.isVisible());
  await check(page,'.profile-dev__list');
  await adminEntry.click();
  assert.equal(await page.locator('#qa-admin-open').textContent(),'true');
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
  for(const role of ['employee','inactive-dev']){
    await page.goto(base+'tests/ui-harness.html?role='+role);
    await page.getByRole('button',{name:'ตั้งค่า',exact:false}).click();
    assert.equal(await page.getByRole('button',{name:'เข้าหน้าแอดมิน',exact:false}).count(),0);
  }

  for(const mode of ['', '&light=1']){
    await page.goto(base+'tests/ui-harness.html?success=1'+mode);
    await check(page,'.app-dialog--success');
    assert.equal(await page.locator('#dialog-title').innerText(),'เลิกงานสำเร็จ');
    assert.equal(await page.locator('.punch-success__receipt time').innerText(),'17:12 น.');
    await check(page,'.punch-success__mark');await check(page,'.app-dialog--success .dialog-primary');
  }
  await page.goto(base+'tests/ui-harness.html?form=1');
  await focusCheck(page,'#qa-name');
  await checkFields(page,'.live-fields');
  const invalid=await focusCheck(page,'#qa-invalid');assert.equal(invalid.border,'rgb(180, 35, 24)');
  assert(await page.locator('#qa-disabled').isDisabled());
  await page.getByRole('button',{name:'ประเภทพื้นที่'}).click();
  await check(page,'.attendance-picker-sheet');
  await page.getByRole('button',{name:'สำนักงาน',exact:true}).click();
  await page.locator('.attendance-picker-sheet').waitFor({state:'hidden'});
  assert((await page.getByRole('button',{name:'ประเภทพื้นที่'}).innerText()).includes('สำนักงาน'));
  await page.getByRole('button',{name:'วันที่เริ่มงาน'}).click();
  await check(page,'.attendance-picker-sheet');
  await checkFields(page,'.attendance-date-parts');
  await page.locator('.attendance-date-dropdown').first().click();
  await check(page,'.attendance-date-options');
  await page.locator('.attendance-date-actions button').first().click();
  await page.locator('.attendance-picker-sheet').waitFor({state:'hidden'});
  await page.goto(base+'tests/ui-harness.html?sites=1');
  await check(page,'.dev-sites-sheet .hr-employee-account');
  const colors=await page.locator('.dev-sites-sheet .hr-employee-account').evaluate(e=>({background:getComputedStyle(e).backgroundColor,text:getComputedStyle(e.querySelector('strong')).color}));
  assert.equal(colors.background,'rgb(32, 59, 85)');assert.equal(colors.text,'rgb(240, 246, 255)');
  const editColors=await page.locator('.dev-site-edit').evaluate(e=>({background:getComputedStyle(e).backgroundColor,text:getComputedStyle(e).color}));
  assert.equal(editColors.background,'rgb(41, 69, 95)');assert.equal(editColors.text,'rgb(176, 201, 255)');
  await page.locator('.dev-site-edit').click();await focusCheck(page,'.dev-site-panel input[name=name]');
  await checkFields(page,'.dev-site-panel');
  assert.equal(await page.locator('.dev-site-panel input[name=name]').inputValue(),'ศูนย์ทดสอบจุดตอกบัตรที่มีชื่อสถานที่ยาว');
  await page.locator('.dev-site-panel__back').click();
  // No Firebase actions are submitted by the fixture.
  await page.clock.setFixedTime(new Date('2026-12-08T16:38:00Z'));
  await page.goto(base+'?employee-preview=1');
  await page.locator('.app-shell[data-period=night][data-view=home]').waitFor({state:'visible'});
  assert.equal(await page.locator('meta[name=theme-color]').getAttribute('content'),'#0e233b');
  assert.equal(await page.locator('html').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(14, 35, 59)');

  await page.locator('.v1-main-action').waitFor({state:'visible'});
  await page.locator('.v1-main-action').click();
  await check(page,'.app-dialog');await page.locator('.app-dialog .dialog-primary').click();
  await page.getByRole('button',{name:'ปฏิทิน',exact:true}).click();await check(page,'.calendar-popup');
  await page.locator('.calendar-close').click();await page.locator('.calendar-popup').waitFor({state:'hidden'});
  await page.locator('.header-icon--history').click();await check(page,'.history-page');
  const timeRows=page.locator('.history-timecard__row--entry');
  assert.equal(await timeRows.first().locator('.history-timecard__date strong').innerText(),'25/11');
  assert.equal(await timeRows.last().locator('.history-timecard__date strong').innerText(),'24/12');
  assert.equal(await timeRows.count(),30);
  await page.getByRole('button',{name:'เดือนถัดไป'}).click();
  assert.equal(await timeRows.first().locator('.history-timecard__date strong').innerText(),'25/12');
  assert.equal(await timeRows.last().locator('.history-timecard__date strong').innerText(),'24/01');
  assert.equal(await timeRows.count(),31);
  await page.getByRole('button',{name:'เดือนก่อนหน้า'}).click();
  await page.locator('.history-timecard__row--entry').first().click();await check(page,'.history-popup');
  assert.equal(await page.locator('.history-edit-preview').count(),0);
  assert.equal(await page.locator('.history-timecard__stamp svg').count(),0);
  assert.equal(await page.locator('.history-popup input').count(),0);
  await page.locator('.history-popup__done').click();await page.locator('.history-popup').waitFor({state:'hidden'});
  // A missing checkout is read-only, including the sandbox employee preview.
  await page.goto(base+'tests/ui-harness.html?overnight=1');
  await page.locator('.history-popup__times').waitFor();
  assert.equal(await page.getByRole('button',{name:'กรอกเวลาออก',exact:false}).count(),0);
  assert.equal(await page.locator('.history-popup input').count(),0);
  assert((await page.locator('.history-popup__times').innerText()).includes('—'));
  await page.goto(base+'?employee-preview=1');

  await page.getByRole('button',{name:'การลา',exact:true}).click();await check(page,'.leave-page');
  await page.locator('.leave-new-request').click();await check(page,'.leave-modal');
  await focusCheck(page,'.leave-simple-reason');
  await checkFields(page,'.leave-modal');
  // Verify the leave-only attachment limit without writing to Firebase.
  if(viewport.width===390){
    const input=page.getByLabel('เลือกเอกสารประกอบ');
    const limit=10*1024*1024;
    assert.equal(await page.locator('.leave-simple-file-hint').innerText(),'รองรับ JPG, PNG, PDF ขนาดไม่เกิน 10 MB');
    await input.setInputFiles({name:'at-limit.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(limit)});
    await page.getByText('at-limit.pdf',{exact:true}).waitFor();
    await input.setInputFiles({name:'over-limit.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(limit+1)});
    await page.getByText('ไฟล์ต้องมีขนาดไม่เกิน 10 MB และไม่เป็นไฟล์ว่าง',{exact:true}).waitFor();
    assert.equal(await input.inputValue(),'');
    await input.setInputFiles({name:'valid.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(3*1024*1024)});
    await page.getByText('valid.pdf',{exact:true}).waitFor();
    await page.getByRole('button',{name:'ลบไฟล์ที่เลือก'}).click();
  }
  await page.getByRole('button',{name:'เลือกประเภทการลา',exact:true}).click();await check(page,'.leave-type-sheet');
  await page.locator('.leave-type-option').first().click();await page.locator('.leave-type-sheet').waitFor({state:'hidden'});
  assert.equal(await page.locator('.leave-simple-date').count(),1);
  await page.getByRole('button',{name:'เลือกวันที่ลา',exact:true}).click();await check(page,'.leave-picker');
  const days=page.locator('.leave-picker__day:not(:disabled)');
  assert(await days.count()>0);
  await days.first().click();
  await page.locator('.leave-picker__apply').click();
  await page.locator('.leave-picker').waitFor({state:'hidden'});
  const dateField=page.locator('.leave-simple-date');
  assert(!(await dateField.innerText()).includes('เลือกวันที่ลา'));
  await dateField.click();await check(page,'.leave-picker');
  await page.locator('.leave-picker__close').click();await page.locator('.leave-picker').waitFor({state:'hidden'});
  // Admin leave management uses the real panel with synthetic requests only.
  // Manual punches keep their original row layout; only the text is colored.
  await page.goto(base+'?hr-preview=1&hr-sample=1');
  await check(page,'.daily-list');
  assert.equal(await page.locator('.daily-review-queue').count(),0);
  assert.equal(await page.locator('.daily-summary button[data-kind=manual]').count(),0);
  assert.equal(await page.locator('.daily-manual').count(),0);
  await page.locator('.hr-mobile-tabs:visible,.hr-sidebar:visible').getByRole('button',{name:'รายงาน',exact:true}).click();
  await page.locator('.company-open').first().click();
  const timecard=page.locator('.hr-report-timecard--live');
  await timecard.waitFor({state:'visible'});
  assert.equal(await timecard.locator('tbody tr').count(),30);
  assert((await timecard.locator('tbody tr').first().innerText()).includes('25/11/2026'));
  assert((await timecard.locator('tbody tr').last().innerText()).includes('24/12/2026'));
  assert.equal(await page.locator('.hr-day-details').count(),0);
  assert.equal(await page.locator('.attendance-picker-sheet').count(),0);
  assert((await page.locator('.hr-report-breadcrumb').innerText()).includes('เดือน 12'));
  const manualRow=timecard.locator('tbody tr').filter({has:page.locator('.hr-manual-text')});
  assert((await manualRow.innerText()).includes('08:00 *'));
  assert((await manualRow.innerText()).includes('21:00'));
  assert((await manualRow.innerText()).includes('2 ชม.'));
  const manualTime=manualRow.locator('.hr-manual-text').first();
  assert.equal(await manualTime.evaluate(e=>getComputedStyle(e).color),'rgb(118, 83, 181)');
  await manualRow.locator('td').first().getByRole('button').click();
  const dayDetails=page.locator('.hr-day-details');
  await dayDetails.waitFor({state:'visible'});
  assert((await dayDetails.innerText()).includes('08:00 *'));
  assert.equal(await dayDetails.getByRole('button',{name:'ยืนยันเวลาที่กรอกเอง'}).count(),0);
  // Isolated preview: correction changes only the selected time, records the
  // reason and previous pair, and clears the manual review action.
  await dayDetails.getByRole('button',{name:'แก้ไขเวลาเข้า–ออก'}).click();
  await dayDetails.getByLabel('เวลาเข้าใหม่').fill('0830');
  assert.equal(await dayDetails.getByLabel('เวลาเข้าใหม่').inputValue(),'08:30');
  await checkFields(page,'.hr-correction-form',2);
  await dayDetails.getByLabel('เหตุผลการแก้ไข').fill('เวลาทดลอง');
  await dayDetails.getByRole('button',{name:'บันทึกเวลา',exact:true}).click();
  await dayDetails.getByText('บันทึกตัวอย่างแล้ว · ไม่ได้เขียนข้อมูลจริง',{exact:true}).waitFor();
  assert((await dayDetails.innerText()).includes('08:30 *'));
  assert.equal(await dayDetails.getByRole('button',{name:'ยืนยันเวลาที่กรอกเอง'}).count(),0);
  await dayDetails.locator('.hr-correction-history summary').click();
  assert((await dayDetails.locator('.hr-correction-history').innerText()).includes('เวลาทดลอง'));
  assert((await dayDetails.locator('.hr-correction-history').innerText()).includes('08:00'));
  // The 25th belongs to the next month's cycle without opening a picker.
  await page.clock.setFixedTime(new Date('2026-12-26T03:00:00Z'));
  await page.goto(base+'?hr-preview=1&hr-sample=1');
  await page.locator('.daily-row').first().click();
  await page.locator('.daily-report').first().click();
  await page.locator('.hr-report-timecard--live tbody tr').first().waitFor();
  assert.equal(await page.locator('.hr-report-timecard--live tbody tr').count(),31);
  assert((await page.locator('.hr-report-timecard--live tbody tr').first().innerText()).includes('25/12/2026'));
  assert((await page.locator('.hr-report-timecard--live tbody tr').last().innerText()).includes('24/01/2027'));
  assert((await page.locator('.hr-report-breadcrumb').innerText()).includes('เดือน 1'));
  assert.equal(await page.locator('.hr-day-details').count(),0);
  await page.clock.setFixedTime(new Date('2026-12-08T16:38:00Z'));
  // Sites have their own admin destination; only Dev can mutate them.
  await page.goto(base+'?hr-preview=1&hr-page=sites');
  await check(page,'.hr-sites-page');
  await page.getByRole('button',{name:'เพิ่มพื้นที่',exact:true}).click();
  await page.locator('.hr-sites-page input[name=name]').fill('ไซต์ทดสอบ');
  await page.getByRole('button',{name:'ใช้ตำแหน่งปัจจุบัน',exact:true}).click();
  await page.getByRole('button',{name:'บันทึกจุดตอกบัตร',exact:true}).click();
  const added=page.locator('.hr-sites-page .hr-employee-account').filter({hasText:'ไซต์ทดสอบ'});
  await added.getByRole('button',{name:'แก้ไข',exact:true}).click();
  await page.locator('.hr-sites-page input[name=name]').fill('ไซต์แก้ไข');
  await page.getByRole('button',{name:'บันทึกการแก้ไข',exact:true}).click();
  await page.locator('.hr-sites-page .hr-employee-account').filter({hasText:'ไซต์แก้ไข'}).waitFor();
  await page.goto(base+'?hr-preview=1&hr-page=sites&hr-role=admin');
  assert.equal(await page.getByRole('button',{name:'เพิ่มพื้นที่',exact:true}).count(),0);
  assert.equal(await page.locator('.hr-sites-page .dev-site-edit').count(),0);
  // Compact employee directory: reserved avatar, no email until opening detail.
  await page.goto(base+'?hr-preview=1&hr-sample=1');
  await page.locator('.hr-mobile-tabs:visible,.hr-sidebar:visible').getByRole('button',{name:'พนักงาน',exact:true}).click();
  await check(page,'.hr-employee-directory-list');
  const employeeRows=page.locator('.hr-employee-directory-row');
  assert.equal(await employeeRows.count(),2);
  assert.equal(await employeeRows.locator('.hr-employee-avatar').count(),2);
  assert((await employeeRows.first().innerText()).includes('DEMO01'));
  assert(!(await employeeRows.first().innerText()).includes('@'));
  const rowBox=await employeeRows.first().boundingBox();
  assert(rowBox&&rowBox.height<=120,'Employee row must be compact');
  await employeeRows.first().click();
  await check(page,'.hr-employee-detail');
  assert.equal(await page.locator('.hr-employee-directory-list').count(),0);
  assert((await page.locator('.hr-employee-detail').innerText()).includes('demo01@example.invalid'));
  assert.equal(await page.locator('.hr-employee-detail .hr-employee-avatar').count(),1);
  await page.getByRole('button',{name:'กลับรายชื่อ',exact:true}).click();
  await check(page,'.hr-employee-directory-list');
  // All-employee report is the default Reports view in sample mode.
  await page.goto(base+'?hr-preview=1&hr-sample=1');
  await page.locator('.hr-mobile-tabs:visible,.hr-sidebar:visible').getByRole('button',{name:'รายงาน',exact:true}).click();
  await check(page,'.company-report');
  if(viewport.width<=640){
    const heading=page.locator('.company-heading');
    assert(await heading.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert(await heading.locator('h3').evaluate(el=>el.offsetHeight<65),'Report heading must not wrap vertically');
    assert(await heading.evaluate(el=>el.querySelector('button').getBoundingClientRect().top>=el.querySelector('p').getBoundingClientRect().bottom));
  }
  assert.equal(await page.locator('.company-person').count(),2);
  // Month arrows must fit their grid tracks, with separate hit targets.
  const periodControls=await page.locator('.company-period').evaluate(el=>Array.from(el.querySelectorAll('button')).map(button=>{const r=button.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};}));
  assert.equal(periodControls.length,3);
  for(let i=1;i<periodControls.length;i++){
    assert(periodControls[i].left-periodControls[i-1].right>=9,'Month controls need a visible gap');
    assert(Math.abs(periodControls[i].top-periodControls[0].top)<=1,'Month controls align vertically');
    assert(Math.abs(periodControls[i].bottom-periodControls[0].bottom)<=1,'Month controls have equal heights');
  }

  // Monthly report selector is a calendar month grid, preserving the selected period on cancel.
  const reportCalendarTrigger=page.getByRole('button',{name:'เลือกรอบเดือน',exact:true});
  const initialReportMonth=await reportCalendarTrigger.innerText();
  const selectedMonth=Number(initialReportMonth.slice(0,2))-1;
  await reportCalendarTrigger.click();
  const reportCalendar=page.getByRole('dialog',{name:'เลือกเดือน',exact:true});
  await check(page,'.attendance-picker-sheet');
  assert.equal(await reportCalendar.locator('.attendance-calendar-month-grid button').count(),12);
  const alternateMonth=(selectedMonth+1)%12;
  await reportCalendar.locator('.attendance-calendar-month-grid button').nth(alternateMonth).click();
  await reportCalendar.getByRole('button',{name:'ยกเลิก',exact:true}).click();
  await reportCalendar.waitFor({state:'hidden'});
  assert.equal(await reportCalendarTrigger.innerText(),initialReportMonth);
  await reportCalendarTrigger.click();
  await reportCalendar.locator('.attendance-calendar-month-grid button').nth(alternateMonth).click();
  await reportCalendar.getByRole('button',{name:'ยืนยัน',exact:true}).click();
  await reportCalendar.waitFor({state:'hidden'});
  assert.equal((await reportCalendarTrigger.innerText()).slice(0,2),String(alternateMonth+1).padStart(2,'0'));
  await reportCalendarTrigger.click();
  await reportCalendar.locator('.attendance-calendar-month-grid button').nth(selectedMonth).click();
  await reportCalendar.getByRole('button',{name:'ยืนยัน',exact:true}).click();
  await reportCalendar.waitFor({state:'hidden'});
  assert.equal(await reportCalendarTrigger.innerText(),initialReportMonth);

  const exportButton=page.getByRole('button',{name:'Export Excel',exact:true});
  assert(await exportButton.isVisible());
  assert.equal(await exportButton.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(33, 115, 70)');
  // Verify the actual downloaded workbook against the V1 print layout.
  if(engine==='chromium'&&viewport.width===1280){
    const downloadPromise=page.waitForEvent('download');
    await exportButton.click();
    const download=await downloadPromise;
    const ExcelJS=(await import('exceljs')).default;
    const book=new ExcelJS.Workbook();
    await book.xlsx.readFile(await download.path());
    assert.equal(book.worksheets.length,3);
    for(const worksheet of book.worksheets)assert((worksheet.views??[]).every(view=>view.state==='normal'||view.state===undefined),'Exported worksheets must scroll freely');
    const all=book.worksheets[0];
    assert.equal(all.name,'สรุปรวม');
    assert.deepEqual(all.getRow(3).values.slice(1),['รหัสพนักงาน','ชื่อ-นามสกุล','เข้างาน (วัน)','ขาด (วัน)','มาสาย (วัน)','OT วันธรรมดา','OT วันหยุด','OT รวม','การลา (วัน)','เวลาไม่ครบ (รายการ)']);
    assert.equal(all.getCell('A4').value,'DEMO01');
    assert.equal(all.getCell('A5').value,'DEMO02');
    for(const col of ['F','G','H'])assert.equal(all.getCell(col+'4').numFmt,'[h]" ชม. "mm" นาที"');
    assert.equal(all.getCell('F4').font.color.argb,'FF432600');assert.equal(all.getCell('G4').font.color.argb,'FFFFFFFF');
    assert.equal(all.getCell('F4').fill.fgColor.argb,'FFFFC107');assert.equal(all.getCell('G4').fill.fgColor.argb,'FF087F45');assert.equal(all.getCell('E3').fill.fgColor.argb,'FFC62828');
    const sheet=book.worksheets[1];
    assert.equal(sheet.getCell('A1').value,'S.TUNTIVIVAT ENGINEERING 2000 CO.,LTD.');
    assert.equal(sheet.getCell('A8').value,'วันที่');
    assert.equal(sheet.getCell('H8').value,'หมายเหตุ');
    assert.equal(sheet.pageSetup.orientation,'portrait');
    assert.equal(sheet.pageSetup.paperSize,9);
    assert.equal(book.worksheets[2].getCell('A8').value,'วันที่');
  }
  await page.locator('.company-detail-toggle').first().click();
  await check(page,'.company-details');
  assert((await page.locator('.company-details').innerText()).includes('OT วันหยุด'));
  assert.equal(await page.getByRole('button',{name:'อนุมัติเวลาทั้งหมด',exact:true}).count(),0);
  assert.equal(await page.locator('.company-bulk-review').count(),0);
  await page.locator('.company-open').first().click();
  await page.locator('.hr-report-timecard--live').waitFor();
  assert.equal(await page.locator('.hr-report-timecard--live tbody tr').count(),30);
  await page.getByRole('button',{name:'สรุปทุกคน',exact:true}).click();
  await check(page,'.company-report');
  await page.goto(base+'?hr-preview=1');
  await page.locator('.hr-header h1').waitFor();
  const touchNav=page.locator('.hr-mobile-tabs');
  const isTouchLayout=viewport.width<=1100;
  assert.equal(await touchNav.isVisible(),isTouchLayout);
  assert.equal(await page.locator('.hr-sidebar').isVisible(),!isTouchLayout);
  assert.equal(await page.getByRole('button',{name:'ตารางงาน',exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'จัดตารางงาน',exact:false}).count(),0);
  if(isTouchLayout){
    assert.equal(await touchNav.getByRole('button').count(),6);
    const navBox=await touchNav.boundingBox();
    assert(navBox&&Math.abs(navBox.y+navBox.height-viewport.height)<=1,'Admin bottom nav must sit at the bottom');
    assert.equal(await touchNav.evaluate(e=>getComputedStyle(e).position),'fixed');
    assert.equal(await touchNav.locator('button.active').evaluate(e=>getComputedStyle(e).color),'rgb(21, 71, 180)');
    for(const name of ['พนักงาน','วันหยุด','รายงาน','ภาพรวม']){
      await touchNav.getByRole('button',{name,exact:true}).click();
      assert.equal(await touchNav.getByRole('button',{name,exact:true}).getAttribute('aria-current'),'page');
      await check(page,'.hr-content-area');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
    if(viewport.width===390||viewport.width===768){
      // Real demo forms and timecard rows, without accessing any production data.
      await touchNav.getByRole('button',{name:'พนักงาน',exact:true}).click();
      await page.getByRole('button',{name:'เพิ่มพนักงาน',exact:true}).click();
      await checkFields(page,'.hr-edit-panel');
      for(const [field,value] of Object.entries({code:'QA012',googleEmail:'qa012@example.invalid',firstName:'ทดสอบ',lastName:'หน้าจอมือถือ',department:'สำนักงาน',position:'ธุรการ'})){
        await page.locator('.hr-edit-panel input[name='+field+']').fill(value);
      }
      await page.locator('.hr-edit-panel button[type=submit]').click();
      await page.locator('.hr-employee-detail').getByText('รหัส QA012',{exact:true}).waitFor();
      await page.getByRole('button',{name:'กลับรายชื่อ',exact:true}).click();
      await page.locator('.hr-employee-directory-row').filter({hasText:'QA012'}).waitFor();
      await touchNav.getByRole('button',{name:'รายงาน',exact:true}).click();
      await page.locator('.hr-year-months button').first().click();
      await page.locator('.hr-report-timecard tbody tr').first().waitFor();
      if(viewport.width<=700)assert.equal(await page.locator('.hr-report-timecard tbody tr').first().evaluate(e=>getComputedStyle(e).display),'grid');
      assert(await page.locator('.hr-report-timecard').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Timecard must fit the touch layout');
      await touchNav.getByRole('button',{name:'ภาพรวม',exact:true}).click();
    }
    await page.evaluate(()=>{window.scrollTo(0,document.documentElement.scrollHeight);});
    await page.waitForFunction(()=>document.querySelector('.hr-footer').getBoundingClientRect().bottom<=document.querySelector('.hr-mobile-tabs').getBoundingClientRect().top+1);
    assert(await page.locator('.hr-mobile-tabs button').evaluateAll(buttons=>buttons.every(b=>b.getBoundingClientRect().height>=44&&b.scrollWidth<=b.clientWidth+1)),'Touch tabs must fit and stay tappable');
  }
  await page.locator('nav:visible').getByRole('button',{name:'การลา',exact:true}).click();
  await check(page,'.hr-leave-panel');
  assert.equal(await page.locator('.hr-leave-empty strong').innerText(),'ไม่มีใบลารออนุมัติ');
  await page.goto(base+'tests/ui-harness.html?admin-leave=1');
  await check(page,'.hr-leave-panel');
  await check(page,'.hr-leave-toolbar');
  assert.equal(await page.locator('.hr-leave-search').evaluate(e=>getComputedStyle(e).flexDirection),'row');
  assert.equal(await page.locator('.hr-leave-request').count(),2);
  assert.equal(await page.locator('.hr-leave-request [aria-expanded=true]').count(),0);
  const search=page.getByRole('searchbox',{name:'ค้นหาพนักงานหรือประเภทการลา'});
  await search.fill('QA001');
  assert.equal(await page.locator('.hr-leave-request').count(),1);
  await search.fill('');
  const firstLeave=page.locator('.hr-leave-request').filter({hasText:'QA001'});
  await firstLeave.locator('.hr-leave-summary').click();
  await check(page,'.hr-leave-detail');
  assert.equal(await firstLeave.locator('.hr-leave-summary .hr-leave-status').evaluate(e=>getComputedStyle(e).color),'rgb(255, 255, 255)');
  assert.equal(await firstLeave.locator('.hr-leave-summary .hr-leave-status').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(161, 106, 0)');
  if(isTouchLayout){
    const sheet=page.getByRole('dialog',{name:'รายละเอียดใบลา'});
    assert(await sheet.evaluate(e=>e.matches(':modal')),'Touch leave details must be a real modal');
    assert(await page.locator('html').evaluate(e=>getComputedStyle(e).overflowY==='hidden'));
    assert.equal(await page.locator('.hr-leave-request .hr-leave-avatar').first().evaluate(e=>getComputedStyle(e).borderRadius),'50%');
    await sheet.getByRole('button',{name:'ปิดรายละเอียดใบลา'}).click();
    await sheet.waitFor({state:'hidden'});
    await firstLeave.locator('.hr-leave-summary').click();
    await sheet.waitFor();
    if(viewport.width===390){
      const handle=await sheet.locator('.hr-leave-sheet-handle').boundingBox();
      assert(handle);
      await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
      await page.mouse.down();
      await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2+140,{steps:8});
      await page.mouse.up();
      await sheet.waitFor({state:'hidden'});
      await firstLeave.locator('.hr-leave-summary').click();
      await sheet.waitFor();
    }
  } else {
    assert.equal(await page.locator('.hr-leave-detail-sheet').count(),0,'Desktop preserves the inline expansion');
    assert.equal(await firstLeave.evaluate(e=>getComputedStyle(e).borderLeftWidth),'0px');
    assert.equal(await firstLeave.evaluate(e=>getComputedStyle(e).borderBottomWidth),'1px');
    assert.equal(await firstLeave.locator('.hr-leave-status').evaluate(e=>getComputedStyle(e).color),'rgb(255, 255, 255)');
    assert.equal(await firstLeave.locator('.hr-leave-status').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(161, 106, 0)');
    assert.equal(await firstLeave.locator('.hr-leave-summary').evaluate(e=>getComputedStyle(e).boxShadow),'none');
  }
  assert.equal(await page.getByRole('button',{name:'Export Excel A5',exact:true}).evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(33, 115, 70)');
  await page.getByText('เหตุผลทดลองที่ต้องอ่านได้ครบทุกอุปกรณ์',{exact:true}).waitFor();
  await page.getByRole('button',{name:'ดูเอกสารแนบ',exact:true}).click();
  await check(page,'.hr-leave-image');
  assert((await page.getByRole('link',{name:'ดาวน์โหลด',exact:true}).getAttribute('href')).startsWith('blob:'));
  assert.equal(await page.getByRole('link',{name:'ดาวน์โหลด',exact:true}).getAttribute('download'),'test-medical-document-long-file-name.png');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
  assert(await page.locator('.hr-leave-panel').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await firstLeave.getByRole('button',{name:'อนุมัติ',exact:true}).click();
  const reviewDialog=page.getByRole('dialog',{name:'ยืนยันอนุมัติใบลา'});
  await reviewDialog.waitFor();
  assert(await reviewDialog.evaluate(e=>e.matches(':modal')));
  assert((await reviewDialog.innerText()).includes('สมชาย'));
  assert((await reviewDialog.innerText()).includes('18/12/2026'));
  await check(page,'.hr-leave-dialog');
  await reviewDialog.getByRole('button',{name:'ยกเลิก',exact:true}).click();
  await reviewDialog.waitFor({state:'hidden'});
  assert.equal(await page.locator('.hr-leave-request').count(),2);
  await firstLeave.getByRole('button',{name:'อนุมัติ',exact:true}).click();
  await reviewDialog.getByRole('button',{name:'ยืนยันอนุมัติ',exact:true}).click();
  await reviewDialog.getByText('บันทึกไม่สำเร็จ ทดลองใหม่',{exact:true}).waitFor();
  await reviewDialog.getByRole('button',{name:'ยืนยันอนุมัติ',exact:true}).click();
  await reviewDialog.waitFor({state:'hidden'});
  assert.equal(await page.locator('.hr-leave-request').count(),1);
  await page.locator('.hr-leave-request .hr-leave-summary').click();
  await page.locator('.hr-leave-request').getByRole('button',{name:'ไม่อนุมัติ',exact:true}).click();
  const rejectDialog=page.getByRole('dialog',{name:'ยืนยันไม่อนุมัติใบลา'});
  await rejectDialog.getByRole('button',{name:'ยืนยันไม่อนุมัติ',exact:true}).click();
  await rejectDialog.waitFor({state:'hidden'});
  await page.getByText('ไม่มีใบลารออนุมัติ',{exact:true}).waitFor();
  await page.locator('.hr-leave-filters [data-filter=approved]').click();
  assert.equal(await page.locator('.hr-leave-request').count(),2);
  await page.locator('.hr-leave-filters [data-filter=rejected]').click();
  assert.equal(await page.locator('.hr-leave-request').count(),2);
  await page.locator('.hr-leave-filters [data-filter=all]').click();
  assert.equal(await page.locator('.hr-leave-request').count(),4);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
  if(viewport.width===390 || viewport.width===768){
    // The admin must remain light after dark employee mode and OS dark preference.
    // The legacy preview query can no longer activate a dark admin theme.
    await page.clock.setFixedTime(new Date('2026-12-08T16:38:00Z'));
    await page.emulateMedia({colorScheme:'dark'});
    await page.goto(base+'?hr-preview=1&hr-page=leave&hr-sample=1&hr-theme=night');
    await page.locator('.hr-leave-panel').waitFor();
    const checkAdminLight=async()=>{
      assert.equal(await page.locator('.hr-page').getAttribute('data-hr-dark'),null);
      assert.equal(await page.locator('.hr-page').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(239, 239, 239)');
      assert.equal(await page.locator('html').evaluate(e=>getComputedStyle(e).colorScheme),'light');
      assert.equal(await page.locator('meta[name=theme-color]').getAttribute('content'),'#ffffff');
    };
    await checkAdminLight();
    assert.equal(await page.locator('.hr-leave-request').count(),2);
    await page.locator('.hr-leave-summary').first().click();
    const lightSheet=page.getByRole('dialog',{name:'รายละเอียดใบลา'});
    await lightSheet.waitFor();
    assert.equal(await lightSheet.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)');
    assert.equal(await lightSheet.evaluate(e=>getComputedStyle(e).color),'rgb(32, 36, 44)');
    await lightSheet.getByRole('button',{name:'ปิดรายละเอียดใบลา'}).click();
    await lightSheet.waitFor({state:'hidden'});
    for(const [name,tab] of [['ภาพรวม','overview'],['รายงาน','reports'],['พนักงาน','employees'],['วันหยุด','holidays'],['พื้นที่ตอกบัตร','sites'],['การลา','leave']]){
      await page.locator('.hr-mobile-tabs').getByRole('button',{name,exact:true}).click();
      await page.locator('.hr-page[data-hr-view="'+tab+'"]').waitFor();
      await checkAdminLight();
    }
    assert.equal(await page.locator('.hr-leave-panel').evaluate(e=>getComputedStyle(e).borderTopWidth),'0px');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.emulateMedia({colorScheme:'light'});
  }
  console.log('PASS admin leave review '+engine+' '+viewport.width+'x'+viewport.height);
  await page.goto(base+'tests/ui-harness.html?sandbox=1');
   const devBar=page.locator('.app-shell > .sandbox-bar');
   await devBar.waitFor({state:'visible'});
   const devBounds=await devBar.boundingBox();
   assert(devBounds&&devBounds.y>=(viewport.width<540?16:0)&&devBounds.x>=0&&devBounds.x+devBounds.width<=viewport.width+1,'Dev toolbar must clear status tint and fit viewport');
   assert(await devBar.getByRole('button',{name:'ออกจากโหมด'}).isVisible());
  await page.getByRole('button',{name:'ตัวควบคุม',exact:true}).click();
  const sandboxTime=page.locator('.sandbox-controls input.attendance-time');
  await sandboxTime.fill('2360');
  assert(await page.getByRole('button',{name:'ดูตัวอย่างหน้าจอ'}).isDisabled());
  await sandboxTime.fill('1715');
  assert.equal(await sandboxTime.inputValue(),'17:15');
  await checkFields(page,'.sandbox-controls',1);
  await page.getByRole('button',{name:'ดูตัวอย่างหน้าจอ'}).click();
  await page.locator('.v1-main-action').click();
  await page.getByRole('heading',{name:'เข้างานสำเร็จ'}).waitFor();
  assert.equal(await page.locator('.punch-success__receipt time').innerText(),'17:15 น.');
  await page.getByRole('button',{name:'เรียบร้อย'}).click();
  await page.locator('.v1-main-action').click();
  await page.getByRole('button',{name:'ยืนยันเลิกงาน'}).click();
  await page.getByRole('heading',{name:'เลิกงานสำเร็จ'}).waitFor();
  await page.getByRole('button',{name:'เรียบร้อย'}).click();
  assert((await page.locator('.v1-work-times').innerText()).includes('17:15'));
  await page.getByRole('button',{name:'ตัวควบคุม',exact:true}).click();
  await page.getByRole('button',{name:'ยังไม่มีข้อมูล',exact:true}).click();
  await page.getByRole('button',{name:'นอกพื้นที่',exact:true}).click();
  await page.getByRole('button',{name:'ดูตัวอย่างหน้าจอ'}).click();
  await page.locator('.v1-main-action').click();
  await page.getByRole('heading',{name:'ไม่สามารถบันทึกเวลาได้'}).waitFor();
  await page.getByRole('button',{name:'เข้าใจแล้ว'}).click();
  await page.getByRole('navigation',{name:'เมนูหลัก'}).getByRole('button',{name:'โปรไฟล์'}).click();
  await page.getByRole('button',{name:'ตั้งค่า',exact:false}).click();
  await page.getByRole('button',{name:'เปิดการแจ้งเตือน',exact:true}).click();
  await page.getByRole('button',{name:'ทดสอบการแจ้งเตือน'}).click();
  await page.getByText('จำลองการรับแจ้งเตือนสำเร็จ · ไม่ได้ส่ง Push จริง').waitFor();
  await page.getByRole('button',{name:'จัดการจุดตอกบัตรทดลอง',exact:false}).click();
  await page.getByRole('heading',{name:'จุดตอกบัตรทดลอง'}).waitFor();
  await page.locator('.dev-site-edit').click();
  await page.locator('.dev-site-panel input[name=name]').fill('พื้นที่จำลองใหม่');
  await page.getByRole('button',{name:'บันทึกการแก้ไข'}).click();
  await page.getByText('พื้นที่จำลองใหม่',{exact:true}).waitFor();
  await page.locator('.dev-sites-sheet__footer button').click();
  await page.locator('.dev-sites-sheet').waitFor({state:'hidden'});
  await context.close();
  // Foreground GPS attempts once even when WebKit cannot confirm permission.
  if(viewport.width===390){
    // Keep the original splash in place and simulate the app taking over the root theme.
    const splashContext=await browser.newContext({viewport});
    await splashContext.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    await splashContext.route('**/src/main.tsx*',route=>route.abort());
    const splashPage=await splashContext.newPage();
    await splashPage.clock.setFixedTime(new Date('2026-12-11T13:00:00Z'));
    await splashPage.goto(base);
    const splash=splashPage.locator('#startup-splash');
    assert.equal(await splash.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(14, 35, 59)');
    await splashPage.evaluate(()=>{delete document.documentElement.dataset.bootTheme;document.documentElement.dataset.period='night';document.documentElement.dataset.view='home';});
    assert.equal(await splash.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(14, 35, 59)','Night splash must remain dark after boot theme is cleared');
    assert.equal(await splash.locator('svg path').evaluate(e=>getComputedStyle(e).fill),'rgb(176, 201, 255)');
    await splashContext.close();
    const pushContext=await browser.newContext({viewport});
    await pushContext.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    const pushPage=await pushContext.newPage();
    await pushPage.goto(base+'tests/ui-harness.html?push=1');
    await pushPage.getByRole('button',{name:'test push'}).click();
    const emit=age=>pushPage.evaluate(age=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'attendance-push-received',tag:'test-'+(Date.now()-age),title:'Test',body:'Test',displayed:true}})),age);
    await emit(60000);
    assert.equal(await pushPage.locator('#qa-push').innerText(),'pending');
    await emit(0);
    await pushPage.locator('#qa-push').filter({hasText:'received'}).waitFor({timeout:2000});
    await pushPage.goto(base+'tests/ui-harness.html?push=1&new-year=1');
    await pushPage.getByRole('button',{name:'test push'}).click();
    await emit(0); // A regular test receipt is not a New Year confirmation.
    assert.equal(await pushPage.locator('#qa-push').innerText(),'pending');
    await pushPage.evaluate(()=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'attendance-push-received',tag:'new-year-2027',title:'Test',body:'Test',displayed:true}})));
    assert.equal(await pushPage.locator('#qa-push').innerText(),'pending');
    await pushPage.evaluate(()=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'attendance-push-received',tag:'test-new-year-'+Date.now(),title:'Test',body:'Test',displayed:true}})));
    await pushPage.locator('#qa-push').filter({hasText:'received'}).waitFor({timeout:2000});
    await pushContext.close();
    console.log('PASS PUSH early local receipt '+engine);
    for(const permission of ['granted','prompt','unknown','denied']){
      const gpsContext=await browser.newContext({viewport});
      await gpsContext.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
      await gpsContext.addInitScript(({permission})=>{
        window.qaWatchCalls=0;window.qaWatchOptions=[];
        Object.defineProperty(navigator,'permissions',{configurable:true,value:permission==='unknown'?undefined:{query:async()=>({state:permission})}});
        Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
          watchPosition(ok,_error,options){const id=++window.qaWatchCalls;window.qaWatchOptions.push(options);setTimeout(()=>ok({coords:{latitude:13.7+id/1000,longitude:100.5,accuracy:10},timestamp:Date.now()}),0);return id;},
          clearWatch(){}
        }});
      },{permission});
      const gpsPage=await gpsContext.newPage();
      await gpsPage.goto(base+'tests/ui-harness.html?gps=1');
      const output=gpsPage.locator('#qa-gps');
      if(permission==='denied'){
        await output.filter({hasText:'กรุณาอนุญาต GPS'}).waitFor();
        assert.equal(await gpsPage.evaluate(()=>window.qaWatchCalls),0);
      }else{
        await output.filter({hasText:'ready'}).waitFor();
        assert.equal(await gpsPage.evaluate(()=>window.qaWatchCalls),1);
        await gpsPage.evaluate(()=>{window.dispatchEvent(new Event('pagehide'));window.dispatchEvent(new Event('pageshow'));});
        if(permission==='granted'){
          await gpsPage.waitForFunction(()=>window.qaWatchCalls===2);
          await output.filter({hasText:'ready'}).waitFor();
          // Simulate a suspended webview which resumes without visibilitychange.
          await gpsPage.evaluate(()=>{const realNow=Date.now;Date.now=()=>realNow()+3600000;window.dispatchEvent(new Event('focus'));});
          await gpsPage.waitForFunction(()=>window.qaWatchCalls===3);
          await output.filter({hasText:'ready'}).waitFor();
          await gpsPage.evaluate(()=>window.dispatchEvent(new Event('focus')));
          assert.equal(await gpsPage.evaluate(()=>window.qaWatchCalls),3);
          // A short app switch which only sends blur/focus must also refresh.
          await gpsPage.evaluate(()=>{window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'));});
          await gpsPage.waitForFunction(()=>window.qaWatchCalls===4);
          await output.filter({hasText:'ready'}).waitFor();
          assert(await gpsPage.evaluate(()=>window.qaWatchOptions.every(o=>o.maximumAge===0)),'Every foreground watch must request a fresh fix');
          await gpsPage.evaluate(()=>window.dispatchEvent(new Event('focus')));
          assert.equal(await gpsPage.evaluate(()=>window.qaWatchCalls),4);
        }else{
          // iOS may keep reporting prompt/unknown after a successful fix.
          // The next foreground entry must still attempt a new fix.
          await gpsPage.waitForFunction(()=>window.qaWatchCalls===2);
          await output.filter({hasText:'ready'}).waitFor();
          assert.equal(await gpsPage.locator('#qa-gps-lat').innerText(),'13.702');
          await gpsPage.evaluate(()=>window.dispatchEvent(new Event('focus')));
          assert.equal(await gpsPage.evaluate(()=>window.qaWatchCalls),2);
        }
        await gpsPage.getByRole('button',{name:'publish punch fix'}).click();
        assert.equal(await gpsPage.locator('#qa-gps-lat').innerText(),'13.999');
      }
      await gpsContext.close();
      console.log('PASS GPS '+engine+' '+permission);
    }
  }
  console.log('PASS '+engine+' '+viewport.width+'x'+viewport.height);
 }}finally{await browser.close();}
}

 // Additional iPad portrait/landscape sizes. Touch emulation enables the app
 // navigation at the large iPad size without changing desktop navigation.
 for(const [engine,launcher] of [['chromium',chromium],['webkit',webkit]]){
   const browser=await launcher.launch({headless:true});
   try{for(const viewport of [{width:1024,height:1366},{width:1366,height:1024}]){
     const context=await browser.newContext({viewport,hasTouch:true,isMobile:true,reducedMotion:'reduce',locale:'th-TH'});
     await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
     const page=await context.newPage();
     await page.goto(base+'?hr-preview=1');
     const nav=page.locator('.hr-mobile-tabs');
     await nav.waitFor({state:'visible'});
     assert.equal(await page.locator('.hr-sidebar').isVisible(),false);
     const bounds=await nav.boundingBox();
     assert(bounds&&Math.abs(bounds.y+bounds.height-viewport.height)<=1);
     await nav.getByRole('button',{name:'การลา',exact:true}).click();
     await check(page,'.hr-leave-panel');
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
     await context.close();
     console.log('PASS iPad admin app '+engine+' '+viewport.width+'x'+viewport.height);
   }}finally{await browser.close();}
 }
