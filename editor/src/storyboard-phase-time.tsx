import {useState} from 'react';
import {Button,Field,Input} from './controls';
import {useEditor} from './context';
import {ensureBoard,maxMinute,timelineText,validMinute,type Board} from './storyboard-model';
import {TimeFields} from './time-fields';
import {moduleMinute,type ModuleTime} from './time';

type Props={
 phase:string;
 board?:Board;
 minute:number;
 onSaved:(origin:ModuleTime|null,seekTo?:number)=>void;
};

export function PhaseTimeSettings({phase,board,minute,onSaved}:Props){
 const {d,change}=useEditor();
 const [originDraft,setOrigin]=useState<Partial<ModuleTime>>(board?.origin??{});
 const [endDraft,setEnd]=useState(String(board?.end_minute??''));
 const [error,setError]=useState('');
 const origin=moduleMinute(originDraft)===undefined?null:originDraft as ModuleTime;
 const emptyOrigin=originDraft.day===undefined&&originDraft.minute_of_day===undefined;
 const validOrigin=emptyOrigin||origin!==null;
 const end=endDraft===''?null:Number(endDraft);
 const validEnd=end===null||validMinute(end,origin);

 function save(){
  if(!validOrigin||!validEnd)return;
  const changedEnd=end!==(board?.end_minute??null);
  try{
   const nodeIds=new Set(d.storyboard_nodes.filter(n=>n.storyboard===board?.id).map(n=>n.id));
   if(d.storyboard_cues.some(c=>nodeIds.has(c.node)&&!validMinute(c.at_minute,origin))||
      d.storyboard_markers.some(m=>m.storyboard===board?.id&&!validMinute(m.at_minute,origin))){
    throw Error('起点与已有记录相加超出时间范围');
   }
   if(board||origin!==null||end!==null){
    change(doc=>{
     const target=ensureBoard(doc,phase,false);
     target.origin=origin;
     if(changedEnd)target.end_minute=end;
    });
   }
   onSaved(origin,changedEnd&&end!==null?end:undefined);
  }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
 }

 return <form className="sb-phase-time" onSubmit={event=>{event.preventDefault();save();}} onChange={()=>setError('')}>
  <section><h3>时间起点</h3>
  <TimeFields label="起点" value={originDraft} onChange={setOrigin}/>
  <div className="row wrap">
   <Button disabled={moduleMinute(d.start.time)===undefined} onClick={()=>{setError('');setOrigin({...d.start.time});}}>使用模组开局时间</Button>
   <Button disabled={emptyOrigin} onClick={()=>{setError('');setOrigin({});}}>清除具体时间</Button>
  </div>
  </section>
  <section><h3>结束时间</h3>
  <Field label="距本幕起点的分钟数"><Input type="number" min={0} max={maxMinute(origin)} step={1} placeholder="未设置" value={endDraft} onChange={setEnd}/></Field>
  {end!==null&&validOrigin&&(validEnd?<p className="muted">{timelineText(end,origin,true)}</p>:<p role="alert" className="error">请填写有效的非负整数分钟</p>)}
  <div className="row wrap">
   <Button onClick={()=>setEnd(String(minute))}>使用当前游标</Button>
   <Button disabled={end===null} onClick={()=>setEnd('')}>清除结束时间</Button>
  </div>
  </section>
  {error&&<p role="alert" className="error">{error}</p>}
  <Button type="submit" variant="primary" disabled={!validOrigin||!validEnd}>保存本幕时间</Button>
 </form>;
}
