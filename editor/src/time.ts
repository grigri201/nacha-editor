export type ModuleTime={day:number;minute_of_day:number};
export const maxModuleDay=Math.floor(Number.MAX_SAFE_INTEGER/1440);
export function moduleMinute(value:Partial<ModuleTime>|undefined):number|undefined{
 if(!value||!Number.isInteger(value.day)||value.day!<1||value.day!>maxModuleDay||!Number.isInteger(value.minute_of_day)||value.minute_of_day!<0||value.minute_of_day!>1439)return undefined;
 return (value.day!-1)*1440+value.minute_of_day!;
}
export function clockText(minute:number|undefined):string{
 return Number.isInteger(minute)&&minute!>=0&&minute!<1440?`${String(Math.floor(minute!/60)).padStart(2,'0')}:${String(minute!%60).padStart(2,'0')}`:'';
}
export function timeText(value:Partial<ModuleTime>|undefined):string{
 return moduleMinute(value)===undefined?'时间待设置':`第 ${value!.day} 天 ${clockText(value!.minute_of_day)}`;
}
