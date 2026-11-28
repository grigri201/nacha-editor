import {frameParent} from './dsh-frame';
import {editorResource} from './api';
import {useCallback,useEffect,useImperativeHandle,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {DotsSixVertical,DotsThree,User,Plus,Minus,CornersOut,Crosshair,LinkSimple,MapPin} from '@phosphor-icons/react';
import {conditionLabels,type Condition} from '../shared/storyboard-status';
import {initialCondition} from '../shared/storyboard-scene';
import {useStoryboardMotion,type MotionTarget} from './storyboard-motion';
import type {SpeechRound} from './storyboard-speech';
import {arrangeConversations,layoutStoryboard,nodeBounds,placeRelationCaption,type ActorOffsets} from './storyboard-layout';
import {IconButton} from './controls';
import {ObjectCard} from './storyboard-objects';
import {shortLabel,type linkLabels,type LinkNote} from './storyboard-link-labels';
import {annotationLines,StoryboardRelation} from './storyboard-relation';
import {type Document,type Row} from './model';
import {currentArrival,CARD_WIDTH,GRID,MIN_SCALE,LOCATION_HEIGHT,LOCATION_WIDTH,LOCATION_WITH_NAME_HEIGHT,OBJECT_WIDTH,OBJECT_HEIGHT,connectionPath,objectConnectionPath,locationPath,coordinate,snapPoint,screenToWorld,zoomView,type GestureOwner,type NodeView,type Point,type View,type StorageKind,type indexCues} from './storyboard-model';

type Gesture={kind:'pan'|'node'|'connect';pointer:number;client:Point;view:View;entity?:string;position?:Point;moved:boolean;stored?:boolean};
type Settling={entity:string;from:Point;to:Point;frame:number;started?:number};
export type StoryboardCanvasHandle={positionOf:(id:string)=>Point|undefined;startStoredDrag:(e:React.PointerEvent,node:NodeView)=>void;
 camera:()=>View;zoomTo:(scale:number)=>void;focusDialogue:()=>void};
type Props={labels:ReturnType<typeof linkLabels>;children:React.ReactNode;activeActors:Set<string>;conditions:Map<string,Condition>;frame?:SpeechRound;playback:'playing'|'paused'|'complete'|undefined;offsets?:ActorOffsets;onOffset:(actor:string,location:string,offset:Point)=>void;ref?:React.Ref<StoryboardCanvasHandle>;onRestore:(id:string,p:Point)=>void;gestureOwner:GestureOwner;d:Document;nodes:NodeView[];index:ReturnType<typeof indexCues>;minute:number;view?:View;selected:string;onView:(v?:View)=>void;onSelect:(id:string)=>void;onEdit:(id:string)=>void;onOpenPath:(id:string)=>void;onMove:(id:string,p:Point)=>void;onHide:(id:string)=>void;onConnect:(actor:string,location:string)=>void;onStorageHover:(kind:StorageKind|null)=>void};
export function StoryboardCanvas(p:Props){
 const footer=useRef<HTMLElement>(null);
 useLayoutEffect(()=>{
  const parent=frameParent(),el=footer.current;
  if(!parent||!el)return;
  const send=(height:number)=>window.parent.postMessage({channel:'solo-trpg-storyboard',type:'footer',height},parent);
  const measure=()=>send(el.offsetHeight);
  const observer=new ResizeObserver(measure);
  observer.observe(el);measure();
  return ()=>{observer.disconnect();send(0);};
 },[]);
 const root=useRef<HTMLDivElement>(null);const gesture=useRef<Gesture|null>(null);const [preview,setPreview]=useState<{entity:string;position:Point}|null>(null);const [connecting,setConnecting]=useState<string|null>(null);const [end,setEnd]=useState<Point|null>(null);const [heights,setHeights]=useState<Record<string,number>>({});
 const [motionReset,setMotionReset]=useState(0);
 const suppressDragClick=useRef(false);
 const settling=useRef<Settling|null>(null);
 const stopSettling=useCallback(()=>{if(settling.current)window.cancelAnimationFrame(settling.current.frame);settling.current=null;},[]);
 const cancel=useCallback(()=>{stopSettling();setMotionReset(value=>value+1);if(p.gestureOwner.current==='canvas')p.gestureOwner.current=null;gesture.current=null;setPreview(null);setConnecting(null);setEnd(null);p.onStorageHover(null);},[p.onStorageHover,stopSettling]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')cancel();};window.addEventListener('keydown',key);window.addEventListener('blur',cancel);return()=>{stopSettling();window.removeEventListener('keydown',key);window.removeEventListener('blur',cancel);if(p.gestureOwner.current==='canvas')p.gestureOwner.current=null;};},[cancel,stopSettling]);
 useEffect(()=>{const motion=settling.current;if(!motion)return;const node=p.nodes.find(n=>n.entity.id===motion.entity)?.node;if(!node||node.hidden||node.position.x!==motion.to.x||node.position.y!==motion.to.y){stopSettling();setPreview(null);}},[p.nodes,stopSettling]);
 const visible=p.nodes.filter(n=>!n.node.hidden||preview?.entity===n.entity.id);const ids=visible.map(n=>n.entity.id).join('|');
 useEffect(()=>{if(gesture.current?.entity&&!visible.some(n=>n.entity.id===gesture.current!.entity)||connecting&&!visible.some(n=>n.entity.id===connecting))cancel();},[ids,connecting,cancel]);
 const [locationHeights,setLocationHeights]=useState<Record<string,number>>({});
 useLayoutEffect(()=>{
  const elements=[...root.current!.querySelectorAll<HTMLElement>('.sb-location')];
  const report=()=>{
   const next=Object.fromEntries(elements.map(el=>[el.dataset.sbNode!,el.offsetHeight||LOCATION_WITH_NAME_HEIGHT]));
   setLocationHeights(previous=>Object.keys(previous).length===elements.length&&Object.entries(next).every(([id,height])=>previous[id]===height)?previous:next);
  };
  const observer=new ResizeObserver(report);elements.forEach(el=>observer.observe(el));report();
  return ()=>observer.disconnect();
 },[ids]);
 const cueOrder=useMemo(()=>new Map(p.d.storyboard_cues.map((cue,i)=>[cue.id,i])),[p.d.storyboard_cues]);
 const height=(n:NodeView)=>heights[n.entity.id]||300;
 const relations=useMemo(()=>{
  const places=new Map(p.nodes.filter(n=>n.entity.kind==='location'&&!n.node.hidden).map(n=>[n.entity.id,n.entity.name]));
  const result=new Map<string,Map<string,{place:string;notes:LinkNote[]}>>();
  for(const {node,entity,object} of p.nodes){
   if(node.hidden||entity.kind==='location')continue;
   const arrival=entity.kind==='actor'?currentArrival(p.index,node.id,p.minute):undefined;
   const hasCue=(p.index.get(node.id)?.locations[0]?.at_minute??Infinity)<=p.minute;
   const locations=object?object.links.map(l=>l.location):arrival?.location?[arrival.location]:hasCue?[]:p.labels.arrivals.get(entity.id)??[];
   const edges=new Map<string,{place:string;notes:LinkNote[]}>();
   for(const location of locations){
    if(!places.has(location))continue;
    const notes=p.labels.at(entity.id,location);
    const branch=arrival?p.labels.branches.filter(b=>b.minute<=arrival.at_minute).map(b=>b.note):[];
    edges.set(location,{place:places.get(location),notes:branch.length?[...branch,...notes]:notes});
   }
   result.set(entity.id,edges);
  }
  return result;
 },[p.nodes,p.index,p.minute,p.labels]);
 const layout=useMemo(()=>layoutStoryboard(p.nodes,p.index,p.minute,cueOrder,heights,locationHeights,p.offsets,(id,location)=>{
  const captions=annotationLines(relations.get(id)?.get(location)?.notes??[]);
  if(captions.length)return {width:Math.max(...captions.map(s=>Array.from(s).length))*13+22,height:captions.length*16+36};
 }),[p.nodes,p.index,p.minute,cueOrder,heights,locationHeights,p.offsets,relations]);
 const latestLayout=useRef(layout);
 useLayoutEffect(()=>{latestLayout.current=layout;},[layout]);
 const {destinations}=layout;
 const positions=useMemo(()=>{
  if(!p.frame)return layout.positions;
  const locations=new Map<string,string>();
  for(const n of p.nodes){
   const arrival=currentArrival(p.index,n.node.id,p.minute);
   if(arrival?.location)locations.set(n.entity.id,arrival.location);
  }
  return arrangeConversations(layout.positions,p.nodes,p.frame.groups,locations,heights,locationHeights);
 },[layout,p.nodes,p.index,p.minute,p.frame,heights,locationHeights]);
 const targets=useMemo(()=>{
  const result=new Map<string,MotionTarget>();
  for(const {entity,node} of p.nodes)if(!node.hidden)result.set(entity.id,{...(positions.get(entity.id)??node.position),actor:entity.kind==='actor',linked:destinations.has(entity.id),height:heights[entity.id]??300});
  return result;
 },[p.nodes,positions,destinations,heights]);
 const driver=preview&&targets.get(preview.entity)?.actor?preview:null;
 const moving=useStoryboardMotion(targets,driver,p.playback,p.minute,motionReset);
 const pointOf=(id:string)=>preview?.entity===id?preview.position:moving.get(id)??positions.get(id);
 const position=(n:NodeView)=>{
  const id=n.entity.id,point=pointOf(id)??n.node.position;
  const parent=destinations.get(id);
  if(!preview||parent!==preview.entity)return point;
  const anchor=moving.get(parent)??positions.get(parent)!;
  return {x:point.x+preview.position.x-anchor.x,y:point.y+preview.position.y-anchor.y};
 };
 const [viewport,setViewport]=useState({width:0,height:0});
 useLayoutEffect(()=>{
  const el=root.current!;
  const measure=()=>{
   const {width,height}=el.getBoundingClientRect();
   setViewport(old=>old.width===width&&old.height===height?old:{width,height});
  };
  measure();
  const observer=new ResizeObserver(measure);observer.observe(el);
  return ()=>observer.disconnect();
 },[]);
 function overview():View{
  const linkedPlaces=new Set(visible.flatMap(n=>n.object?.links.map(l=>l.location)??[]));
  const cards=visible.filter(n=>n.entity.kind==='actor'||n.object||linkedPlaces.has(n.entity.id));
  const subjects=cards.length?cards:visible;
  const {width,height}=viewport;
  if(!subjects.length||!width||!height)return {x:0,y:0,scale:1};
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  const speakers=new Set(p.frame?.speech.map(line=>line.actor));
  for(const n of subjects){
   const {x,y}=position(n),id=n.entity.id;
   if(n.object){
    left=Math.min(left,x);right=Math.max(right,x+OBJECT_WIDTH);
    top=Math.min(top,y);bottom=Math.max(bottom,y+OBJECT_HEIGHT);
   }else if(n.entity.kind==='actor'){
    const speaking=speakers.has(id);
    left=Math.min(left,x-(speaking?24:0));right=Math.max(right,x+CARD_WIDTH+(speaking?24:0));
    top=Math.min(top,y-(speaking?240:0));bottom=Math.max(bottom,y+(heights[id]??300));
   }else{
    left=Math.min(left,x-LOCATION_WIDTH/2);right=Math.max(right,x+LOCATION_WIDTH/2);
    top=Math.min(top,y-LOCATION_HEIGHT/2);bottom=Math.max(bottom,y-LOCATION_HEIGHT/2+(locationHeights[id]??LOCATION_WITH_NAME_HEIGHT));
   }
  }
  // The canvas stops above the footer. Keep the phase strip and storage tools clear.
  const side=Math.min(width*.22,145),start=Math.min(height*.22,100),end=height-16;
  const scale=Math.min(1,(width-2*side)/(right-left),(end-start)/(bottom-top));
  return {scale,x:width/2-(left+right)*scale/2,y:(start+end)/2-(top+bottom)*scale/2};
 }
 const view=p.view??gesture.current?.view??overview();
 const focusSpeech=(force=false)=>{
  const rect=root.current?.getBoundingClientRect();
  if(!rect||!p.frame)return;
  const speaker=p.frame.speech.find(line=>positions.has(line.actor));
  if(!speaker)return;
  const group=p.frame.groups.find(g=>g.members.includes(speaker.actor));
  const home=destinations.get(speaker.actor);
  const members=(group?.members??[speaker.actor]).filter(id=>positions.has(id)&&destinations.get(id)===home);
  const limits=(ids:string[])=>{
   const points=ids.map(id=>positions.get(id)!);
   return {left:Math.min(...points.map(v=>v.x))-24,right:Math.max(...points.map(v=>v.x))+CARD_WIDTH+24,
    top:Math.min(...points.map(v=>v.y))-150,bottom:Math.max(...ids.map(id=>positions.get(id)!.y+(heights[id]??300)))};
  };
  const top=Math.min(rect.height*.22,100),bottom=rect.height-16;
  const margin=rect.width<720?32:100;
  const fitScale=(b:ReturnType<typeof limits>)=>Math.min((rect.width-2*margin)/(b.right-b.left),(bottom-top)/(b.bottom-b.top));
  let box=limits(members);
  if(fitScale(box)<.55)box=limits([speaker.actor]);
  const scale=Math.max(MIN_SCALE,Math.min(force?1:view.scale,fitScale(box)));
  if(!force&&scale===view.scale&&box.left*scale+view.x>=margin&&box.right*scale+view.x<=rect.width-margin&&box.top*scale+view.y>=top&&box.bottom*scale+view.y<=bottom)return;
  p.onView({scale,x:rect.width/2-(box.left+box.right)*scale/2,y:(top+bottom)/2-(box.top+box.bottom)*scale/2});
 };
 const previousFrame=useRef(p.frame);
 useLayoutEffect(()=>{
  if(p.view&&previousFrame.current!==p.frame&&!gesture.current)focusSpeech();
  previousFrame.current=p.frame;
 },[p.frame,p.view]);
 const placeLinked=(entity:string,point:Point)=>{
  const location=destinations.get(entity);
  if(!location)return false;
  const anchor=pointOf(location)!;
  const object=p.nodes.find(n=>n.entity.id===entity)?.object;
  const width=object?OBJECT_WIDTH:CARD_WIDTH,height=object?OBJECT_HEIGHT:heights[entity]??300;
  p.onOffset(entity,location,{x:point.x+width/2-anchor.x,y:point.y+height/2-anchor.y});
  return true;
 };
 const settle=(entity:string,from:Point,to:Point)=>{
  stopSettling();
  if(from.x===to.x&&from.y===to.y||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){setPreview(null);return;}
  const motion:Settling={entity,from,to,frame:0};settling.current=motion;setPreview({entity,position:from});
  const frame=(now:number)=>{if(settling.current!==motion)return;motion.started??=now;const progress=Math.min(1,(now-motion.started)/180),ease=1-(1-progress)**3;
   if(progress===1){settling.current=null;setPreview(null);return;}
   const destination=latestLayout.current.positions.get(entity)??to;
   setPreview({entity,position:{x:from.x+(destination.x-from.x)*ease,y:from.y+(destination.y-from.y)*ease}});motion.frame=window.requestAnimationFrame(frame);
  };motion.frame=window.requestAnimationFrame(frame);
 };
 const local=(client:Point)=>{const r=root.current!.getBoundingClientRect();return {x:client.x-r.left,y:client.y-r.top};};
 const start=(e:React.PointerEvent,kind:Gesture['kind'],node?:NodeView,stored=false)=>{
  if(e.button!==0)return;e.preventDefault();e.stopPropagation();if(gesture.current||p.gestureOwner.current)return;p.gestureOwner.current='canvas';suppressDragClick.current=false;
  let point=node?{...position(node)}:undefined;if(stored&&node){point=screenToWorld(local({x:e.clientX,y:e.clientY}),view);if(node.entity.kind==='actor')point={x:point.x-CARD_WIDTH/2,y:point.y-30};}stopSettling();setPreview(kind==='node'&&node?{entity:node.entity.id,position:point!}:null);
  gesture.current={kind,pointer:e.pointerId,client:{x:e.clientX,y:e.clientY},view,entity:node?.entity.id,position:point,moved:false,stored};
  const target=e.target as Element;
  const captureTarget=kind==='pan'?target.closest('[data-sb-path],[data-sb-relation]'):!stored&&kind==='node'?target.closest('button,article'):null;
  (captureTarget??root.current)?.setPointerCapture(e.pointerId);if(node)p.onSelect(node.entity.id);if(kind==='connect'){setConnecting(node!.entity.id);setEnd(screenToWorld(local({x:e.clientX,y:e.clientY}),view));}
 };
 useImperativeHandle(p.ref,()=>({positionOf:pointOf,startStoredDrag:(e,node)=>start(e,'node',node,true),
  camera:()=>view,zoomTo:scale=>zoom(scale/view.scale),focusDialogue:()=>focusSpeech(true)}));
 const hit=(e:React.PointerEvent)=>document.elementFromPoint?.(e.clientX,e.clientY);
 const storageTarget=(target:Element|null|undefined,entity?:string):StorageKind|null=>{
  const kind=p.nodes.find(n=>n.entity.id===entity)?.entity.kind;
  return (kind==='actor'||kind==='location')&&target?.closest('[data-sb-storage]')?.getAttribute('data-sb-storage')===kind?kind:null;
 };
 const finish=(e:React.PointerEvent)=>{
  const g=gesture.current;if(!g||g.pointer!==e.pointerId)return;gesture.current=null;p.gestureOwner.current=null;
  const target=hit(e);const location=target?.closest('[data-sb-location]')?.getAttribute('data-sb-location');setPreview(null);
  if(g.moved&&g.kind!=='connect')suppressDragClick.current=true;
  if(g.kind==='node'&&g.moved&&g.entity){
   if(g.stored&&!target?.closest('.sb-canvas')){}
   else if(target?.closest('[data-sb-storage]')){if(storageTarget(target,g.entity))p.onHide(g.entity);}
   else {const released=snapPoint({x:g.position!.x+(e.clientX-g.client.x)/g.view.scale,y:g.position!.y+(e.clientY-g.client.y)/g.view.scale},false);
    if(!placeLinked(g.entity,released)){const target=snapPoint(released);(g.stored?p.onRestore:p.onMove)(g.entity,target);settle(g.entity,released,target);}
   }
  }
  if(g.kind==='connect'&&g.entity&&location){p.onConnect(g.entity,location);setConnecting(null);setEnd(null);}else if(g.kind==='connect'&&g.moved){setConnecting(null);setEnd(null);}
  p.onStorageHover(null);
 };
 const zoom=(factor:number)=>{if(gesture.current)return;const rect=root.current?.getBoundingClientRect();if(rect)p.onView(zoomView(view,factor,{x:rect.width/2,y:rect.height/2}));};
 const occupied=visible.map(n=>nodeBounds(n,position(n),height(n),locationHeights[n.entity.id]??LOCATION_WITH_NAME_HEIGHT));
 const visiblePlaces=new Map(visible.filter(n=>n.entity.kind==='location').map(n=>[n.entity.id,n]));
 const paths=p.d.paths.flatMap(edge=>{
  const from=visiblePlaces.get(edge.from),to=visiblePlaces.get(edge.to);
  if(!from||!to)return [];
  const line=locationPath(position(from),position(to));
  if(!line)return [];
  const requirements=p.labels.paths.get(edge.id)??[];
  const caption=[edge.name,...requirements.map(r=>shortLabel(r,32))].filter(Boolean).join(' · ');
  if(caption){
   const width=Array.from(caption).length*12+8;
   occupied.push({x:line.middle.x-width/2,y:line.middle.y-23,width,height:16});
  }
  return [{edge,from,to,line,requirements,caption}];
 });
 const drawRelations=(n:NodeView)=>Array.from(relations.get(n.entity.id)??[],([location,{place,notes}])=>{
  const target=pointOf(location);
  if(!target)return null;
  const line=n.object?objectConnectionPath(position(n),target):connectionPath(position(n),height(n),target);
  const captions=annotationLines(notes);
  return line&&<StoryboardRelation key={n.entity.id+':'+location} line={placeRelationCaption(line,captions,occupied)} captions={captions} id={n.entity.id} location={location}
    object={!!n.object} selected={p.selected===n.entity.id||p.selected===location} title={place+' ↔ '+n.entity.name} notes={notes}/>;
 });
 useEffect(()=>{const el=root.current;if(!el)return;const wheel=(e:WheelEvent)=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();if(!gesture.current){const r=el.getBoundingClientRect();p.onView(zoomView(view,e.deltaY>0?.92:1.08,{x:e.clientX-r.left,y:e.clientY-r.top}));}};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);},[view,p.onView]);
 return <><div ref={root} className={'sb-canvas '+(connecting?'is-connecting':'')} aria-label="故事板画布" onClickCapture={e=>{if(suppressDragClick.current&&e.detail>0){suppressDragClick.current=false;e.preventDefault();e.stopPropagation();}}} onPointerDownCapture={()=>{suppressDragClick.current=false;}} style={{backgroundSize:`${GRID*view.scale}px ${GRID*view.scale}px`,backgroundPosition:`${view.x}px ${view.y}px`}} onPointerDown={e=>{if(e.target===e.currentTarget||((e.target as Element).closest('.sb-world')&&!(e.target as Element).closest('[data-sb-node],button'))){if(connecting)cancel();start(e,'pan');}}} onPointerMove={e=>{
  const g=gesture.current;if(!g){if(connecting)setEnd(screenToWorld(local({x:e.clientX,y:e.clientY}),view));return;}if(g.pointer!==e.pointerId)return;
  const dx=e.clientX-g.client.x,dy=e.clientY-g.client.y;if(Math.hypot(dx,dy)>4)g.moved=true;if(!g.moved)return;
  if(g.kind==='pan')p.onView({...g.view,x:g.view.x+dx,y:g.view.y+dy});
  if(g.kind==='node'){setPreview({entity:g.entity!,position:snapPoint({x:g.position!.x+dx/g.view.scale,y:g.position!.y+dy/g.view.scale},false)});p.onStorageHover(storageTarget(hit(e),g.entity));}
  if(g.kind==='connect')setEnd(screenToWorld(local({x:e.clientX,y:e.clientY}),view));
 }} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={()=>{if(gesture.current)cancel();}}>
  <div className="sb-world" style={{transform:`translate(${view.x}px,${view.y}px) scale(${view.scale})`}}>
   <svg className="sb-paths" width="1" height="1" aria-label="地点通道">{paths.map(({edge,from,to,line,requirements,caption})=>{
    const conditional=requirements.length>0;
    const label=[from.entity.name+' '+(edge.direction==='both'?'↔':'→')+' '+to.entity.name,edge.name,...requirements].filter(Boolean).join(' · ');
    const open=p.selected===edge.id;
    return <g key={edge.id} data-sb-path={edge.id} role="button" tabIndex={0} aria-label={label} aria-expanded={open}
      aria-controls={open?'sb-path-inspector':undefined} className={(conditional?'conditional ':'')+(open||[edge.from,edge.to].includes(p.selected)?'selected':'')}
      onClick={()=>p.onOpenPath(edge.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();p.onOpenPath(edge.id);}}}>
      <title>{label}</title><path className="sb-path-hit" d={line.d}/><path className="sb-path-line" d={line.d}/>
      <polyline points={line.end}/>{edge.direction==='both'&&<polyline points={line.start}/>}
      <text x={line.middle.x} y={line.middle.y-10} textAnchor="middle">{caption}</text>
    </g>;
   })}</svg>
   <svg className="sb-object-connections" role="group" aria-label="地点与交互对象连线" width="1" height="1">
    {visible.filter(n=>n.object).flatMap(drawRelations)}
   </svg>
   <svg className="sb-connections" role="group" aria-label="地点与角色连线" width="1" height="1">
    {visible.filter(n=>n.entity.kind==='actor').flatMap(drawRelations)}
    {connecting&&end&&(()=>{
     const actor=visible.find(n=>n.entity.id===connecting);
     const line=actor&&(actor.object?objectConnectionPath(position(actor),end,false):connectionPath(position(actor),height(actor),end,false));
     return line&&<path className="pending" d={line.d}/>;
    })()}
   </svg>
   {visible.map(n=>{
    const point=position(n);
    if(n.object)return <ObjectCard key={n.entity.id} object={n.object} moduleId={p.d.id} point={point}
      selected={p.selected===n.entity.id} onDrag={e=>start(e,'node',n)} onNudge={e=>nudge(e,n)}
      onConnect={e=>start(e,'connect',n)} onEdit={()=>p.onEdit(n.entity.id)}/>;
    if(n.entity.kind==='location'){
     const asset=p.d.assets.find(a=>a.id===n.entity.scene_image_asset);
     return <div key={n.entity.id} data-sb-node={n.entity.id} data-sb-location={n.entity.id}
      className={'sb-location '+(p.selected===n.entity.id?'selected':'')}
      style={{left:point.x,top:point.y,width:LOCATION_WIDTH,marginTop:-LOCATION_HEIGHT/2}}>
      <button aria-label={'地点：'+n.entity.name} className="sb-location-icon" style={{height:LOCATION_HEIGHT}}
       onPointerDown={e=>{if(!connecting)start(e,'node',n);}} onKeyDown={e=>nudge(e,n)}
       onClick={()=>{if(connecting){p.onConnect(connecting,n.entity.id);setConnecting(null);setEnd(null);}else p.onEdit(n.entity.id);}}>
       <LocationArtwork key={asset?.file_id} src={asset?.file_id&&editorResource(`/api/modules/${p.d.id}/files/${asset.file_id}`)}/>
      </button>
      <button className="sb-location-name" onClick={()=>p.onEdit(n.entity.id)}>{n.entity.name}</button>
     </div>;
    }
    return <ActorCard key={n.entity.id} d={p.d} entity={n.entity} condition={p.conditions.get(n.entity.id)} active={p.activeActors.has(n.entity.id)} position={point} selected={p.selected===n.entity.id} linked={destinations.has(n.entity.id)} dragging={gesture.current?.kind==='node'&&gesture.current.entity===n.entity.id} onHeight={height=>setHeights(v=>v[n.entity.id]===height?v:{...v,[n.entity.id]:height})} onDrag={e=>start(e,'node',n)} onSelect={()=>p.onSelect(n.entity.id)} onEdit={()=>p.onEdit(n.entity.id)} onConnect={e=>start(e,'connect',n)} onKeyDown={e=>nudge(e,n)}/>;})}
   {p.frame?.speech.map(line=>{
    const speaker=visible.find(n=>n.entity.id===line.actor);
    if(!speaker)return null;
    const point=position(speaker);
    return <div className="sb-speech" key={line.actor} role="group" aria-label={line.name+'的对白'} style={{left:point.x+CARD_WIDTH/2,top:point.y-8}} onPointerDown={e=>e.stopPropagation()}>
     <div tabIndex={0} className="sb-speech-text">{line.text}</div>
    </div>;
   })}
  </div>
 </div>
 <footer ref={footer} className="sb-bottom-bar" aria-label="故事板控制栏">
  {p.children}
  <div className="sb-canvas-controls" role="group" aria-label="摄像头操控">{p.frame&&<IconButton icon={Crosshair} label="定位对白" onClick={()=>focusSpeech(true)}/>}<IconButton icon={CornersOut} label="适应画布" onClick={()=>p.onView(undefined)}/><div className="sb-zoom"><IconButton icon={Minus} label="缩小画布" onClick={()=>zoom(.8)}/><button onClick={()=>{const r=root.current?.getBoundingClientRect();if(r)p.onView(zoomView(view,1/view.scale,{x:r.width/2,y:r.height/2}));}} aria-label="恢复百分之百缩放">{Math.round(view.scale*100)}%</button><IconButton icon={Plus} label="放大画布" onClick={()=>zoom(1.25)}/></div></div>
 </footer></>;
 function nudge(e:React.KeyboardEvent,n:NodeView){const delta:Record<string,Point>={ArrowLeft:{x:-1,y:0},ArrowRight:{x:1,y:0},ArrowUp:{x:0,y:-1},ArrowDown:{x:0,y:1}};const d=delta[e.key];if(!d)return;e.preventDefault();const step=GRID*(e.shiftKey?5:1);const point={x:coordinate(position(n).x+d.x*step),y:coordinate(position(n).y+d.y*step)};if(!placeLinked(n.entity.id,point))p.onMove(n.entity.id,snapPoint(point));}
}
function LocationArtwork({src}:{src?:string}){
 const [failed,setFailed]=useState(false);
 return src&&!failed?<img src={src} alt="" draggable={false} onError={()=>setFailed(true)}/>:<MapPin size={32} aria-hidden/>;
}
function ActorCard({d,entity,condition,active,position,selected,linked,dragging,onHeight,onDrag,onSelect,onEdit,onConnect,onKeyDown}:{d:Document;entity:Row;condition?:Condition;active:boolean;position:Point;selected:boolean;linked:boolean;dragging:boolean;onHeight:(h:number)=>void;onDrag:(e:React.PointerEvent)=>void;onSelect:()=>void;onEdit:()=>void;onConnect:(e:React.PointerEvent)=>void;onKeyDown:(e:React.KeyboardEvent)=>void}){
 const ref=useRef<HTMLElement>(null);const [broken,setBroken]=useState(false);const asset=d.assets.find(a=>a.id===entity.portrait_asset);const heightCallback=useRef(onHeight);heightCallback.current=onHeight;
 useEffect(()=>setBroken(false),[asset?.file_id]);
 useLayoutEffect(()=>{const el=ref.current;if(!el)return;const report=()=>heightCallback.current(el.offsetHeight||300);report();const observer=new ResizeObserver(report);observer.observe(el);return()=>observer.disconnect();},[]);
 const current=condition??initialCondition(entity.initial);
 const state=current==='normal'&&active?'active':current;
 const label=state==='active'?'正在行动或说话':conditionLabels[state];
 return <article ref={ref} data-sb-node={entity.id} data-status={state} aria-description={label} title={label} className={'sb-actor '+(selected?'selected ':'')+(dragging?'dragging':'')} style={{left:position.x,top:position.y,width:CARD_WIDTH}} onPointerDown={e=>{if(!(e.target as Element).closest('.sb-port,.icon-btn,.sb-drag'))onDrag(e);}} onClick={e=>{if(!(e.target as Element).closest('button'))onEdit();else onSelect();}} aria-label={'角色：'+entity.name}>
  <header><button className="sb-drag" aria-label={'移动角色 '+entity.name} title={linked?'拖动调整角色在此地点的站位，也可拖入角色收纳箱':undefined} onPointerDown={onDrag} onKeyDown={onKeyDown}><DotsSixVertical size={20}/></button><IconButton icon={DotsThree} label={'编辑角色记录 '+entity.name} onClick={onEdit}/></header>
  <button className="sb-portrait" onClick={onEdit} aria-label={'查看角色详情 '+entity.name}>{asset&&!broken?<img src={editorResource(`/api/modules/${d.id}/files/${asset.file_id}`)} alt={entity.name} draggable={false} onError={()=>setBroken(true)}/>:<User size={44} weight="thin" aria-hidden/>}</button>
  <div className="sb-actor-body"><button className="sb-actor-name" onClick={onEdit}>{entity.name||'未命名角色'}</button></div>
  <button className="sb-port" aria-label={'关联地点 '+entity.name} onPointerDown={onConnect} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onEdit();}}}><LinkSimple size={13}/></button>
 </article>;
}
