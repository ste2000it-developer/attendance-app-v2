import type { Workbook,Cell,Border } from 'exceljs';
import { collection,getDocsFromServer } from 'firebase/firestore';
import { db } from './liveAccount';
import { reportTotals,type Employee,type ReportRow,toThaiDate } from './domain/attendanceRules';
import { reportDate,reportTime } from './liveReports';

const BLUE='FF082F79',RED='FFAA1225',SOFT='FFF2F6FF',LINE='FFE2E8F0',INK='FF0F172A',MUTED='FF64748B',PURPLE='FF7653B5';
// Saturated, high-contrast category fills: amber uses dark text, green/red use white.
export const WORK_OT_COLOR='FF432600',HOLIDAY_OT_COLOR='FFFFFFFF',LATE_COLOR='FFFFFFFF';
export const WORK_OT_FILL='FFFFC107',HOLIDAY_OT_FILL='FF087F45',LATE_FILL='FFC62828';
const company='S.TUNTIVIVAT ENGINEERING 2000 CO.,LTD.';
const thin=(argb:string):Partial<Border>=>({style:'thin',color:{argb}});
const fill=(c:Cell,argb:string)=>{c.fill={type:'pattern',pattern:'solid',fgColor:{argb}};};
const font=(c:Cell,size:number,color=INK,bold=false)=>{c.font={name:'Segoe UI',size,bold,color:{argb:color}};};
const minutes=(n:number|null)=>n===null?'—':Math.floor(n/60)+' ชม.'+(n%60?' '+n%60+' นาที':'');
export async function exportSiteNames(preview=false):Promise<Map<string,string>>{
  if(preview)return new Map();
  try{const snap=await getDocsFromServer(collection(db,'workSites'));return new Map(snap.docs.flatMap(d=>typeof d.data().name==='string'?[[d.id,d.data().name] as [string,string]]:[]));}
  catch{return new Map();} // Do not invent a location if its name cannot be loaded.
}
function uniqueName(book:Workbook,base:string){
  const clean=base.replace(/[\\/*?:\[\]]/g,'').replace(/^'+|'+$/g,'').trim()||'Employee';
  let name=clean.slice(0,31),i=1;while(book.getWorksheet(name)){const suffix='-'+i++;name=clean.slice(0,31-suffix.length)+suffix;}return name;
}
export function addV1AttendanceSheet(book:Workbook,employee:Employee,rows:ReportRow[],siteNames:ReadonlyMap<string,string>,calendarComplete:boolean,preview=false,periodSuffix=''){
  const name=uniqueName(book,(employee.code||'')+'-'+employee.firstName+' '+employee.lastName+(periodSuffix?' '+periodSuffix:''));
  const sheet=book.addWorksheet(name,{views:[{state:'normal',showGridLines:false}]});
  sheet.properties.defaultRowHeight=23;
  sheet.pageSetup={paperSize:9,orientation:'portrait',fitToPage:true,fitToWidth:1,fitToHeight:1,horizontalCentered:true,verticalCentered:false,margins:{left:.3,right:.3,top:.4,bottom:.4,header:.15,footer:.15}};
  sheet.columns=[10,22,8,10,16,12,12,16].map(width=>({width}));
  for(const [i,value,size,color,bold,height] of [[1,company,16,BLUE,true,22],[2,(preview?'ตัวอย่าง · ':'')+'รายงานการเข้างาน',12,INK,true,18],[3,'ตั้งแต่วันที่ '+(rows.length?reportDate(rows[0].date)+' – '+reportDate(rows[rows.length-1].date):'—'),9,MUTED,false,16]] as const){
    sheet.mergeCells(i,1,i,8);const c=sheet.getCell(i,1);c.value=value;font(c,size,color,bold);c.alignment={vertical:'middle',horizontal:'left'};sheet.getRow(i).height=height;
  }
  for(let j=1;j<=8;j++)sheet.getCell(3,j).border={bottom:thin(RED)};
  sheet.getRow(4).height=7;
  sheet.mergeCells('B5:H5');
  const meta=[['A5','ชื่อพนักงาน'],['A6','รหัสพนักงาน'],['D6','แผนก'],['F6','ตำแหน่ง']];
  for(const [address,value] of meta){const c=sheet.getCell(address);c.value=value;font(c,8,MUTED);c.alignment={vertical:'middle',horizontal:'left'};}
  for(const [address,value] of [['B5',employee.firstName+' '+employee.lastName],['B6',employee.code||'—'],['E6',employee.department||'—'],['G6',employee.position||'—']]){
    const c=sheet.getCell(address);c.value=value;font(c,address==='B5'?15:10,address==='B5'?BLUE:INK,true);c.alignment={vertical:'middle',horizontal:'left',wrapText:address!=='B5'};
  }
  sheet.getRow(5).height=28;sheet.getRow(6).height=22;sheet.getRow(7).height=8;
  for(let j=1;j<=8;j++)sheet.getCell(6,j).border={bottom:thin(LINE)};
  ['วันที่','สถานะ','เข้างาน','เลิกงาน','เข้างานที่','ออกงานที่','OT','หมายเหตุ'].forEach((label,i)=>{const c=sheet.getCell(8,i+1);c.value=label;font(c,8,BLUE,true);fill(c,SOFT);c.border={top:thin(BLUE),bottom:thin(BLUE)};c.alignment={vertical:'middle',horizontal:'center'};});
  sheet.getRow(8).height=22;
  const themes:Record<string,[string,string]>={'สาย':[LATE_COLOR,LATE_FILL],'OT':[WORK_OT_COLOR,WORK_OT_FILL],'สาย + OT':[LATE_COLOR,LATE_FILL],'ลา':['FF475569','FFF7FAFC'],'วันหยุด':['FF6B7280','FFF8FAFC']};
  const location=(id:string|null|undefined)=>id?siteNames.get(id)??('รหัส: '+id):'—';
  rows.forEach((r,i)=>{
    const x=r.record;const late=(r.late??0)>0,ot=(r.ot??0)>0;
    const status=late&&ot?'สาย + OT':late?'สาย':ot?'OT':r.status;
    const notes=[r.leaveType,r.status!==status&&r.status!=='เข้างาน'?r.status:'',late?'สาย '+r.late+' นาที':'',x?.lateExemptionReason?'ยกเว้นสาย: '+x.lateExemptionReason:'',x?.manualIn||x?.manualOut?'กรอกเอง '+[x.manualIn?'เข้า':'',x.manualOut?'ออก':''].filter(Boolean).join('/')+(x.hrReviewed?' (ตรวจแล้ว)':' (รอตรวจ)'):'',x?.hrCorrectedIn||x?.hrCorrectedOut?'HR แก้ไข '+[x.hrCorrectedIn?'เข้า':'',x.hrCorrectedOut?'ออก':''].filter(Boolean).join('/')+' (พิกัดเดิม)':'',x?.checkOut&&toThaiDate(x.checkOut)!==r.date?'ออก '+reportDate(toThaiDate(x.checkOut)):''].filter(Boolean).join(' · ');
    const values=[reportDate(r.date),status,reportTime(x?.checkIn)+(x?.manualIn?' *':''),reportTime(x?.checkOut)+(x?.manualOut?' *':''),location(x?.checkInSiteId),location(x?.checkOutSiteId),r.ot===null?'—':r.ot?minutes(r.ot):'—',notes||'—'];
    const row=sheet.getRow(i+9);row.height=notes.length>38?32:20;
    values.forEach((value,j)=>{const c=row.getCell(j+1);c.value=value;font(c,8,j===2&&x?.manualIn||j===3&&x?.manualOut?PURPLE:INK);c.alignment={vertical:'middle',horizontal:'center',wrapText:true};c.border={top:thin(MUTED),bottom:thin(MUTED),left:thin(MUTED),right:thin(MUTED)};});
    const otColor=r.otKind==='holiday'?HOLIDAY_OT_COLOR:WORK_OT_COLOR;
    const otFill=r.otKind==='holiday'?HOLIDAY_OT_FILL:WORK_OT_FILL;
    const theme=status==='OT'?[otColor,otFill]:themes[status];const statusCell=row.getCell(2);font(statusCell,9,theme?.[0]??MUTED,!!theme);if(theme)fill(statusCell,theme[1]);
    // Only positive, verified daily OT is colored. Keep lateness and
    // manual-punch styling independent of the OT category.
    if(ot){font(row.getCell(7),8,otColor,true);fill(row.getCell(7),otFill);}
  });
  const t=reportTotals(rows),uncertain=!!t.unknown||!employee.startDate;
  const start=rows.length+11;
  sheet.mergeCells(start,6,start,8);const title=sheet.getCell(start,6);title.value='ผลรวม';font(title,13,'FFFFFFFF',true);fill(title,RED);title.alignment={horizontal:'center',vertical:'middle'};sheet.getRow(start).height=24;
  const totals=[['เข้างาน',employee.startDate?t.worked+' วัน':'—'],['ขาด',uncertain||!employee.active?'—':t.absent+' วัน'],['มาสาย',uncertain?'—':t.late+' วัน'],['OT วันธรรมดา',uncertain?'—':minutes(t.otWork)],['OT วันหยุด',uncertain?'—':minutes(t.otHoliday)],['OT รวม',uncertain?'—':minutes(t.ot)],['การลา',uncertain?'—':t.leave+' วัน'],['รอตรวจ',t.pending+' รายการ']];
  totals.forEach(([label,value],i)=>{const n=start+i+1;sheet.mergeCells(n,7,n,8);const a=sheet.getCell(n,6),b=sheet.getCell(n,7);a.value=label;b.value=value;const category=label==='OT วันธรรมดา'?'work':label==='OT วันหยุด'?'holiday':label==='มาสาย'?'late':null;const c=category==='late'?LATE_COLOR:category==='holiday'?HOLIDAY_OT_COLOR:WORK_OT_COLOR;const bg=category==='late'?LATE_FILL:category==='holiday'?HOLIDAY_OT_FILL:WORK_OT_FILL;font(a,10,category?c:BLUE,true);font(b,11,category?c:INK,true);fill(a,category?bg:SOFT);if(category)fill(b,bg);a.alignment={vertical:'middle',horizontal:'left',wrapText:true};b.alignment={vertical:'middle',horizontal:'left'};a.border={left:thin(RED),bottom:thin(i===totals.length-1?RED:LINE)};b.border={right:thin(RED),bottom:thin(i===totals.length-1?RED:LINE)};sheet.getRow(n).height=category==='work'||category==='holiday'?28:22;});
  const noteRow=start+totals.length+1;sheet.mergeCells(noteRow,1,noteRow,8);const note=sheet.getCell(noteRow,1);note.value=(calendarComplete?'':'ปฏิทินบริษัทยังไม่ครบ · ช่อง — คือไม่สามารถสรุปได้ / ไม่มีข้อมูล · ')+'* เวลาที่กรอกเอง · OT รวมเฉพาะเวลาที่ตรวจสอบได้ · ชื่อพื้นที่ตามข้อมูลปัจจุบัน';font(note,8,MUTED);note.alignment={vertical:'middle',wrapText:true};sheet.getRow(noteRow).height=24;sheet.pageSetup.printArea='A1:H'+noteRow;
  return sheet;
}
