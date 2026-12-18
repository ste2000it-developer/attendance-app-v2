import type {CalendarJob} from './jobCalendar';
// Bangkok dates have a fixed UTC+07:00 offset.
const JOB_DAY_MS=86400000;
const localIso=(ms:number)=>new Date(ms+7*3600000).toISOString();
const jobDate=(ms:number)=>localIso(ms).slice(0,10);
const jobTime=(ms:number)=>localIso(ms).slice(11,16);
const jobInstant=(date:string)=>Date.parse(date+'T00:00:00+07:00');
import type {Assignment} from '../liveAssignments';

export type WorkDetails={title:string;time:string;project:string;location:string;details:string;range:string};
const labelDate=(date:string)=>date.split('-').reverse().join('/');
/** Keep the entire company job description, not the 2,000-character
 * flattened assignment summary. Legacy manual assignments remain verbatim. */
export function todayWorkDetails(row:Assignment,job?:CalendarJob):WorkDetails{
 if(!job||job.id!==row.jobId)return {title:row.title,time:'',project:'',location:'',details:row.details,range:''};
 const day=jobInstant(row.date),end=day+JOB_DAY_MS;
 if(job.startsAt>=end||job.endsAt<=day)return {title:row.title,time:'',project:'',location:'',details:row.details,range:''};
 const startDate=jobDate(job.startsAt),endDate=jobDate(job.endsAt);
 return {
  title:job.title,
  time:jobTime(Math.max(day,job.startsAt))+' – '+(job.endsAt>=end?'24:00':jobTime(job.endsAt))+' น.',
  project:job.project,location:job.location,details:job.details,
  range:startDate!==endDate?labelDate(startDate)+' '+jobTime(job.startsAt)+' – '+labelDate(endDate)+' '+jobTime(job.endsAt):''
 };
}
