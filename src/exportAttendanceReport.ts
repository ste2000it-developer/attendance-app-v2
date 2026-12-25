import {attendanceCycleMonth,LEAVE_STATUS_LABELS,type Employee,type LeaveRequest} from './domain/attendanceRules';
import { reportTotals, reportDate, type ReportRow } from './liveReports';
import { addV1AttendanceSheet,exportSiteNames,WORK_OT_COLOR,HOLIDAY_OT_COLOR,WORK_OT_FILL,HOLIDAY_OT_FILL,LATE_COLOR,LATE_FILL } from './exportV1AttendanceSheet';

export async function exportAttendanceReport(employee:Employee,period:string,rows:ReportRow[],leaves:LeaveRequest[],calendarComplete:boolean){
  const ExcelJS=await import('exceljs');
  const book=new ExcelJS.Workbook();book.creator='Attendance App V2';book.company='S.TUNTIVIVAT ENGINEERING 2000 CO.,LTD.';
  const sites=await exportSiteNames();
  const groups=new Map<string,ReportRow[]>();for(const row of rows){const m=attendanceCycleMonth(row.date);if(!groups.has(m))groups.set(m,[]);groups.get(m)!.push(row);}
  for(const [month,data] of groups)addV1AttendanceSheet(book,employee,data,sites,calendarComplete,false,groups.size>1?month:'');
  const color=['FF197D78','FF326A94','FF76529B','FF9D6B36','FF427C56'][Array.from(employee.id).reduce((s,c)=>s+c.charCodeAt(0),0)%5];
  const setup=(name:string,headers:string[],widths:number[])=>{
    const sheet=book.addWorksheet(name);
    sheet.columns=widths.map(width=>({width}));
    sheet.mergeCells(1,1,1,headers.length);sheet.getCell('A1').value=employee.code+' — '+employee.firstName+' '+employee.lastName+' | '+period+(rows.length?' | '+reportDate(rows[0].date)+' – '+reportDate(rows[rows.length-1].date):'');
    sheet.getCell('A1').font={bold:true,size:15,color:{argb:'FFFFFFFF'}};sheet.getCell('A1').fill={type:'pattern',pattern:'solid',fgColor:{argb:color}};sheet.getRow(1).height=26;
    sheet.mergeCells(2,1,2,headers.length);sheet.getCell('A2').value=calendarComplete?'ข้อมูลจากระบบ ณ เวลาส่งออก':'ข้อมูลบางส่วน · ยังไม่ซิงก์วันหยุดบริษัทครบ';sheet.getCell('A2').font={italic:true,color:{argb:'FF64748B'}};
    sheet.addRow(headers);sheet.getRow(3).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(3).fill={type:'pattern',pattern:'solid',fgColor:{argb:color}};sheet.getRow(3).height=22;
    sheet.autoFilter={from:{row:3,column:1},to:{row:3,column:headers.length}};
    return sheet;
  };
  const summary=setup('สรุป',['ช่วง','วันที่เข้างาน','ขาด (วัน)','ลา (วัน)','สาย (วัน)','สาย (นาที)','OT วันธรรมดา (นาที)','OT วันหยุด (นาที)','OT ที่ยืนยัน (นาที)','เวลาไม่ครบ','รอ HR ตรวจ'],[22,17,15,15,15,15,25,24,24,17,17]);
  const addSummary=(label:string,data:ReportRow[])=>{const t=reportTotals(data);summary.addRow([label,t.worked,t.unknown||!employee.active?null:t.absent,t.unknown?null:t.leave,t.unknown?null:t.late,t.unknown?null:t.lateMinutes,t.unknown?null:t.otWork,t.unknown?null:t.otHoliday,t.unknown?null:t.ot,t.incomplete,t.pending]);};
  for(const [month,data] of groups)addSummary(month,data);addSummary('รวม',rows);
  const leaveSheet=setup('รายการลา',['ประเภท','เริ่มลา','สิ้นสุด','ระยะเวลา','สถานะ','เหตุผล'],[42,15,15,20,20,50]);
  for(const l of leaves.filter(l=>l.employeeId===employee.id&&l.startDate<=rows[rows.length-1]?.date&&l.endDate>=rows[0]?.date))leaveSheet.addRow([l.type,reportDate(l.startDate),reportDate(l.endDate),l.portion==='full'?'เต็มวัน':l.portion==='morning'?'ครึ่งวันเช้า':'ครึ่งวันบ่าย',LEAVE_STATUS_LABELS[l.status],l.reason??'']);
  for(const sheet of [summary,leaveSheet])sheet.eachRow((row,i)=>{if(i<4)return;row.alignment={vertical:'middle',wrapText:true};if(i%2===0)row.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF0F5F5'}};row.height=24;});
  // Apply category colors after row banding, so both totals stay distinct.
  for(const [col,color,bg] of [[5,LATE_COLOR,LATE_FILL],[6,LATE_COLOR,LATE_FILL],[7,WORK_OT_COLOR,WORK_OT_FILL],[8,HOLIDAY_OT_COLOR,HOLIDAY_OT_FILL]] as const){
    const header=summary.getRow(3).getCell(col);
    header.font={...header.font,color:{argb:color}};
    header.fill={type:'pattern',pattern:'solid',fgColor:{argb:bg}};
    for(let i=4;i<=summary.rowCount;i++){
      const cell=summary.getRow(i).getCell(col);
      if(col<=6&&!(typeof cell.value==='number'&&cell.value>0))continue;
      cell.font={...cell.font,bold:true,color:{argb:color}};
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:bg}};
    }
  }
  const buffer=await book.xlsx.writeBuffer();const url=URL.createObjectURL(new Blob([buffer as BlobPart],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const link=document.createElement('a');link.href=url;link.download='attendance-'+employee.code.replace(/[^A-Za-z0-9_-]/g,'_')+'-'+period+'.xlsx';document.body.append(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),10000);
}
