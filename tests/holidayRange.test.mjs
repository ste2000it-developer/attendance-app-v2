import test from 'node:test';
import assert from 'node:assert/strict';
import {holidayDateRange,applyHolidayRange} from '../src/domain/holidayRange.ts';
import {resolveCompanyHolidays} from '../functions/company-holidays.mjs';
import {isScheduledWorkday} from '../src/domain/attendanceRules.ts';

test('holiday range includes both endpoints, supports same day and leap day',()=>{
 assert.deepEqual(holidayDateRange('2026-12-29','2026-12-29'),['2026-12-29']);
 assert.deepEqual(holidayDateRange('2028-02-28','2028-03-01'),['2028-02-28','2028-02-29','2028-03-01']);
 assert.throws(()=>holidayDateRange('2026-12-31','2026-12-30'),/สิ้นสุด/);
 assert.throws(()=>holidayDateRange('2026-02-30','2026-03-01'),/ไม่ถูกต้อง/);
 assert.throws(()=>holidayDateRange('2026-12-30','2028-01-01',2026),/ปีที่เลือก/);
});

test('range crossing New Year is split by year and preserves existing holidays',()=>{
 const original={'2026':{'2026-12-05':'วันพ่อ','2026-12-31':'วันสิ้นปี'},'2027':{'2027-04-13':'สงกรานต์'}};
 const days=holidayDateRange('2026-12-30','2027-01-03',2026);
 assert.equal(days.length,5);
 const {drafts,added,updated}=applyHolidayRange(original,days,'  หยุดปีใหม่  ');
 assert.equal(added,4);assert.equal(updated,1);
 assert.deepEqual(drafts['2026'],{'2026-12-05':'วันพ่อ','2026-12-30':'หยุดปีใหม่','2026-12-31':'หยุดปีใหม่'});
 assert.deepEqual(drafts['2027'],{'2027-01-01':'หยุดปีใหม่','2027-01-02':'หยุดปีใหม่','2027-01-03':'หยุดปีใหม่','2027-04-13':'สงกรานต์'});
 assert.equal(original['2026']['2026-12-31'],'วันสิ้นปี');
 assert.equal(Object.keys(original['2027']).length,1);
 const resolved=resolveCompanyHolidays(Object.values(drafts).map(names=>({dates:Object.keys(names),names})));
 for(const pattern of ['office','field'])for(const day of days){
  assert.equal(resolved[pattern].get(day),'หยุดปีใหม่');
  assert.equal(isScheduledWorkday(day,pattern,new Set(resolved[pattern].keys())),false);
 }
 assert.deepEqual(applyHolidayRange(drafts,days,'หยุดปีใหม่'),{drafts,added:0,updated:0});
 assert.throws(()=>applyHolidayRange({'2026':{}},days,'ปีใหม่'),/ยังไม่ได้โหลด/);
 assert.throws(()=>applyHolidayRange(original,days,' '),/ระบุชื่อ/);
});

test('holiday edits merge independent of field order and retain concurrent unrelated changes',async()=>{
 const {mergeHolidayDraft}=await import('../src/domain/holidayRange.ts');
 const base={'2026-12-05':'วันพ่อ','2026-12-31':'วันสิ้นปี'};
 const target={'2026-12-05':'วันพ่อ','2026-12-29':'หยุดปีใหม่','2026-12-30':'หยุดปีใหม่','2026-12-31':'หยุดปีใหม่'};
 const latest={'2026-12-31':'วันสิ้นปี','2026-12-10':'วันรัฐธรรมนูญ','2026-12-05':'วันพ่อ'};
 assert.deepEqual(mergeHolidayDraft(base,target,latest),{...target,'2026-12-10':'วันรัฐธรรมนูญ'});
 assert.deepEqual(mergeHolidayDraft(base,target,{...latest,'2026-12-31':'หยุดปีใหม่'}),{...target,'2026-12-10':'วันรัฐธรรมนูญ'});
 assert.throws(()=>mergeHolidayDraft(base,target,{...latest,'2026-12-31':'หยุดพิเศษ'}),/31\/12\/2026/);
 assert.deepEqual(mergeHolidayDraft(base,{'2026-12-05':'วันพ่อ'},latest),{'2026-12-05':'วันพ่อ','2026-12-10':'วันรัฐธรรมนูญ'});
});
