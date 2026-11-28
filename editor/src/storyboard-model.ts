import {ACTION_MINUTES,validDuration,validActionTiming,type ActionTiming} from '../shared/action-timing.js';
import {isCondition,type Condition} from '../shared/storyboard-status.js';
import {record,type Document,type Row} from './model.js';
import type {SceneObject} from '../shared/scene-objects.js';
import {moduleMinute,clockText,type ModuleTime} from './time.js';

export const GRID=100,CARD_WIDTH=GRID*2,COORDINATE_LIMIT=1000000,MIN_SCALE=.01;
export const TIMELINE_PX_PER_MINUTE=5;
export const TIMELINE_MAJOR_MINUTES=20;

export function clampTimelineStart(start:number,span:number,limit:number){
 return Math.max(0,Math.min(start,limit-span));
}

// Keep native scroll coordinates within browser layout limits, even for an open-ended phase.
export function timelineScrollRange(start:number,span:number,end:number|null,limit:number){
 const page=Math.max(Math.ceil(span),end===null?1440:90*1440);
 const length=Math.min(limit,3*page);
 const first=Math.max(0,Math.min(limit-length,(Math.floor(start/page)-1)*page));
 return {first,length};
}
export type Point={x:number;y:number};
export type View={x:number;y:number;scale:number};
export type GestureOwner={current:'canvas'|'timeline'|null};
export type Board=Row&{phase:string;format_version:1;origin:ModuleTime|null;end_minute?:number|null};
export type BoardNode=Row&{storyboard:string;entity:string;position:Point;hidden:boolean};
export type Cue=Row&ActionTiming&{node:string;track?:string;at_minute:number;kind:'action'|'location'|'dialogue'|'status'|'scene';status?:Condition;scene?:string;round?:number;listeners?:string[];branch?:string;text?:string;location?:string|null};
export type TimeMarker=Row&{storyboard:string;at_minute:number;name:string;track?:string;selected_track?:string;branches?:TimelineBranch[]};
export type BranchCondition={kind:'always'}|{kind:'item';item:string;held:boolean}|{kind:'attribute';attribute:string;op:'gte'|'lte'|'eq';value:number}|{kind:'check';check:string;passed:boolean};
export type TimelineBranch={target:string;condition:BranchCondition};
export type NodeView={node:BoardNode;entity:Row;object?:SceneObject};
export type StorageKind='location'|'actor';
export const belongs=(row:Row,phase:string)=>!row.phase_scope||row.phase_scope.mode==='all'||row.phase_scope.mode==='selected'&&row.phase_scope.phase_ids?.includes(phase);
export const boardFor=(d:Document,phase:string)=>d.storyboards.find(b=>b.phase===phase) as Board|undefined;
export const coordinate=(n:number)=>Math.max(-COORDINATE_LIMIT,Math.min(COORDINATE_LIMIT,n));
export function snapPoint(p:Point,snap=true):Point{return {x:coordinate(snap?Math.round(p.x/GRID)*GRID:p.x),y:coordinate(snap?Math.round(p.y/GRID)*GRID:p.y)};}
export function screenToWorld(p:Point,view:View):Point{return {x:(p.x-view.x)/view.scale,y:(p.y-view.y)/view.scale};}
export function zoomView(view:View,factor:number,anchor:Point):View{
 const scale=Math.max(MIN_SCALE,Math.min(2,view.scale*factor));const ratio=scale/view.scale;
 return {scale,x:anchor.x-(anchor.x-view.x)*ratio,y:anchor.y-(anchor.y-view.y)*ratio};
}
export function vacantPoint(occupied:Point[],kind:string):Point{
 for(let i=0;;i++){
  const x=(i%3)*400+Math.floor(i/3000)*1600,y=Math.floor((i%3000)/3)*800;
  const p=kind==='actor'?{x:200+x,y:300+y}:{x:300+x,y:700+y};
  if(!occupied.some(q=>Math.abs(q.x-p.x)<300&&Math.abs(q.y-p.y)<400))return p;
 }
}
/** 只读临时节点使用可识别的虚拟 ID；第一次写入才分配持久 UUID。 */
export function boardNodes(d:Document,phase:string):NodeView[]{
 const board=boardFor(d,phase);const stored=d.storyboard_nodes.filter(n=>n.storyboard===board?.id) as BoardNode[];
 const byEntity=new Map(stored.map(n=>[n.entity,n]));const occupied=stored.map(n=>n.position);
 return d.entities.filter(e=>['actor','location'].includes(e.kind)&&belongs(e,phase)).map(entity=>{
  let node=byEntity.get(entity.id);
  if(!node){const position=vacantPoint(occupied,entity.kind);occupied.push(position);node={id:'virtual:'+entity.id,storyboard:board?.id||'',entity:entity.id,position,hidden:false};}
  return {node,entity};
 });
}
/** Linked object cards use their source records and the visible location's layout. */
export function objectNodes(nodes:NodeView[],objects:SceneObject[]):NodeView[]{
 const places=new Map(nodes.filter(n=>n.entity.kind==='location'&&!n.node.hidden).map(n=>[n.entity.id,n.node]));
 return objects.flatMap(object=>{
  const anchor=object.links.map(l=>places.get(l.location)).find(Boolean);
  if(!anchor)return [];
  return [{object,entity:object,node:{id:'object:'+object.id,storyboard:anchor.storyboard,entity:object.id,position:anchor.position,hidden:false}}];
 });
}
export function linkSceneObject(d:Document,object:Pick<SceneObject,'id'|'kind'>,location:string){
 const field=object.kind==='information'?'information':'entity';
 if(d.placements.some(p=>p.location===location&&p[field]===object.id))return;
 d.placements.push(record('placements',{location,[field]:object.id}));
}
export function ensureBoard(d:Document,phase:string,materializeNodes=true):Board{
 if(!d.phases.some(p=>p.id===phase))throw Error('当前幕已不存在');
 const visible=materializeNodes?boardNodes(d,phase):[];let board=boardFor(d,phase);
 if(!board){board=record('storyboards',{phase}) as Board;d.storyboards.push(board);}
 for(const {node,entity} of visible)if(node.id.startsWith('virtual:'))d.storyboard_nodes.push(record('storyboard_nodes',{storyboard:board.id,entity:entity.id,position:node.position}));
 return board;
}
export function ensureNode(d:Document,phase:string,entityId:string):BoardNode{
 const board=ensureBoard(d,phase);const entity=d.entities.find(e=>e.id===entityId);
 if(!entity||!['actor','location'].includes(entity.kind)||!belongs(entity,phase))throw Error('对象不在当前幕，请先调整关联阶段');
 return d.storyboard_nodes.find(n=>n.storyboard===board.id&&n.entity===entityId) as BoardNode;
}
export function setNodePosition(d:Document,phase:string,entity:string,position:Point){ensureNode(d,phase,entity).position=snapPoint(position,false);}
export function setHidden(d:Document,phase:string,entity:string,hidden:boolean){
 if(!['actor','location'].includes(d.entities.find(e=>e.id===entity)?.kind))throw Error('只能收纳位置或角色');
 const node=ensureNode(d,phase,entity);node.hidden=hidden;
 if(hidden){
  const boardNodes=new Set(d.storyboard_nodes.filter(n=>n.storyboard===node.storyboard).map(n=>n.id));
  for(const cue of d.storyboard_cues)if(cue.kind==='location'&&boardNodes.has(cue.node)&&(cue.node===node.id||cue.location===entity))cue.location=null;
 }
}
export function maxMinute(origin?:ModuleTime|null){return Number.MAX_SAFE_INTEGER-(moduleMinute(origin||undefined)||0);}
export function validMinute(value:number,origin?:ModuleTime|null){return Number.isSafeInteger(value)&&value>=0&&value<=maxMinute(origin);}
export function addMarker(d:Document,phase:string,at:number,track=''):TimeMarker{
 if(!validMinute(at,boardFor(d,phase)?.origin))throw Error('时间须为有效的非负整数分钟');
 const board=ensureBoard(d,phase,false);
 const existing=d.storyboard_markers.find(m=>m.storyboard===board.id&&(m.track??'')===track&&m.at_minute===at);
 if(existing)return existing as TimeMarker;
 const marker=record('storyboard_markers',{storyboard:board.id,at_minute:at,...(track?{track}:{})}) as TimeMarker;d.storyboard_markers.push(marker);return marker;
}
export function updateMarker(d:Document,id:string,at:number,name:string){
 const marker=d.storyboard_markers.find(m=>m.id===id);if(!marker)throw Error('时间点已不存在');
 if(!validMinute(at,d.storyboards.find(b=>b.id===marker.storyboard)?.origin))throw Error('时间须为有效的非负整数分钟');
 if(name.length>200)throw Error('时间点名称最多 200 字符');
 if(d.storyboard_markers.some(m=>m.id!==id&&m.storyboard===marker.storyboard&&(m.track??'')===(marker.track??'')&&m.at_minute===at))throw Error('该时刻已有时间点');
 marker.at_minute=at;marker.name=name.trim();
}
export function setLocation(d:Document,phase:string,entity:string,at:number,location:string|null,track=''){
 const nodes=boardNodes(d,phase);
 if(location&&nodes.some(n=>[entity,location].includes(n.entity.id)&&n.node.hidden))throw Error('请先将角色和地点放回本幕，再建立关联');
 const node=ensureNode(d,phase,entity);const board=boardFor(d,phase)!;
 if(!validMinute(at,board.origin))throw Error('时间须为有效的非负整数分钟');
 if(d.entities.find(e=>e.id===entity)?.kind!=='actor')throw Error('时间记录只属于角色');
 if(location){if(d.entities.find(e=>e.id===location)?.kind!=='location')throw Error('请选择地点');ensureNode(d,phase,location);}
 const cue=d.storyboard_cues.find(c=>c.node===node.id&&(c.track??'')===track&&c.kind==='location'&&c.at_minute===at);
 if(cue)cue.location=location;else d.storyboard_cues.push(record('storyboard_cues',{node:node.id,kind:'location',at_minute:at,location,...(track?{track}:{})}));
}
export function setActorCondition(d:Document,phase:string,entity:string,at:number,status:Condition,track=''){
 if(!isCondition(status)||!validMinute(at,boardFor(d,phase)?.origin))throw Error('请填写有效的时间与角色状态');
 if(d.entities.find(e=>e.id===entity)?.kind!=='actor')throw Error('状态记录只属于角色');
 const node=ensureNode(d,phase,entity);
 const existing=d.storyboard_cues.find(c=>c.node===node.id&&c.kind==='status'&&c.at_minute===at&&(c.track??'')===track);
 if(existing)existing.status=status;
 else d.storyboard_cues.push(record('storyboard_cues',{node:node.id,kind:'status',at_minute:at,status,...(track?{track}:{})}));
}
export function addAction(d:Document,phase:string,entity:string,at:number,text:string,track='',timing:ActionTiming={}){
 const node=ensureNode(d,phase,entity);
 const duration=timing.duration_minutes===undefined?ACTION_MINUTES:timing.duration_minutes;
 if(!validDuration(duration,ACTION_MINUTES))throw Error('行动至少需要 10 分钟');
 if(!validActionTiming({...timing,duration_minutes:duration},maxMinute(boardFor(d,phase)?.origin)-at))throw Error('行动结束时刻超出有效范围');
 if(!validMinute(at,boardFor(d,phase)?.origin)||!text.trim()||text.length>8000)throw Error('请填写合法的时间与行动正文');
 if(d.entities.find(e=>e.id===entity)?.kind!=='actor')throw Error('时间记录只属于角色');
 const cue=record('storyboard_cues',{node:node.id,at_minute:at,kind:'action',text:text.trim(),...timing,duration_minutes:duration,...(track?{track}:{})});d.storyboard_cues.push(cue);return cue;
}
export function indexCues(cues:Row[]):Map<string,{locations:Cue[];actions:Cue[]}>{
 const index=new Map<string,{locations:Cue[];actions:Cue[]}>();
 for(const cue of cues as Cue[]){if(cue.kind!=='action'&&cue.kind!=='location')continue;let list=index.get(cue.node);if(!list){list={locations:[],actions:[]};index.set(cue.node,list);}list[cue.kind==='location'?'locations':'actions'].push(cue);}
 for(const list of index.values()){list.locations.sort((a,b)=>a.at_minute-b.at_minute);list.actions.sort((a,b)=>a.at_minute-b.at_minute);}
 return index;
}
function upperBound(rows:Cue[],at:number){let low=0,high=rows.length;while(low<high){const middle=Math.floor((low+high)/2);if(rows[middle]!.at_minute<=at)low=middle+1;else high=middle;}return low;}
export function projectNode(index:ReturnType<typeof indexCues>,node:string,at:number){
 const rows=index.get(node);if(!rows)return {location:null as string|null,actions:[] as Cue[],locationCue:undefined as Cue|undefined};
 const locationCue=rows.locations[upperBound(rows.locations,at)-1];
 return {location:locationCue?.location||null,actions:rows.actions.slice(0,upperBound(rows.actions,at)),locationCue};
}
export function relativeTime(minute:number){const h=Math.floor(minute/60),m=minute%60;return '+'+(h?`${h}h`:'')+(m?`${m}m`:h?'':'0h');}
export function timelineText(at:number,origin?:ModuleTime|null,day=false){
 if(!origin)return relativeTime(at);
 const total=moduleMinute(origin)!+at;
 return (day?`第 ${Math.floor(total/1440)+1} 天 `:'')+clockText(total%1440);
}
function rulerTick(at:number,step:number,origin?:ModuleTime|null,boundary=false){
 const total=(moduleMinute(origin??undefined)??0)+at;
 const dayNumber=Math.floor(total/1440)+1;
 const showDay=origin&&(total%1440===0||(boundary&&dayNumber!==origin.day));
 const label=!origin&&step>=1440&&at%1440===0?`+${at/1440}天`:timelineText(at,origin);
 return {at,label,day:showDay?`第 ${dayNumber} 天`:''};
}
export function timelineTicks(start:number,span:number,step:number,origin?:ModuleTime|null){
 const base=moduleMinute(origin||undefined)||0;const left=Math.ceil(start);const remainder=(base%step+left%step)%step;
 const first=left+(remainder===0?0:step-remainder);const end=Math.min(maxMinute(origin),start+span);const ticks=[];
 for(let i=0;i<200;i++){const at=first+i*step;if(at>end||!Number.isSafeInteger(at))break;ticks.push(rulerTick(at,step,origin));}
 return ticks;
}
export function phaseTimelineTicks(start:number,span:number,end:number|null,origin?:ModuleTime|null){
 const step=TIMELINE_MAJOR_MINUTES,margin=64/TIMELINE_PX_PER_MINUTE;
 const ticks=timelineTicks(start,span,step,origin).filter(tick=>tick.at>=margin&&(end===null||end-tick.at>=margin));
 if(start===0&&(end===null||end===0||end>=margin))ticks.unshift(rulerTick(0,step,origin,true));
 if(end!==null&&end>0&&end>=start&&end-start<=span)ticks.push(rulerTick(end,step,origin,true));
 return ticks;
}
export function cueDestination(d:Document,collection:string,row:Row){
 if(collection==='encounters')return {page:'storyboard' as const,storyboardPhase:row.phase as string,selected:row.location as string,storyboardInspect:row.location as string};
 const node=collection==='storyboard_cues'?d.storyboard_nodes.find(n=>n.id===row.node):collection==='storyboard_nodes'?row:undefined;
 const board=collection==='storyboards'?row:d.storyboards.find(b=>b.id===(collection==='storyboard_markers'?row.storyboard:node?.storyboard));
 return board?{page:'storyboard' as const,storyboardPhase:board.phase as string,selected:node?.entity||'',storyboardMinute:['storyboard_cues','storyboard_markers'].includes(collection)?row.at_minute as number:undefined,storyboardInspect:collection==='storyboards'?'board':node?.entity}:undefined;
}

