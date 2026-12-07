import {useState} from 'react';
import {Check,GitBranch} from '@phosphor-icons/react';
import {Modal} from './controls';
import {MarkerBranches,trackName} from './storyboard-branches';
import {timelineText,type TimeMarker} from './storyboard-model';
import type {Stop} from './storyboard-speech';
import type {ModuleTime} from './time';

export function DialogueBranchIcon({size=15,className}:{size?:number;className?:string}){
 const stroke=size<=16?18:16;
 const dot=size<=16?15:14;
 return <svg width={size} height={size} viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
  <path d="M32 220 V60 A20 20 0 0 1 52 40 H204 A20 20 0 0 1 224 60 V168 A20 20 0 0 1 204 188 H76 Z"/>
  <path d="M72 114 H110"/>
  <path d="M110 114 C130 114 134 86 164 86"/>
  <path d="M110 114 C130 114 134 142 164 142"/>
  <circle cx="176" cy="86" r={dot} fill="currentColor" stroke="none"/>
  <circle cx="176" cy="142" r={dot} fill="currentColor" stroke="none"/>
 </svg>;
}

type Props={
 markers:TimeMarker[];
 stops:Stop[];
 start:number;
 span:number;
 limit:number;
 width:number;
 origin:ModuleTime|null;
 dialogueChoices:ReadonlyMap<number,string>;
 onChoose:(minute:number)=>void;
 onChooseDialogue:(minute:number,branch:string)=>void;
};

export function TimelineBranches({markers,stops,start,span,limit,width,origin,dialogueChoices,onChoose,onChooseDialogue}:Props){
 const [openMinutes,setOpenMinutes]=useState<number[]>([]);
 const routes=new Map(markers.filter(m=>m.branches?.length).map(m=>[m.at_minute,m]));
 const points=stops.filter(s=>routes.has(s.minute)||s.branches.size);
 const selected=points.filter(s=>openMinutes.includes(s.minute));
 const groups:{left:number;points:Stop[]}[]=[];
 for(const point of points){
  if(point.minute<start||point.minute>start+span)continue;
  const left=span?(point.minute-start)/span:0;
  const previous=groups.at(-1);
  if(previous&&(left-previous.left)*width<40)previous.points.push(point);
  else groups.push({left,points:[point]});
 }
 if(!points.length)return null;
 return <>
  <div className="sb-branch-strip">{groups.map(group=>{
   const hasRoute=group.points.some(point=>routes.has(point.minute));
   const hasDialogue=group.points.some(point=>point.branches.size>0);
   const kind=hasRoute&&hasDialogue?'mixed':hasDialogue?'dialogue':'route';
   const labels=group.points.map(point=>{
    const route=routes.get(point.minute);
    const names=route?.branches?[trackName(route.track),...route.branches.map(b=>trackName(b.target))]:[];
    names.push(...point.branches.keys());
    return {text:timelineText(point.minute,origin,true)+' · '+names.join(' / '),count:names.length};
   });
   const description=labels.map(label=>label.text).join('\n');
   const count=labels.reduce((sum,label)=>sum+label.count,0);
   return <button key={group.points[0].minute} type="button" className={'sb-timeline-branch is-'+kind} data-branch-kind={kind} style={{left:group.left*100+'%'}}
    aria-label={'查看分支：'+description} title={description} aria-haspopup="dialog"
    onClick={()=>setOpenMinutes(group.points.map(p=>p.minute))}>
    {hasRoute&&<GitBranch size={15} className="sb-branch-icon-route" aria-hidden/>}
    {hasDialogue&&<DialogueBranchIcon size={15} className="sb-branch-icon-dialogue"/>}
    {count}
   </button>;
  })}</div>
  {selected.length>0&&<Modal title="时间轴分支" close={()=>setOpenMinutes([])}>
   {selected.map(point=>{
    const route=routes.get(point.minute);
    const activeDialogue=dialogueChoices.get(point.minute)??'';
    const previewMinute=point.choiceMinute<limit?point.choiceMinute:point.minute;
    return <section className="sb-branch-point" key={point.minute}>
     <h3>{timelineText(point.minute,origin,true)}{point.name&&' · '+point.name}</h3>
     {route&&<MarkerBranches marker={route} onChoose={()=>{onChoose(point.minute);setOpenMinutes([]);}}/>}
     {point.branches.size>0&&<section className="sb-dialogue-branches" aria-label="对白分支">
      <header className="row spread"><h4><DialogueBranchIcon size={18}/> 对白分支</h4></header>
      <div className="sb-branch-list">
       {['',...point.branches.keys()].map(name=>{
        const active=activeDialogue===name;
        return <div key={name||'__skip__'} className="sb-branch-row">
         <button type="button" aria-pressed={active} onClick={()=>{
          onChooseDialogue(point.minute,name);
          onChoose(previewMinute);
          setOpenMinutes([]);
         }}>
          <span>{name||'跳过（不显示分支对白）'}{active&&<Check size={16}/>}</span>
          <small>{name?'在时间轴预览此对白分支':'仅显示共同经过的对白'}</small>
         </button>
        </div>;
       })}
      </div>
     </section>}
    </section>;
   })}
  </Modal>}
 </>;
}
