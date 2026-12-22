import type {CalendarJob} from './jobCalendar';
import {dailyJobLabel,repeatsDaily} from '../../functions/job-time-windows.mjs';
// Bangkok dates have a fixed UTC+07:00 offset.
const localIso=(ms:number)=>new Date(ms+7*3600000).toISOString();
const jobDate=(ms:number)=>localIso(ms).slice(0,10);
const jobTime=(ms:number)=>localIso(ms).slice(11,16);
import type {Assignment} from '../liveAssignments';

export type WorkDetails={title:string;time:string;project:string;location:string;details:string;range:string};
const labelDate=(date:string)=>date.split('-').reverse().join('/');
/** Keep the entire company job description, not the 2,000-character
 * flattened assignment summary. Legacy manual assignments remain verbatim. */
export function todayWorkDetails(row:Assignment,job?:CalendarJob):WorkDetails{
 if(!job||job.id!==row.jobId)return {title:row.title,time:'',project:'',location:'',details:row.details,range:''};
 const time=dailyJobLabel(job,row.date);
 if(!time)return {title:row.title,time:'',project:'',location:'',details:row.details,range:''};
 const startDate=jobDate(job.startsAt),endDate=jobDate(job.endsAt);
 return {
  title:job.title,
  time:time+' น.',
  project:job.project,location:job.location,details:job.details,
  range:startDate!==endDate?(repeatsDaily(job)?labelDate(startDate)+' – '+labelDate(endDate)+' (ทุกวัน)':labelDate(startDate)+' '+jobTime(job.startsAt)+' – '+labelDate(endDate)+' '+jobTime(job.endsAt)):''
 };
}
