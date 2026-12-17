const test=require("node:test");
const assert=require("node:assert/strict");
const {collectHolidays,changes}=require("./company-calendar");
const event=(summary,start,end,extra={})=>({summary,start:{date:start},end:{date:end},...extra});
test("only marked all-day holidays; exclusive end, dedupe and ignored meetings",()=>{
 const result=collectHolidays([event("วันหยุดปีใหม่","2026-12-31","2027-01-03"),event("วันหยุดซ้ำ","2026-12-31","2027-01-01"),event("ประชุม","2026-12-05","2026-12-06"),{summary:"วันหยุด",start:{dateTime:"2026-12-06T09:00:00+07:00"},end:{dateTime:"2026-12-06T10:00:00+07:00"}},event("Holiday","2026-12-07","2026-12-08",{status:"cancelled"})],"2026","holiday");
 assert.deepEqual(result.dates,["2026-12-31"]);assert.equal(result.ignoredOther,1);assert.equal(result.ignoredTimed,1);
 assert.match(result.names["2026-12-31"],/วันหยุดปีใหม่/);
});
test("explicit all-day mode includes multi-day overlapping year correctly",()=>{
 const r=collectHolidays([event("ปีใหม่","2026-12-31","2027-01-03")],"2027","all-day");
 assert.deepEqual(r.dates,["2027-01-01","2027-01-02"]);
});
test("hidden event and removal are surfaced; no invented dates",()=>{
 const r=collectHolidays([event("","2026-12-05","2026-12-06"),event("วันหยุด","2026-12-07","2026-12-08")],"2026","holiday");
 assert.equal(r.hidden,1);assert.deepEqual(changes({dates:["2026-12-05"]},r).removed,["2026-12-05"]);
});
