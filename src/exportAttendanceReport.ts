import {attendanceCycleMonth,type Employee,type LeaveRequest} from './domain/attendanceRules';
import { reportTotals, reportTime, reportDate, type ReportRow } from './liveReports';

export async function exportAttendanceReport(employee:Employee,period:string,rows:ReportRow[],leaves:LeaveRequest[],cycle:{from:string;through:string;rows:ReportRow[]}|undefined,calendarComplete:boolean){
  const ExcelJS=await import('exceljs');
  const book=new ExcelJS.Workbook();book.creator='Attendance App V2';
  const color=['FF197D78','FF326A94','FF76529B','FF9D6B36','FF427C56'][Array.from(employee.id).reduce((s,c)=>s+c.charCodeAt(0),0)%5];
  const setup=(name:string,headers:string[],widths:number[])=>{
    const sheet=book.addWorksheet(name,{views:[{state:'frozen',ySplit:3}]});
    sheet.columns=widths.map(width=>({width}));
    sheet.mergeCells(1,1,1,headers.length);sheet.getCell('A1').value=employee.code+' — '+employee.firstName+' '+employee.lastName+' | '+period+(rows.length?' | '+reportDate(rows[0].date)+' – '+reportDate(rows[rows.length-1].date):'');
    sheet.getCell('A1').font={bold:true,size:15,color:{argb:'FFFFFFFF'}};sheet.getCell('A1').fill={type:'pattern',pattern:'solid',fgColor:{argb:color}};sheet.getRow(1).height=26;
    sheet.mergeCells(2,1,2,headers.length);sheet.getCell('A2').value=calendarComplete?'ข้อมูลจากระบบ ณ เวลาส่งออก':'ข้อมูลบางส่วน · ยังไม่ซิงก์วันหยุดบริษัทครบ';sheet.getCell('A2').font={italic:true,color:{argb:'FF64748B'}};
    sheet.addRow(headers);sheet.getRow(3).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(3).fill={type:'pattern',pattern:'solid',fgColor:{argb:color}};sheet.getRow(3).height=22;
    sheet.autoFilter={from:{row:3,column:1},to:{row:3,column:headers.length}};
    return sheet;
  };
  const summary=setup('สรุป',['ช่วง','วันที่เข้างาน','ขาด (วัน)','ลา (วัน)','สาย (วัน)','สาย (นาที)','OT ที่ยืนยัน (นาที)','เวลาไม่ครบ','รอ HR ตรวจ'],[22,17,15,15,15,15,24,17,17]);
  const groups=new Map<string,ReportRow[]>();for(const row of rows){const month=attendanceCycleMonth(row.date);if(!groups.has(month))groups.set(month,[]);groups.get(month)!.push(row);}
  const addSummary=(label:string,data:ReportRow[])=>{const t=reportTotals(data);summary.addRow([label,t.worked,t.unknown||!employee.active?null:t.absent,t.unknown?null:t.leave,t.unknown?null:t.late,t.unknown?null:t.lateMinutes,t.unknown?null:t.ot,t.incomplete,t.pending]);};
  for(const [month,data] of groups)addSummary(month,data);addSummary('รวม',rows);
  // The main report already uses the same 25–24 cycle; avoid a duplicate OT total.
  const detail=setup('รายวัน',['วันที่','สถานะ','เวลาเข้า','เวลาออก','วันที่ออก','ขาด (วัน)','ลา (วัน)','สาย (นาที)','OT (นาที)','ที่มาของเวลา','เหตุผลยกเว้นสาย','ประเภทลา'],[15,30,13,13,15,14,14,15,15,28,40,40]);
  for(const r of rows){
    const x=r.record;const manual=[x?.manualIn?'เข้า':null,x?.manualOut?'ออก':null].filter(Boolean).join('/');
    detail.addRow([reportDate(r.date),r.status,reportTime(x?.checkIn),reportTime(x?.checkOut),x?.checkOut?reportDate(new Date(Date.parse(x.checkOut)+7*3600000).toISOString().slice(0,10)):'—',r.unknown||!employee.active?null:r.absent,r.unknown?null:r.leave,r.late,r.ot,manual?'กรอกเอง '+manual+(x?.hrReviewed?' · ตรวจแล้ว':' · รอตรวจ'):x?'GPS':'—',x?.lateExemptionReason??'',r.leaveType]);
  }
  const leaveSheet=setup('รายการลา',['ประเภท','เริ่มลา','สิ้นสุด','ระยะเวลา','สถานะ','เหตุผล'],[42,15,15,20,20,50]);
  for(const l of leaves.filter(l=>l.employeeId===employee.id&&l.startDate<=rows[rows.length-1]?.date&&l.endDate>=rows[0]?.date))leaveSheet.addRow([l.type,reportDate(l.startDate),reportDate(l.endDate),l.portion==='full'?'เต็มวัน':l.portion==='morning'?'ครึ่งวันเช้า':'ครึ่งวันบ่าย',l.status==='approved'?'อนุมัติแล้ว':l.status==='rejected'?'ไม่อนุมัติ':'รออนุมัติ',l.reason??'']);
  for(const sheet of book.worksheets)sheet.eachRow((row,i)=>{if(i<4)return;row.alignment={vertical:'middle',wrapText:true};if(i%2===0)row.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF0F5F5'}};row.height=24;});
  const buffer=await book.xlsx.writeBuffer();const url=URL.createObjectURL(new Blob([buffer as BlobPart],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const link=document.createElement('a');link.href=url;link.download='attendance-'+employee.code.replace(/[^A-Za-z0-9_-]/g,'_')+'-'+period+'.xlsx';document.body.append(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),10000);
}
