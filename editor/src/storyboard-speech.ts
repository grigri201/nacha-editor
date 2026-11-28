import {storyboardDuration} from '../shared/action-timing.js';
import {storyboardRoute} from '../shared/storyboard-route.js';
import type {Document,Row} from './model.js';
import {boardFor,boardNodes,maxMinute,type NodeView,type TimeMarker} from './storyboard-model.js';

export type Speech={actor:string;name:string;text:string};
export type Conversation={name:string;members:string[]};
export type SpeechRound={number:number;speech:Speech[];groups:Conversation[]};
type Interval={start:number;end:number};
type Utterance=Speech&Interval&{cueId:string;round:number};
export type Activity=Interval&{id:string;kind:'action'|'dialogue';label:string;anchor:number;branch:string;
 group?:Conversation;speech:Utterance[];actor?:string;actorName?:string};
export type Stop={minute:number;name:string;choiceMinute:number;branches:Set<string>};
export type Schedule={stops:Stop[];activities:Activity[];limit:number};

export function phaseTimeline(doc:Document,phase:string){
 const board=boardFor(doc,phase),nodes=phase?boardNodes(doc,phase):[];
 const route=storyboardRoute(doc.storyboard_markers.filter(m=>m.storyboard===board?.id) as TimeMarker[]);
 const cues=doc.storyboard_cues.filter(c=>(c.track??'')===route.trackAt(c.at_minute));
 const limit=board?.end_minute??maxMinute(board?.origin);
 return {board,nodes,route,cues,limit,schedule:storyboardSchedule(route.markers,nodes,cues,limit)};
}

function conversation(rows:Row[],actors:Map<string,NodeView>,start:number):Activity{
 const first=rows[0]!;
 const speech:Utterance[]=[];
 const members=new Set<string>();
 let roundStart=start,end=start,lastRound=0;
 for(const cue of rows.sort((a,b)=>a.round-b.round)){
  if(cue.round!==lastRound){roundStart=end;lastRound=cue.round;}
  const entity=actors.get(cue.node)!.entity;
  const finish=Math.min(Number.MAX_SAFE_INTEGER,roundStart+storyboardDuration(cue));
  speech.push({cueId:cue.id,start:roundStart,end:finish,actor:entity.id,name:entity.name,text:cue.text,round:cue.round});
  end=Math.max(end,finish);
  members.add(entity.id);
  for(const id of cue.listeners)members.add(id);
 }
 return {id:first.id,kind:'dialogue',start,end,anchor:first.at_minute,branch:first.branch,
  label:first.scene,group:{name:first.scene,members:[...members]},speech};
}

// All tracks share the same absolute story minutes. Only rounds within one conversation are sequential.
export function storyboardSchedule(markers:TimeMarker[],nodes:NodeView[],cues:Row[],limit:number):Schedule{
 const actors=new Map(nodes.filter(n=>n.entity.kind==='actor').map(n=>[n.node.id,n]));
 const byMinute=new Map<number,Stop>();
 const activities:Activity[]=[];
 function stop(at:number,name:string){
  let point=byMinute.get(at);
  if(!point){point={minute:at,name,choiceMinute:at,branches:new Set()};byMinute.set(at,point);}
  return point;
 }
 for(const marker of markers)if(marker.at_minute<=limit)stop(marker.at_minute,marker.name);
 const scenes=new Map<string,Row[]>();
 for(const cue of cues){
  const actor=actors.get(cue.node)?.entity;
  const at=cue.at_minute;
  if(!actor||at>limit)continue;
  if(cue.kind==='action'){
   stop(at,'角色行动');
   activities.push({id:cue.id,kind:'action',start:at,end:Math.min(Number.MAX_SAFE_INTEGER,at+storyboardDuration(cue)),
    anchor:at,branch:'',label:cue.text,actor:actor.id,actorName:actor.name,speech:[]});
  }else if(cue.kind==='status')stop(at,'状态变化');
  else if(cue.kind==='dialogue'){
   stop(at,'对白');
   const key=JSON.stringify([at,cue.scene,cue.branch]);
   const rows=scenes.get(key);
   if(rows)rows.push(cue);else scenes.set(key,[cue]);
  }
 }
 for(const rows of scenes.values()){
  if(rows[0]!.branch)continue;
  const point=byMinute.get(rows[0]!.at_minute)!;
  const talk=conversation(rows,actors,point.minute);
  activities.push(talk);
  point.choiceMinute=Math.max(point.choiceMinute,talk.end);
 }
 for(const rows of scenes.values()){
  if(!rows[0]!.branch)continue;
  const point=byMinute.get(rows[0]!.at_minute)!;
  point.branches.add(rows[0]!.branch);
  activities.push(conversation(rows,actors,point.choiceMinute));
 }
 return {stops:[...byMinute.values()].sort((a,b)=>a.minute-b.minute),activities:activities.sort((a,b)=>a.start-b.start),limit};
}

export function activeAt(schedule:Schedule,minute:number,choices?:ReadonlyMap<number,string>){
 if(minute>=schedule.limit)return [];
 return schedule.activities.filter(a=>a.start<=minute&&minute<a.end&&(!a.branch||choices?.get(a.anchor)===a.branch));
}

export function speechAt(active:Activity[],minute:number):SpeechRound|undefined{
 const groups:Conversation[]=[],speech=new Map<string,Speech>();
 let round=0;
 for(const activity of active){
  if(!activity.group)continue;
  groups.push(activity.group);
  for(const line of activity.speech){
   if(line.start>minute||minute>=line.end)continue;
   round=Math.max(round,line.round);
   const other=speech.get(line.actor);
   speech.set(line.actor,other?{...other,text:other.text+'\n'+line.text}:line);
  }
 }
 return speech.size?{number:round,speech:[...speech.values()],groups}:undefined;
}
