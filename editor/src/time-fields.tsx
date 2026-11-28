import {Field,Input,NumberField} from './controls';
import {clockText,maxModuleDay,type ModuleTime} from './time';

export function TimeFields({value,onChange,label}:{value?:Partial<ModuleTime>;onChange:(v:Partial<ModuleTime>)=>void;label:string}){
 const update=(key:keyof ModuleTime,n:number|undefined)=>{const next={...value};if(n===undefined)delete next[key];else next[key]=n;onChange(next);};
 const badDay=value?.day!==undefined&&(!Number.isInteger(value.day)||value.day<1||value.day>maxModuleDay);
 return <div>
  <div className="grid two"><NumberField label={label+'天数'} min={1} max={maxModuleDay} value={value?.day} placeholder="待设置" onChange={v=>update('day',v)}/>
   <Field label={label+'时刻'}><Input type="time" step={60} value={clockText(value?.minute_of_day)} onChange={text=>{const [hours,minutes]=text.split(':').map(Number);update('minute_of_day',text?hours*60+minutes:undefined);}}/></Field></div>
  {badDay&&<p className="error" role="alert">天数须为可精确表示的正整数。</p>}
  {(value?.day===undefined||value?.minute_of_day===undefined)&&<p className="muted">待设置：请填写第几天及具体时分。</p>}
 </div>;
}
