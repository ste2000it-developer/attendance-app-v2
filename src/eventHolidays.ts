import {collection,query,where,type QuerySnapshot} from 'firebase/firestore';
import {db} from './liveAccount';
import {eventHolidays} from './domain/jobCalendar';

export const holidayJobs=()=>query(collection(db,'companyJobs'),where('holiday','==',true));
export function readHolidayJobs(snapshot:QuerySnapshot){
 return eventHolidays(snapshot.docs.map(doc=>{
  const job=doc.data();
  return {title:job.title,status:job.status,holiday:job.holiday,startsAt:job.startsAt.toMillis(),endsAt:job.endsAt.toMillis()};
 }));
}
