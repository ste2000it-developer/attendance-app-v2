// Bangkok calendar days (fixed UTC+07:00). A multi-day daytime job repeats
// the same hours on each date. Keep explicit overnight/continuous ranges
// (end clock <= start clock) and midnight endpoints compatible with old jobs.
const DAY=86400000,OFFSET=25200000;
const localMidnight=ms=>Math.floor((ms+OFFSET)/DAY)*DAY-OFFSET;
export function repeatsDaily(job){
 const first=localMidnight(job.startsAt),last=localMidnight(job.endsAt);
 return first<last&&job.endsAt-last>job.startsAt-first;
}
export function dailyJobWindow(job,date){
 const from=Date.parse(date+'T00:00:00+07:00'),until=from+DAY;
 const {startsAt,endsAt}=job;
 if(!Number.isFinite(from)||!Number.isFinite(startsAt)||!Number.isFinite(endsAt)||endsAt<=startsAt||startsAt>=until||endsAt<=from)return null;
 if(repeatsDaily(job))return {start:from+startsAt-localMidnight(startsAt),end:from+endsAt-localMidnight(endsAt)};
 return {start:Math.max(from,startsAt),end:Math.min(until,endsAt)};
}
export function dailyJobLabel(job,date){
 const window=dailyJobWindow(job,date);
 if(!window)return '';
 const clock=ms=>new Date(ms+OFFSET).toISOString().slice(11,16);
 return clock(window.start)+' – '+(window.end===Date.parse(date+'T00:00:00+07:00')+DAY?'24:00':clock(window.end));
}
export function jobsOverlapOnDate(a,b,date){
 const left=dailyJobWindow(a,date),right=dailyJobWindow(b,date);
 return !!left&&!!right&&left.start<right.end&&right.start<left.end;
}
