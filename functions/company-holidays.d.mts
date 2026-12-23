export type WorkPattern = 'office' | 'field';
export type HolidayCalendarSource = { dates?: unknown; names?: unknown } | null | undefined;
export type CompanyHolidayMaps = Record<WorkPattern,Map<string,string>>;
export const COMPANY_HOLIDAYS_2026: Readonly<Record<string,string>>;
export function weeklyDayOff(date:string,pattern:WorkPattern):boolean;
export function companyHolidayTitles(calendars:readonly HolidayCalendarSource[]):Map<string,string>;
export type HolidayEventTitles=ReadonlyMap<string,ReadonlySet<string>>;
export function resolveCompanyHolidays(calendars:readonly HolidayCalendarSource[],eventTitles?:HolidayEventTitles):CompanyHolidayMaps;
export function resolveHolidayContext(calendars:readonly HolidayCalendarSource[],eventTitles?:HolidayEventTitles):{
 combined:CompanyHolidayMaps;
 calendar:CompanyHolidayMaps;
 events:Record<WorkPattern,Map<string,Set<string>>>;
};
