export type DayLeave='full'|'morning'|'afternoon'|null;
export type DayPerson={id:string;code:string;name:string;nickname:string;jobs:{jobId:string|null;title:string}[];leave:DayLeave};
export type DayMember={jobId:string;employeeId:string;name:string;code:string;available:boolean};
export type DayOverview={people:DayPerson[];teams:DayMember[]};
export type PersonStatus='free'|'busy'|'leave';
export const LEAVE_LABEL:Record<Exclude<DayLeave,null>,string>={full:'ลาเต็มวัน',morning:'ลาช่วงเช้า',afternoon:'ลาช่วงบ่าย'};
export function personStatus(p:DayPerson):PersonStatus{return p.leave?'leave':p.jobs.length?'busy':'free';}
export function membersForDay(data:DayOverview,jobId:string){return data.teams.filter(t=>t.jobId===jobId);}
export function dayCounts(data:DayOverview,jobIds:string[]){
 const ids=new Set(jobIds),staffed=new Set(data.teams.filter(t=>ids.has(t.jobId)&&t.available).map(t=>t.jobId));
 return {jobs:ids.size,staffed:staffed.size,waiting:ids.size-staffed.size,free:data.people.filter(p=>personStatus(p)==='free').length,busy:data.people.filter(p=>personStatus(p)==='busy').length,leave:data.people.filter(p=>personStatus(p)==='leave').length};
}
