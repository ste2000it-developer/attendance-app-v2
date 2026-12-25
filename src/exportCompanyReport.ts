import type { Employee } from './domain/attendanceRules';
import type { summarizeAttendanceCycle } from './domain/attendanceRules';
import { reportDate } from './liveReports';
import { addV1AttendanceSheet,exportSiteNames,WORK_OT_COLOR,HOLIDAY_OT_COLOR,WORK_OT_FILL,HOLIDAY_OT_FILL,LATE_COLOR,LATE_FILL } from './exportV1AttendanceSheet';
export type CompanySummary={employee:Employee;summary:ReturnType<typeof summarizeAttendanceCycle>};
export async function exportCompanyReport(period:string,from:string,through:string,rows:CompanySummary[],calendarMissing:boolean,preview=false){
  const ExcelJS=await import('exceljs');
  const book=new ExcelJS.Workbook();book.creator='Attendance App V2';book.company='S.TUNTIVIVAT ENGINEERING 2000 CO.,LTD.';
  // Same metrics and OT breakdown as the individual V1-style "ผลรวม".
  // Keep the original per-person detail sheets, but open the company
  // summary first and fit all summary columns on one print width.
  const sheet=book.addWorksheet('สรุปรวม',{views:[{state:'normal',showGridLines:false}]});
  const heads=['รหัสพนักงาน','ชื่อ-นามสกุล','เข้างาน (วัน)','ขาด (วัน)','มาสาย (วัน)','OT วันธรรมดา','OT วันหยุด','OT รวม','การลา (วัน)','เวลาไม่ครบ (รายการ)'];
  sheet.columns=[15,29,12,11,12,18,18,18,12,18].map(width=>({width}));
  sheet.pageSetup={paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,horizontalCentered:true,margins:{left:.3,right:.3,top:.4,bottom:.4,header:.15,footer:.15},printTitlesRow:'1:3'};
  sheet.mergeCells(1,1,1,heads.length);
  sheet.getCell('A1').value=(preview?'ตัวอย่าง · ':'')+'สรุปเวลาทำงานทุกคน';
  sheet.getRow(1).height=29;sheet.getRow(1).font={name:'Segoe UI',bold:true,size:16,color:{argb:'FF082F79'}};sheet.getRow(1).alignment={vertical:'middle'};
  sheet.mergeCells(2,1,2,heads.length);sheet.getCell('A2').value='ตั้งแต่วันที่ '+reportDate(from)+' – '+reportDate(through)+(calendarMissing?' · ปฏิทินบริษัทยังไม่ครบ':'');sheet.getRow(2).height=23;
  sheet.getRow(2).font={name:'Segoe UI',size:10,color:{argb:'FF64748B'}};sheet.getRow(2).alignment={vertical:'middle'};
  sheet.addRow(heads);sheet.getRow(3).font={name:'Segoe UI',size:11,bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(3).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF082F79'}};sheet.getRow(3).height=29;sheet.getRow(3).alignment={vertical:'middle',horizontal:'center',wrapText:true};
  for(const [col,color,bg] of [[5,LATE_COLOR,LATE_FILL],[6,WORK_OT_COLOR,WORK_OT_FILL],[7,HOLIDAY_OT_COLOR,HOLIDAY_OT_FILL]] as const){
    const cell=sheet.getRow(3).getCell(col);
    cell.font={...cell.font,color:{argb:color}};
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:bg}};
  }
  const number=(value:number|null)=>value===null?'—':value;
  const duration=(value:number|null)=>value===null?'—':value/1440;
  for(const {employee:e,summary:s} of rows){
    const row=sheet.addRow([e.code,e.firstName+' '+e.lastName,number(s.worked),number(s.absent),number(s.late),duration(s.otWork),duration(s.otHoliday),duration(s.ot),number(s.leave),s.incomplete]);
    // Numeric Excel duration, not a raw minute count or text, so HR can
    // sum/filter OT normally even when the total exceeds 24 hours.
    for(const col of [6,7,8])row.getCell(col).numFmt='[h]" ชม. "mm" นาที"';
    row.height=26;
    for(let j=1;j<=heads.length;j++){
      const c=row.getCell(j);
      c.font={name:'Segoe UI',size:11,color:{argb:'FF0F172A'},bold:j>=6&&j<=8};
      c.alignment={vertical:'middle',horizontal:j<=2?'left':'center',wrapText:j===2};
      c.border={bottom:{style:'thin',color:{argb:'FFD6DFE8'}},right:{style:'thin',color:{argb:'FFD6DFE8'}}};
      if(row.number%2===0)c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF2F6FF'}};
      if(j===6||j===7){c.font={...c.font,color:{argb:j===6?WORK_OT_COLOR:HOLIDAY_OT_COLOR}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:j===6?WORK_OT_FILL:HOLIDAY_OT_FILL}};}
      if(j===5&&s.late!==null&&s.late>0){c.font={...c.font,bold:true,color:{argb:LATE_COLOR}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:LATE_FILL}};}
    }
    // Allow long Thai full names to wrap rather than be clipped.
    if((e.firstName+' '+e.lastName).length>28)row.height=38;
  }
  const lastDataRow=3+rows.length;
  sheet.autoFilter={from:{row:3,column:1},to:{row:lastDataRow,column:heads.length}};
  const noteRow=lastDataRow+2;
  sheet.mergeCells(noteRow,1,noteRow,heads.length);
  const note=sheet.getCell(noteRow,1);
  note.value='— = ยังสรุปไม่ได้ · เวลาไม่ครบ = ขาดเวลาเข้าหรือออก · OT วันหยุด 08:00–12:00, 13:00–17:00 และตั้งแต่ 19:00 · วันทำงานตั้งแต่ 19:00';
  note.font={name:'Segoe UI',size:10,color:{argb:'FF64748B'}};note.alignment={vertical:'middle',wrapText:true};sheet.getRow(noteRow).height=30;
  sheet.pageSetup.printArea='A1:J'+noteRow;
  const sites=await exportSiteNames(preview);
  for(const {employee,summary} of rows)addV1AttendanceSheet(book,employee,summary.rows,sites,!calendarMissing,preview);
  const buffer=await book.xlsx.writeBuffer();const url=URL.createObjectURL(new Blob([buffer as BlobPart],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=url;a.download=(preview?'sample-':'')+'attendance-all-'+period+'.xlsx';document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),10000);
}
