// A locale-independent clock string. A 24-hour entry is never converted from AM/PM.
export const CLOCK_24_PATTERN='(?:[01][0-9]|2[0-3]):[0-5][0-9]';
const CLOCK_24=new RegExp('^'+CLOCK_24_PATTERN+'$');
export const isClock24=(value:string)=>value.length===5&&CLOCK_24.test(value);

/** Support four-digit numeric keypad entry, Thai/full-width digits, and H:mm paste.
 * Keep invalid text visible instead of silently converting an ambiguous time. */
export function formatClockEntry(raw:string):string{
  const value=raw.replace(/[๐-๙]/g,d=>String(d.charCodeAt(0)-0x0e50))
    .replace(/[０-９]/g,d=>String(d.charCodeAt(0)-0xff10));
  if(/^[0-9]{3,4}$/.test(value))return value.slice(0,2)+':'+value.slice(2);
  if(/^[0-9]:[0-9]{2}$/.test(value))return '0'+value;
  return value;
}
