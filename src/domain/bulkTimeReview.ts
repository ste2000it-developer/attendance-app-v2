import type {AttendanceRecord} from './attendanceRules';
export function canApproveTime(row:AttendanceRecord,now=Date.now()){
 if(row.hrReviewed||!(row.manualIn||row.manualOut)||!row.checkIn||!row.checkOut)return false;
 const start=Date.parse(row.checkIn),end=Date.parse(row.checkOut);
 return Number.isFinite(start)&&Number.isFinite(end)&&end>=start&&end<=now;
}
export const reviewKey=(row:AttendanceRecord)=>row.employeeId+':'+row.date;
export function bulkTimeCandidates(records:AttendanceRecord[],from:string,through:string,now=Date.now()){
 const unique=new Map<string,AttendanceRecord>();
 for(const row of records)if(row.date>=from&&row.date<=through&&canApproveTime(row,now))unique.set(reviewKey(row),row);
 return [...unique.values()];
}
export function sameReviewTime(current:AttendanceRecord,expected:AttendanceRecord){
 return current.employeeId===expected.employeeId&&current.date===expected.date&&current.checkIn===expected.checkIn&&current.checkOut===expected.checkOut&&!!current.manualIn===!!expected.manualIn&&!!current.manualOut===!!expected.manualOut;
}
