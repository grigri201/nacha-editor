import {useState} from 'react';
import {Button,Field,Modal,NumberField,Textarea} from './controls';
import {useEditor} from './context';
import {validDuration} from '../shared/action-timing';
import {CueEditor} from './storyboard-inspector';
import type {Activity} from './storyboard-speech';
import {maxMinute,timelineText,type Cue} from './storyboard-model';
import type {ModuleTime} from './time';

export function activityLanes(activities:Activity[],limit:number){
 const lanes:Activity[][]=[];
 for(const activity of activities){
  if(activity.start>=limit)continue;
  let lane=lanes.find(row=>row[row.length-1].end<=activity.start);
  if(!lane){lane=[];lanes.push(lane);}
  lane.push(activity);
 }
 return lanes;
}

export function ActivityLanes({lanes,kind,start,span,limit,origin,phase,trackAt,dialogueChoices}:{lanes:Activity[][];kind:'dialogue'|'action';phase:string;trackAt:(at:number)=>string;
 start:number;span:number;limit:number;origin:ModuleTime|null;dialogueChoices?:ReadonlyMap<number,string>}){
 const {d,ui}=useEditor();
 const selectedActor=d.entities.find(entity=>entity.id===ui.selected&&entity.kind==='actor');
 const [selectedId,setSelectedId]=useState<string|null>(null);
 const selected=selectedId?lanes.flat().find(a=>a.id===selectedId):undefined;
 const action=selected?.kind==='action'?d.storyboard_cues.find(c=>c.id===selected.id) as Cue|undefined:undefined;
 const close=()=>setSelectedId(null);
 if(!lanes.length||!span)return null;
 const right=Math.min(limit,start+span);
 return <><div className={'sb-activity-lanes '+kind} role="group" tabIndex={lanes.length>3?0:undefined} aria-label={kind==='dialogue'?'对白轨道':'角色行动轨道'}>
  {lanes.map((lane,i)=><div className="sb-activity-lane" key={i}>{lane.map(activity=>{
   const from=Math.max(start,activity.start),to=Math.min(right,activity.end);
   if(to<=from)return null;
   const name=[activity.actorName,activity.label,activity.branch].filter(Boolean).join(' · ');
   const title=name+'｜'+timelineText(activity.start,origin,true)+' – '+timelineText(activity.end,origin,true)+'（'+(activity.end-activity.start)+' 分钟）';
   const actorMatch=selectedActor&&(activity.actor===selectedActor.id||activity.group?.members.includes(selectedActor.id)===true);
   const selectedBranch=activity.branch?dialogueChoices?.get(activity.anchor):undefined;
   const branchSelected=activity.branch&&selectedBranch!==undefined?selectedBranch===activity.branch:undefined;
   return <button type="button" aria-haspopup="dialog" aria-label={title} title={title} key={activity.id} className={'sb-activity-bar'+(activity.branch?' option':'')}
    data-actor-match={actorMatch} data-branch-selected={branchSelected} aria-description={actorMatch?'与所选角色相关':undefined}
    onClick={event=>{event.currentTarget.focus({preventScroll:true});setSelectedId(activity.id);}}
    style={{left:(from-start)/span*100+'%',width:(to-from)/span*100+'%'}}/>;
  })}</div>)}
 </div>
 {selected&&<Modal title={kind==='dialogue'?'编辑对白':'编辑行动'} close={close}>
  <article className="sb-activity-detail">
   <h3>{kind==='dialogue'?selected.label:selected.actorName}</h3>
   {selected.branch&&<p className="sb-detail-branch">分支 · {selected.branch}</p>}
   <p className="sb-detail-time">{timelineText(selected.start,origin,true)} – {timelineText(selected.end,origin,true)} · {selected.end-selected.start} 分钟</p>
   {action&&<CueEditor key={action.id} cue={action} phase={phase} trackAt={trackAt} close={close}/>}
   {selected.kind==='dialogue'&&<DialogueLinesEditor key={selected.id} activity={selected} origin={origin} close={close}/>}
  </article>
 </Modal>}</>;
}

type LineEdit={text?:string;duration?:number};
function DialogueLinesEditor({activity,origin,close}:{activity:Activity;origin:ModuleTime|null;close:()=>void}){
 const {change}=useEditor();
 const [edits,setEdits]=useState<Record<string,LineEdit>>({});
 const [error,setError]=useState('');
 const lines=activity.speech.map(line=>{
  const edit=edits[line.cueId];
  return {...line,text:edit?.text??line.text,duration:edit&&'duration' in edit?edit.duration:line.end-line.start};
 });
 const valid=lines.every(line=>line.text.trim()&&validDuration(line.duration,1)&&line.duration<=maxMinute(origin)-activity.anchor);
 const update=(id:string,patch:LineEdit)=>setEdits(previous=>({...previous,[id]:{...previous[id],...patch}}));
 return <form onSubmit={event=>{
  event.preventDefault();
  if(!valid)return;
  try{
   change(doc=>{
    for(const [id,edit] of Object.entries(edits)){
     const cue=doc.storyboard_cues.find(c=>c.id===id&&c.kind==='dialogue');
     if(!cue)throw Error('这句对白已被删除');
     if(edit.text!==undefined)cue.text=edit.text.trim();
     if(edit.duration!==undefined)cue.duration_minutes=edit.duration;
    }
   });
   close();
  }catch(e){setError(e instanceof Error?e.message:String(e));}
 }}>
  <ol>{lines.map((line,i)=><li key={line.cueId}>
   {(i===0||lines[i-1].round!==line.round)&&<h4>第 {line.round} 轮</h4>}
   <strong>{line.name}</strong>
   <Field label="台词"><Textarea rows={2} maxLength={8000} value={line.text} onChange={text=>update(line.cueId,{text})}/></Field>
   <NumberField label="对白耗时（分钟）" min={1} value={line.duration} onChange={duration=>update(line.cueId,{duration})}/>
  </li>)}</ol>
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="row"><Button variant="primary" type="submit" disabled={!valid}>保存对白</Button><Button onClick={close}>取消</Button></div>
 </form>;
}
