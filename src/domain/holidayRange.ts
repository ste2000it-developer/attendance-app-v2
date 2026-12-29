const millisecondsPerDay=86_400_000;
function holidayDate(value:string){
  const instant=Date.parse(value+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(instant)||new Date(instant).toISOString().slice(0,10)!==value)
    throw new Error('วันที่ไม่ถูกต้อง');
  return instant;
}

/** Inclusive civil-date range; keep the existing per-year calendar storage. */
export function holidayDateRange(start:string,end:string,firstYear=Number(start.slice(0,4))):string[]{
  const first=holidayDate(start),last=holidayDate(end);
  if(end<start)throw new Error('วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่มต้น');
  if(!Number.isInteger(firstYear)||start<firstYear+'-01-01'||end>(firstYear+1)+'-12-31'){
    throw new Error('กรุณาเลือกวันที่ภายในปีที่เลือกหรือปีถัดไป');
  }
  const days:string[]=[];
  for(let instant=first;instant<=last;instant+=millisecondsPerDay)days.push(new Date(instant).toISOString().slice(0,10));
  return days;
}

/** Apply all days with one name, preserving unrelated dates and annual keys. */
export function applyHolidayRange(drafts:Readonly<Record<string,Readonly<Record<string,string>>>>,days:readonly string[],title:string){
  const name=title.trim();
  if(!name||name.length>150)throw new Error('กรุณาระบุชื่อวันหยุดไม่เกิน 150 ตัวอักษร');
  const next:Record<string,Record<string,string>>={};
  for(const [year,dates] of Object.entries(drafts))next[year]={...dates};
  let added=0,updated=0;
  for(const date of days){
    const year=date.slice(0,4);
    if(!next[year])throw new Error('ยังไม่ได้โหลดปฏิทินของปี '+year);
    if(!Object.hasOwn(next[year],date))added++;
    else if(next[year][date]!==name)updated++;
    next[year][date]=name;
  }
  return {drafts:next,added,updated};
}

/** Three-way merge by civil date, not by Firestore map order or timestamps.
 * Never overwrite another admin's different edit to the same date. */
export function mergeHolidayDraft(
  baseline:Readonly<Record<string,string>>,
  desired:Readonly<Record<string,string>>,
  latest:Readonly<Record<string,string>>,
):Record<string,string>{
  const result={...latest};
  for(const date of new Set([...Object.keys(baseline),...Object.keys(desired)])){
    const before=baseline[date],after=desired[date],remote=latest[date];
    if(before===after)continue;
    if(remote!==before&&remote!==after)throw new Error('วันหยุด '+date.split('-').reverse().join('/')+' ถูกแก้ไขโดยผู้อื่น กรุณายกเลิกและเปิดแก้ไขใหม่');
    if(after===undefined)delete result[date];
    else result[date]=after;
  }
  return result;
}
