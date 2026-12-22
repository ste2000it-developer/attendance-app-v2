// Inputs are ordered Bangkok calendar dates (exclusive end at midnight).
export function planTeam(oldDays, newDays, rows, limit = 400) {
  const byDate = new Map(oldDays.map(day => [day, new Set()]));
  for (const row of rows) {
    const team = byDate.get(row.date);
    if (!team) throw Error('พบทีมอยู่นอกวันที่เดิม กรุณาตรวจสอบทีม');
    team.add(row.employeeId);
  }
  const first = byDate.get(oldDays[0]);
  const uniform = [...byDate.values()].every(team =>
    team.size === first.size && [...team].every(id => first.has(id)));
  const shift = oldDays.length === newDays.length;
  const target = [];
  for (const [index,date] of newDays.entries()) {
    const team = shift ? byDate.get(oldDays[index]) : byDate.get(date) ?? (uniform ? first : []);
    for (const employeeId of team) {
      target.push({date,employeeId});
      if (target.length > limit) throw Error('จำนวนการมอบหมายเกินขอบเขต กรุณาลดจำนวนวันหรือจำนวนคน');
    }
  }
  if (rows.length && !target.length) throw Error('ช่วงใหม่ไม่มีทีมเดิมที่ตรงกัน กรุณาเลื่อนงานโดยคงจำนวนวันเดิมก่อน');
  return target;
}
