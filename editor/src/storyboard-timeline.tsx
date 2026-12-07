import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {GitBranch,Play,Pause,Stop} from '@phosphor-icons/react';
import {Button,Field,IconButton,Input,Modal} from './controls';
import type {ModuleTime} from './time';
import {clampTimelineStart,maxMinute,relativeTime,phaseTimelineTicks,timelineScrollRange,timelineText,TIMELINE_MAJOR_MINUTES,TIMELINE_PX_PER_MINUTE as pixelsPerMinute,validMinute,type GestureOwner,type TimeMarker} from './storyboard-model';

import {TimelineBranches} from './storyboard-timeline-branches';
import {ActivityLanes} from './storyboard-activity-lanes';
import type {Activity,Stop as PlaybackStop} from './storyboard-speech';
import {MarkerBranches,trackName} from './storyboard-branches';
import type {useStoryboardPlayback} from './storyboard-playback';

export type TimelineView={minute:number;start:number};
type TimelineProps={
 phase:string;trackAt:(at:number)=>string;origin:ModuleTime|null;endMinute:number|null;
 gestureOwner:GestureOwner;viewportSpan:number;onResize:(width:number)=>void;
 value:TimelineView;onChange:(view:TimelineView,manualSeek?:boolean)=>void;
 markers:TimeMarker[];stops:PlaybackStop[];lanes:{action:Activity[][];dialogue:Activity[][]};
 switches:{minute:number;track:string}[];activeTrack:string;
 dialogueChoices:ReadonlyMap<number,string>;onChooseDialogue:(minute:number,branch:string)=>void;
 playback:ReturnType<typeof useStoryboardPlayback>;onPlay:()=>void;onStop:()=>void;canPlay:boolean;
};
export function StoryboardTimeline({phase,trackAt,endMinute,gestureOwner,origin,viewportSpan,onResize,value,onChange,
 markers,stops,lanes,switches,activeTrack,dialogueChoices,onChooseDialogue,playback,onPlay,onStop,canPlay}:TimelineProps){
 const actions=playback.active.filter(a=>a.kind==='action');
 const scroller=useRef<HTMLDivElement>(null),surface=useRef<HTMLDivElement>(null),ruler=useRef<HTMLDivElement>(null);
 const [seeking,setSeeking]=useState(false);
 const [seek,setSeek]=useState('0');
 const [active,setActive]=useState(false);const gesture=useRef<{pointer:number;x:number;initial:TimelineView;pan:boolean;moved:boolean;left:number}|null>(null);
 const limit=endMinute??maxMinute(origin);
 const lastStart=clampTimelineStart(limit,viewportSpan,limit);
 const right=value.start===lastStart?limit:Math.min(limit,value.start+viewportSpan);
 const span=right-value.start;
 const range=timelineScrollRange(value.start,viewportSpan,endMinute,limit);
 const position=(minute:number)=>(minute-value.start)*pixelsPerMinute;
 const bound=(n:number)=>Math.max(0,Math.min(limit,Math.round(n)));
 const startBound=(n:number)=>clampTimelineStart(n,viewportSpan,limit);
 useLayoutEffect(()=>{
  const el=scroller.current!,rail=surface.current!;
  const measure=()=>{
   const style=window.getComputedStyle(rail);
   const width=el.getBoundingClientRect().width-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0);
   if(width>0)onResize(width);
  };
  measure();
  const observer=new ResizeObserver(measure);
  observer.observe(el);
  return ()=>observer.disconnect();
 },[onResize]);
 useLayoutEffect(()=>{
  const el=scroller.current!,left=(value.start-range.first)*pixelsPerMinute;
  if(Math.abs(el.scrollLeft-left)>.5)el.scrollLeft=left;
 },[value.start,range.first,viewportSpan]);
 function onScroll(){
  const el=scroller.current!;
  const atEnd=el.scrollWidth>el.clientWidth&&el.scrollLeft>=el.scrollWidth-el.clientWidth-.5&&range.first+range.length===limit;
  const start=startBound(atEnd?limit:range.first+el.scrollLeft/pixelsPerMinute);
  if(start!==value.start)onChange({...value,start});
 }
 useEffect(()=>{const cancel=(e:KeyboardEvent)=>{if(e.key==='Escape'&&gesture.current){onChange(gesture.current.initial);gesture.current=null;gestureOwner.current=null;setActive(false);}};window.addEventListener('keydown',cancel);return()=>{window.removeEventListener('keydown',cancel);};},[onChange]);
 useEffect(()=>()=>{if(gestureOwner.current==='timeline')gestureOwner.current=null;},[gestureOwner]);
 const playbackMinute=playback.minute;
 useLayoutEffect(()=>{
  if(playbackMinute===undefined)return;
  const start=clampTimelineStart(playbackMinute-viewportSpan/2,viewportSpan,limit);
  onChange({minute:playbackMinute,start});
  // Follow on marker changes or resize. User panning does not re-center the ruler.
 },[playbackMinute,viewportSpan,limit,onChange]);
 const ticks=phaseTimelineTicks(value.start,span,endMinute,origin);
 const playhead=position(value.minute),width=span*pixelsPerMinute;
 const showPlayhead=value.minute>=value.start&&value.minute<=right;
 const update=(patch:Partial<TimelineView>)=>onChange({...value,...patch},patch.minute!==undefined);
 const movePlayhead=(at:number)=>{
  const minute=bound(at);
  update({minute,start:startBound(Math.max(minute-viewportSpan,Math.min(value.start,minute)))});
 };
 const playingMarker=playback.marker&&timelineText(playback.marker.minute,origin,true)+(playback.marker.name?' · '+playback.marker.name:'');
 const seekMinute=Number(seek);
 const canSeek=!!seek.trim()&&seekMinute<=limit&&validMinute(seekMinute,origin);
 const seekMarker=seeking&&canSeek?markers.find(marker=>marker.at_minute===seekMinute):undefined;
 const centerOn=(minute:number)=>update({minute,start:startBound(minute-viewportSpan/2)});
 const submitSeek=()=>{centerOn(seekMinute);setSeeking(false);};
 const sliderKey=(e:React.KeyboardEvent)=>{
  const increment=e.shiftKey?TIMELINE_MAJOR_MINUTES:1;
  switch(e.key){
   case 'ArrowLeft':movePlayhead(value.minute-increment);break;
   case 'ArrowRight':movePlayhead(value.minute+increment);break;
   case 'Home':movePlayhead(0);break;
   case 'Enter':setSeek(String(value.minute));setSeeking(true);break;
   default:return;
  }
  e.preventDefault();
 };
 const begin=(e:React.PointerEvent<HTMLDivElement>,playhead=false)=>{
  if(e.button!==0||!ruler.current||gestureOwner.current)return;e.preventDefault();const r=ruler.current.getBoundingClientRect();
  if(playhead)ruler.current.querySelector<HTMLElement>('[role=slider]')?.focus({preventScroll:true});
  gestureOwner.current='timeline';gesture.current={pointer:e.pointerId,x:e.clientX,initial:value,pan:!playhead,moved:false,left:r.left};
  ruler.current.setPointerCapture(e.pointerId);setActive(true);
 };
 const move=(e:React.PointerEvent<HTMLDivElement>)=>{
  const g=gesture.current;if(!g||g.pointer!==e.pointerId)return;
  const dx=e.clientX-g.x;
  if(Math.abs(dx)>3)g.moved=true;
  if(!g.moved)return;
  if(g.pan)update({start:startBound(g.initial.start-dx/pixelsPerMinute)});
  else movePlayhead(g.initial.minute+dx/pixelsPerMinute);
 };
 const finish=(e:React.PointerEvent<HTMLDivElement>,cancel=false)=>{
  const g=gesture.current;if(!g||g.pointer!==e.pointerId)return;
  if(cancel)onChange(g.initial);else if(!g.moved&&g.pan)movePlayhead(g.initial.start+(e.clientX-g.left)/pixelsPerMinute);
  gesture.current=null;gestureOwner.current=null;setActive(false);
 };
 return <><section className={'sb-timeline '+(active?'is-dragging':'')} aria-label="故事板时间轴">
  <div className="sb-timeline-readout"><b>时间轴</b>{markers.some(m=>m.branches?.length)&&<span className="sb-active-track" title={trackName(activeTrack)}><GitBranch size={16}/>{trackName(activeTrack)}</span>}
   <button className="sb-current-time" onClick={()=>{setSeek(String(value.minute));setSeeking(true);}}>{timelineText(value.minute,origin)}{origin&&` · ${relativeTime(value.minute)}`}</button>
  </div>
  <div className="sb-timeline-scroll" ref={scroller} role="region" aria-label="时间轴滚动区域" tabIndex={0} onScroll={onScroll}>
   <div className="sb-timeline-surface" ref={surface} style={{width:range.length*pixelsPerMinute}}>
    <div className="sb-ruler-row" style={{left:(value.start-range.first)*pixelsPerMinute,width}}>
     <div className="sb-timeline-grid" aria-hidden>{ticks.map(t=><i key={t.at} style={{left:position(t.at)}}/>)}
      {showPlayhead&&<span style={{left:playhead}}/>}
     </div>
     <TimelineBranches markers={markers} stops={stops} start={value.start} span={span} limit={limit} width={width} origin={origin} dialogueChoices={dialogueChoices} onChoose={centerOn} onChooseDialogue={onChooseDialogue}/>
     <ActivityLanes phase={phase} trackAt={trackAt} kind="dialogue" lanes={lanes.dialogue} start={value.start} span={span} limit={limit} origin={origin} dialogueChoices={dialogueChoices}/>
     <div ref={ruler} className="sb-ruler" style={{backgroundSize:`${2*pixelsPerMinute}px 8px`,backgroundPositionX:-((origin?.minute_of_day??0)%2+value.start%2)*pixelsPerMinute}}
      onPointerDown={e=>begin(e)} onPointerMove={move} onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}>
      <div className="sb-time-track"><div style={{width:Math.max(0,Math.min(width,playhead))}}/></div>
      {switches.map((segment,i)=>{
       const from=Math.max(value.start,segment.minute),to=Math.min(right,switches[i+1]?.minute??Infinity);
       if(!segment.track||from>=to)return null;
       return <div key={segment.minute} className="sb-route-segment" title={segment.track} style={{left:position(from),width:(to-from)*pixelsPerMinute}}/>;
      })}
      {ticks.map(t=><div key={t.at} className="sb-time-tick" style={{left:position(t.at)}}><i/><span>{t.label}</span>{t.day&&<small>{t.day}</small>}</div>)}
      {showPlayhead&&<div className="sb-playhead" style={{left:playhead}} onPointerDown={e=>{e.stopPropagation();begin(e,true);}}>
       <div role="slider" aria-label="当前故事时刻" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={value.minute}
        aria-valuetext={timelineText(value.minute,origin,true)} tabIndex={0} onKeyDown={sliderKey}/>
      </div>}
     </div>
     <ActivityLanes phase={phase} trackAt={trackAt} kind="action" lanes={lanes.action} start={value.start} span={span} limit={limit} origin={origin}/>
    </div>
   </div>
  </div>
  {seeking&&<Modal title="定位时刻" close={()=>setSeeking(false)}><Field label="距本幕起点的分钟数"><Input type="number" min={0} max={limit} step={1} value={seek} onChange={setSeek}/></Field><Button variant="primary" disabled={!canSeek} onClick={submitSeek}>定位</Button>
   {seekMarker&&<MarkerBranches key={seekMarker.id} marker={seekMarker} onChoose={submitSeek}/>}</Modal>}
 </section>
  <div className="sb-time-toolbar" role="group" aria-label="时间轴操控">
   {playback.status==='playing'?<IconButton icon={Pause} label="暂停" onClick={playback.pause}/>:playback.status==='paused'?<IconButton icon={Play} label="继续" onClick={playback.resume}/>:<IconButton icon={Play} label="播放" disabled={!canPlay||playback.status==='choosing'} onClick={onPlay}/>}
   {(playback.status==='playing'||playback.status==='paused'||playback.status==='choosing')&&<IconButton icon={Stop} label="停止" onClick={onStop}/>}
   {playback.marker&&<div className="sb-playback" role="status" aria-atomic="true">
  {playback.status==='complete'?'播放完成':playback.status==='choosing'?<>
   <b>选择分支预览</b>
   {Array.from(playback.marker.branches.keys(),branch=><Button key={branch} onClick={()=>playback.choose(branch)}>{branch}</Button>)}
   <Button onClick={()=>playback.choose('')}>跳过</Button>
  </>:<>
   <b title={playingMarker??undefined}>{playingMarker}</b>
   {actions.length?actions.map(a=><div className="sb-playback-line" key={a.id}><strong>{a.actorName}</strong><p tabIndex={0} title={a.label}>{a.label}</p></div>):<span>{playback.frame?'第 '+playback.frame.number+' 轮对白':'此时间点没有行动'}</span>}
  </>}
 </div>}
 </div></>;
}
