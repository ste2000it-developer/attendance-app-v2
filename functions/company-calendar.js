"use strict";
const {createHash}=require("node:crypto");
const dayMs=86400000;
const validDate=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
const modes=["holiday","all-day"];
const validMode=m=>modes.includes(m);
const label=s=>/^(?:\[วันหยุด\]|\[holiday\]|วันหยุด|หยุด(?:งาน|บริษัท|ชดเชย|\s|$)|holiday\b)/iu.test(s.trim());
// All-day Google Calendar end dates are exclusive; clip events spanning New Year.
function collectHolidays(events,year,mode){
 if(!validMode(mode)||!/^20\d{2}$/.test(String(year)))throw new Error("Invalid calendar selection");
 const from=String(year)+"-01-01",through=String(year)+"-12-31",end=String(Number(year)+1)+"-01-01";
 const namesByDate=new Map();let ignoredTimed=0,ignoredOther=0,hidden=0;
 for(const event of events){
  if(event.status==="cancelled")continue;
  if(!event.start?.date||!event.end?.date){ignoredTimed++;continue;}
  const title=typeof event.summary==="string"?event.summary.trim():"";
  if(!title||event.visibility==="private"){hidden++;continue;}
  if(mode==="holiday"&&!label(title)){ignoredOther++;continue;}
  const a=event.start.date,b=event.end.date;
  if(!validDate(a)||!validDate(b)||b<=a)throw new Error("Invalid all-day date in calendar");
  const start=Math.max(Date.parse(a),Date.parse(from)),stop=Math.min(Date.parse(b),Date.parse(end));
  for(let ms=start;ms<stop;ms+=dayMs){
   const d=new Date(ms).toISOString().slice(0,10);
   if(!namesByDate.has(d))namesByDate.set(d,new Set());
   namesByDate.get(d).add(title.slice(0,160));
  }
 }
 const dates=[...namesByDate.keys()].sort();
 const names=Object.fromEntries(dates.map(d=>[d,[...namesByDate.get(d)].sort().join(" / ").slice(0,400)]));
 return {dates,names,coverageFrom:from,coverageTo:through,ignoredTimed,ignoredOther,hidden};
}
function fingerprint(value){return createHash("sha256").update(JSON.stringify(value)).digest("hex");}
function calendarContents(data){
 const dates=Array.isArray(data?.dates)?[...new Set(data.dates)].sort():[];
 return {dates,names:Object.fromEntries(dates.map(d=>[d,data?.names?.[d]??""])),source:data?.source??""};
}
function changes(previous,next){
 const a=calendarContents(previous),old=new Set(a.dates),fresh=new Set(next.dates);
 return {added:next.dates.filter(d=>!old.has(d)),removed:a.dates.filter(d=>!fresh.has(d)),renamed:next.dates.filter(d=>old.has(d)&&a.names[d]!==next.names[d])};
}
module.exports={collectHolidays,validMode,fingerprint,calendarContents,changes};
