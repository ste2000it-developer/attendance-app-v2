type JobRange={startsAt:number;endsAt:number};
export function repeatsDaily(job:JobRange):boolean;
export function dailyJobWindow(job:JobRange,date:string):{start:number;end:number}|null;
export function dailyJobLabel(job:JobRange,date:string):string;
export function jobsOverlapOnDate(a:JobRange,b:JobRange,date:string):boolean;