export const LOCATION_WIDTH=224, LOCATION_HEIGHT=126;
export const LOCATION_WITH_NAME_HEIGHT=LOCATION_HEIGHT+32;
export const OBJECT_WIDTH=172, OBJECT_HEIGHT=150;

export function currentArrival(index:ReturnType<typeof indexCues>,node:string,minute:number){
 const locations=index.get(node)?.locations;
 if(!locations)return;
 let i=upperBound(locations,minute)-1;
 const destination=locations[i]?.location;
 if(!destination)return;
 while(i>0&&locations[i-1]!.location===destination)i--;
 return locations[i];
}

function clearance(direction:Point,width:number,height:number){
 return Math.min(width/Math.abs(direction.x),height/Math.abs(direction.y));
}

export function connectionPath(card:Point,height:number,target:Point,clipLocation=true){
 const center={x:card.x+CARD_WIDTH/2,y:card.y+height/2};
 const dx=target.x-center.x,dy=target.y-center.y;
 if(!dx&&!dy)return null;
 const cardFraction=clearance({x:dx,y:dy},CARD_WIDTH/2,height/2);
 return lineToLocation(center,target,cardFraction,clipLocation);
}
export function objectConnectionPath(card:Point,target:Point,clipLocation=true){
 const rx=OBJECT_WIDTH/2,ry=OBJECT_HEIGHT/2,center={x:card.x+rx,y:card.y+ry};
 const dx=Math.abs(target.x-center.x),dy=Math.abs(target.y-center.y);
 if(!dx&&!dy)return null;
 // Intersect the ray with the horizontal edge or the sloped edge of the hexagon.
 return lineToLocation(center,target,Math.min(ry/dy,1/(dx/rx+dy/(2*ry))),clipLocation);
}
function lineToLocation(center:Point,target:Point,cardFraction:number,clipLocation:boolean){
 const dx=target.x-center.x,dy=target.y-center.y;
 const locationFraction=clipLocation?clearance({x:dx,y:dy},LOCATION_WIDTH/2,LOCATION_HEIGHT/2):0;
 if(cardFraction+locationFraction>=1)return null;
 const a={x:center.x+dx*cardFraction,y:center.y+dy*cardFraction};
 const b={x:target.x-dx*locationFraction,y:target.y-dy*locationFraction};
 return {d:`M ${a.x} ${a.y} L ${b.x} ${b.y}`,from:a,to:b,middle:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}};
}

/** 通道箭头紧邻地点图标边缘，与拖动预览共用世界坐标。 */
export function locationPath(from:Point,to:Point){
 const dx=to.x-from.x,dy=to.y-from.y,length=Math.hypot(dx,dy);
 if(!length)return null;
 const ux=dx/length,uy=dy/length;
 const offset=clearance({x:ux,y:uy},LOCATION_WIDTH/2,LOCATION_HEIGHT/2)+4;
 if(length<=2*offset)return null;
 const a={x:from.x+ux*offset,y:from.y+uy*offset},b={x:to.x-ux*offset,y:to.y-uy*offset};
 const arrow=(tip:Point,direction:number)=>{const x=ux*direction,y=uy*direction;return `${tip.x-x*9-y*4},${tip.y-y*9+x*4} ${tip.x},${tip.y} ${tip.x-x*9+y*4},${tip.y-y*9-x*4}`;};
 return {d:`M ${a.x} ${a.y} L ${b.x} ${b.y}`,start:arrow(a,-1),end:arrow(b,1),middle:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}};
}
