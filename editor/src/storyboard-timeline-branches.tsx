import {useState} from 'react';
import {GitBranch} from '@phosphor-icons/react';
import {Modal} from './controls';
import {MarkerBranches,trackName} from './storyboard-branches';
import {timelineText,type TimeMarker} from './storyboard-model';
import type {Stop} from './storyboard-speech';
import type {ModuleTime} from './time';

type Props={
 markers:TimeMarker[];
 stops:Stop[];
 start:number;
 span:number;
 width:number;
 origin:ModuleTime|null;
 onChoose:(minute:number)=>void;
};

export function TimelineBranches({markers,stops,start,span,width,origin,onChoose}:Props){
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
   const labels=group.points.map(point=>{
    const route=routes.get(point.minute);
    const names=route?.branches?[trackName(route.track),...route.branches.map(b=>trackName(b.target))]:[];
    names.push(...point.branches.keys());
    return {text:timelineText(point.minute,origin,true)+' · '+names.join(' / '),count:names.length};
   });
   const description=labels.map(label=>label.text).join('\n');
   const count=labels.reduce((sum,label)=>sum+label.count,0);
   return <button key={group.points[0].minute} type="button" className="sb-timeline-branch" style={{left:group.left*100+'%'}}
    aria-label={'查看分支：'+description} title={description} aria-haspopup="dialog"
    onClick={()=>setOpenMinutes(group.points.map(p=>p.minute))}>
    <GitBranch size={15} aria-hidden/>{count}
   </button>;
  })}</div>
  {selected.length>0&&<Modal title="时间轴分支" close={()=>setOpenMinutes([])}>
   {selected.map(point=>{
    const route=routes.get(point.minute);
    return <section className="sb-branch-point" key={point.minute}>
     <h3>{timelineText(point.minute,origin,true)}{point.name&&' · '+point.name}</h3>
     {route&&<MarkerBranches marker={route} onChoose={()=>{onChoose(point.minute);setOpenMinutes([]);}}/>}
     {point.branches.size>0&&<div><h4>对白分支</h4><ul>{Array.from(point.branches.keys(),name=><li key={name}>{name}</li>)}</ul></div>}
    </section>;
   })}
  </Modal>}
 </>;
}
