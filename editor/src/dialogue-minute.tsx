import {useId} from 'react';
import {Field,Input} from './controls';
import {maxMinute,timelineText,type Board} from './storyboard-model';

function minuteLimit(board?:Board){
 return Math.min(board?.end_minute??Infinity,maxMinute(board?.origin));
}

export function validDialogueMinute(value:number|undefined,board?:Board):value is number{
 return value!==undefined&&Number.isSafeInteger(value)&&value>=0&&value<=minuteLimit(board);
}

export function DialogueMinuteField({board,value,onChange}:{board?:Board;value:number|undefined;onChange:(n:number|undefined)=>void}){
 const hint=useId();
 const valid=validDialogueMinute(value,board);
 const end=board?.end_minute;
 const limit=minuteLimit(board);
 return <div className="dialogue-minute">
  <Field label="对话发生分钟"><Input type="number" required min={0} max={limit} step={1} value={value}
   aria-describedby={hint} aria-invalid={!valid} onChange={v=>onChange(v===''?undefined:Number(v))}/></Field>
  {end!=null&&limit>0&&<input type="range" aria-label="在本幕范围内选择分钟" aria-describedby={hint}
   min={0} max={limit} step={1} value={Math.max(0,Math.min(limit,value??0))} onChange={e=>onChange(e.target.valueAsNumber)}/>}
  <small id={hint}>{end==null?'本幕未设置结束时间，可从第 0 分钟起填写整数。':`本幕可选范围为 0 至 ${limit} 分钟（含起止）。`}
   {valid&&board?.origin&&` 对应${timelineText(value,board.origin,true)}。`}</small>
 </div>;
}
