import type { Employee } from './domain/attendanceRules';
import type { summarizeAttendanceCycle } from './domain/attendanceRules';
import { reportDate } from './liveReports';
import { addV1AttendanceSheet,exportSiteNames } from './exportV1AttendanceSheet';
export type CompanySummary={employee:Employee;summary:ReturnType<typeof summarizeAttendanceCycle>};
export async function exportCompanyReport(period:string,from:string,through:string,rows:CompanySummary[],calendarMissing:boolean,preview=false){
  const ExcelJS=await import('exceljs');
  const book=new ExcelJS.Workbook();book.creator='Attendance App V2';book.company='S.TUNTIVIVAT ENGINEERING 2000 CO.,LTD.';
  const sites=await exportSiteNames(preview);
  for(const {employee,summary} of rows)addV1AttendanceSheet(book,employee,summary.rows,sites,!calendarMissing,preview);
  const sheet=book.addWorksheet('สรุปรอบเดือน',{views:[{state:'frozen',ySplit:3,xSplit:2}]});
  const heads=['รหัส','ชื่อ-นามสกุล','แผนก','สถานะบัญชี','เข้างาน (วัน)','ขาด (วัน)','ลา (วัน)','สาย (วัน)','สาย (นาที)','OT วันทำงาน (นาที)','OT วันหยุด (นาที)','OT รวม (นาที)','เวลาไม่ครบ','กรอกเองรอตรวจ','รายการต้องตรวจ'];
  sheet.columns=[15,32,22,18,17,15,15,15,15,24,24,22,17,20,20].map(width=>({width}));
  sheet.mergeCells(1,1,1,heads.length);
  sheet.getCell('A1').value=(preview?'ข้อมูลตัวอย่าง | ':'')+'สรุปเวลาทำงาน '+reportDate(from)+' – '+reportDate(through);
  sheet.getRow(1).height=28;sheet.getRow(1).font={bold:true,size:15,color:{argb:'FFFFFFFF'}};sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF1547B4'}};
  sheet.mergeCells(2,1,2,heads.length);sheet.getCell('A2').value=(calendarMissing?'ปฏิทินบริษัทไม่ครบ · ช่องว่างคือข้อมูลที่ยังสรุปไม่ได้ | ':'')+'OT เฉพาะเวลาที่ตรวจสอบได้; รายการต้องตรวจนับไม่ซ้ำ; ไม่ใช่ยอดเงินเดือน';sheet.getRow(2).height=23;
  sheet.addRow(heads);sheet.getRow(3).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(3).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF254776'}};sheet.getRow(3).height=28;
  for(const {employee:e,summary:s} of rows)sheet.addRow([e.code,e.firstName+' '+e.lastName,e.department,e.active?'ใช้งาน':'ปิดใช้งาน',s.worked,s.absent,s.leave,s.late,s.lateMinutes,s.otWork,s.otHoliday,s.ot,s.incomplete,s.pending,s.review]);
  sheet.autoFilter={from:{row:3,column:1},to:{row:3,column:heads.length}};
  sheet.eachRow((row,i)=>{if(i<4)return;row.height=24;row.alignment={vertical:'middle'};for(let j=1;j<=heads.length;j++){const cell=row.getCell(j);cell.border={bottom:{style:'thin',color:{argb:'FFB8C4D1'}},right:{style:'thin',color:{argb:'FFD6DFE8'}}};if(i%2===0)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF1F5FA'}};}});
  const buffer=await book.xlsx.writeBuffer();const url=URL.createObjectURL(new Blob([buffer as BlobPart],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=url;a.download=(preview?'sample-':'')+'attendance-all-'+period+'.xlsx';document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),10000);
}
