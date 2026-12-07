import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {BoardControls} from '../shared/panel-commands';
import {MapPin,Users,Plus,X,ArrowUUpLeft,Trash,DotsSixVertical,Sword} from '@phosphor-icons/react';
import {useEditor} from './context';
import {Button,Empty,Field,IconButton,Input,JsonEditor,Modal,Select,SourceLinks} from './controls';
import {record,type Row} from './model';
import {clampTimelineStart,ensureNode,indexCues,linkSceneObject,maxMinute,objectNodes,setHidden,setLocation,setNodePosition,TIMELINE_PX_PER_MINUTE,validMinute,type Point,type GestureOwner,type View,type StorageKind,type TimeMarker} from './storyboard-model';
import {sceneObjects} from '../shared/scene-objects';
import {sceneLinkRules} from '../shared/scene-link-rules';
import {linkLabels} from './storyboard-link-labels';
import {ObjectInspector} from './storyboard-objects';
import {storyboardConditions} from '../shared/storyboard-status';
import {StoryboardCanvas,type StoryboardCanvasHandle} from './storyboard-canvas';
import type {ActorOffsets} from './storyboard-layout';
import {StoryboardTimeline,type TimelineView} from './storyboard-timeline';
import {activityLanes} from './storyboard-activity-lanes';
import {activeAt,speechAt,phaseTimeline} from './storyboard-speech';
import {useStoryboardPlayback} from './storyboard-playback';
import {StoryboardEncounters} from './storyboard-encounters';
import {StoryboardCreate,StoryboardInspector} from './storyboard-inspector';
import {StoryboardPathInspector} from './storyboard-path-inspector';

import {useDshStoryboard} from './dsh-storyboard';
import {StoryboardPhaseList} from './storyboard-phase-list';
import {PhaseTimeSettings} from './storyboard-phase-time';
import type {ModuleTime} from './time';

const storageTypes=[{kind:'location',label:'位置',Icon:MapPin,unit:'个'},{kind:'actor',label:'角色',Icon:Users,unit:'位'}] as const;
export type StoryboardSession={view?:View;timeline:TimelineView;actorOffsets?:ActorOffsets;objectOffsets?:ActorOffsets;dialogueChoices?:Record<string,string>};
export function Storyboard({moduleHeader,controls}:{moduleHeader:React.ReactNode;controls?:React.RefObject<BoardControls|null>}){
 const {d,catalog,ui,go,change,remove,notify,guard,storyboardSessions,encountersSupported}=useEditor();const localSessions=useRef(new Map<string,StoryboardSession>());const sessions=storyboardSessions||localSessions.current;
 const phase=d.phases.find(p=>p.id===ui.storyboardPhase)||d.phases[0];const key=d.id+':'+(phase?.id||'');
 const gestureOwner=useRef<GestureOwner['current']>(null);const canvas=useRef<StoryboardCanvasHandle>(null);const reveal=useRef<string|null>(null);
 const [timelineWidth,setTimelineWidth]=useState(700);
 const viewportSpan=timelineWidth/TIMELINE_PX_PER_MINUTE;
 const [encounters,showEncounters]=useState<{location?:string}|null>(null);
 const [version,setVersion]=useState(0);const [box,setBox]=useState<StorageKind|null>(null);const [boxHover,setBoxHover]=useState<StorageKind|null>(null);const [create,setCreate]=useState<'actor'|'location'|null>(null);const [newPhase,setNewPhase]=useState(false);const [phaseName,setPhaseName]=useState('');const [settings,setSettings]=useState(false);const [error,setError]=useState('');const [existing,setExisting]=useState('');const [addPlace,setAddPlace]=useState(false);const [lastHidden,setLastHidden]=useState<{phase:string;entity:string}|null>(null);
 if(!sessions.has(key))sessions.set(key,{timeline:{minute:0,start:0}});
 const session=sessions.get(key)!;
 const {board,nodes:boardNodes,route,cues,limit,schedule}=useMemo(()=>phaseTimeline(d,phase?.id??''),[d,phase?.id]);
 const rules=useMemo(()=>sceneLinkRules(d,phase?.id??''),[d,phase?.id]);
 const objects=useMemo(()=>phase?sceneObjects(d,phase.id,rules):[],[d,phase?.id,rules]);
 const labels=useMemo(()=>linkLabels(d,phase?.id??'',catalog.skills??[],rules,route.markers),[d,phase?.id,catalog.skills,rules,route]);
 const nodes=useMemo(()=>[...boardNodes,...objectNodes(boardNodes,objects)],[boardNodes,objects]);
 const offsets=useMemo(()=>({...session.actorOffsets,...session.objectOffsets}),[session.actorOffsets,session.objectOffsets]);
 const endMinute=board?.end_minute??null;
 const timeline={minute:Math.min(session.timeline.minute,limit),start:clampTimelineStart(session.timeline.start,viewportSpan,limit)};
 useDshStoryboard(phase?.id ?? '', timeline.minute, !!create);
 const index=useMemo(()=>indexCues(cues),[cues]);
 const previewKey=JSON.stringify([key,endMinute,route.switches]);
 const {stops}=schedule;
 const dialogueChoices=useMemo(()=>{
  const stored=session.dialogueChoices;
  const map=new Map<number,string>();
  if(!stored)return map;
  for(const stop of stops){
   if(!stop.branches.size)continue;
   const choice=stored[route.trackAt(stop.minute)+':'+stop.minute];
   if(choice&&stop.branches.has(choice))map.set(stop.minute,choice);
  }
  return map;
 },[session.dialogueChoices,stops,route]);
 const lanes=useMemo(()=>({
  dialogue:activityLanes(schedule.activities.filter(a=>a.kind==='dialogue'),limit),
  action:activityLanes(schedule.activities.filter(a=>a.kind==='action'),limit)
 }),[schedule,limit]);
 const playback=useStoryboardPlayback(schedule);const stopPlayback=playback.stop;
 const [showIdleFrame,setShowIdleFrame]=useState(true);
 useEffect(()=>setShowIdleFrame(true),[previewKey]);
 const idle=useMemo(()=>showIdleFrame?activeAt(schedule,timeline.minute,dialogueChoices):[],[schedule,timeline.minute,showIdleFrame,dialogueChoices]);
 const idleFrame=useMemo(()=>speechAt(idle,timeline.minute),[idle,timeline.minute]);
 const frame=playback.status?playback.frame:idleFrame;
 const conditions=useMemo(()=>storyboardConditions(d,phase?.id??'',timeline.minute),[d,phase?.id,timeline.minute]);
 const activeActors=new Set(frame?.speech.map(line=>line.actor));
 for(const activity of playback.status?playback.active:idle)if(activity.actor)activeActors.add(activity.actor);
 const update=useCallback((patch:Partial<StoryboardSession>)=>{const old=sessions.get(key)!;sessions.set(key,{...old,...patch});setVersion(v=>v+1);},[sessions,key]);
 const chooseDialogueBranch=useCallback((minute:number,branch:string)=>{
  const slot=route.trackAt(minute)+':'+minute;
  const next={...(sessions.get(key)?.dialogueChoices??{})};
  if(branch)next[slot]=branch;else delete next[slot];
  update({dialogueChoices:next});
 },[route,sessions,key,update]);
 const changeTimeline=useCallback((timeline:TimelineView,manualSeek?:boolean)=>{
  if(manualSeek){stopPlayback();setShowIdleFrame(true);}
  update({timeline});
 },[stopPlayback,update]);
 useEffect(()=>{
  if(session.timeline.minute!==timeline.minute||session.timeline.start!==timeline.start)update({timeline});
 },[session.timeline,timeline.minute,timeline.start,update]);
 const seek=useCallback((minute:number,origin:ModuleTime|null|undefined=board?.origin)=>{
  if(!validMinute(minute,origin))return;
  const limit=endMinute??maxMinute(origin);
  minute=Math.min(minute,limit);
  const start=clampTimelineStart(minute-viewportSpan/2,viewportSpan,limit);
  changeTimeline({minute,start},true);
 },[board?.origin,endMinute,viewportSpan,changeTimeline]);
 useEffect(()=>{if(ui.storyboardMinute!==undefined&&phase){seek(ui.storyboardMinute);go({storyboardMinute:undefined});}},[ui.storyboardMinute,phase?.id,seek,go]);
 useEffect(()=>{showEncounters(null);setBox(null);setCreate(null);setSettings(false);setError('');setLastHidden(null);setAddPlace(false);setBoxHover(null);},[key]);
 useEffect(()=>{if(!lastHidden)return;const timer=setTimeout(()=>setLastHidden(null),5000);return()=>clearTimeout(timer);},[lastHidden]);
 useEffect(()=>{const keydown=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){showEncounters(null);if(box)document.querySelector<HTMLButtonElement>(`[data-sb-storage="${box}"]`)?.focus();setBox(null);setSettings(false);setAddPlace(false);if(ui.storyboardInspect)go({storyboardInspect:undefined});}};window.addEventListener('keydown',keydown);return()=>window.removeEventListener('keydown',keydown);},[go,ui.storyboardInspect,box]);
 useEffect(()=>{const id=reveal.current;if(!id)return;const node=nodes.find(n=>n.entity.id===id);const rect=document.querySelector('.sb-canvas')?.getBoundingClientRect();if(!node||!rect)return;reveal.current=null;const point=canvas.current?.positionOf(id)??node.node.position;const center=node.entity.kind==='actor'?{x:point.x+100,y:point.y+150}:point;const scale=session.view?.scale??1;update({view:{scale,x:rect.width/2-center.x*scale,y:(rect.height+Math.min(rect.height*.22,100))/2-center.y*scale}});},[nodes,ui.selected,create,update]);
 const attempt=(fn:()=>void)=>{try{fn();setError('');}catch(e){setError(e instanceof Error?e.message:String(e));}};
 const selectPhase=(row:Row)=>{if(row.id!==phase?.id)stopPlayback();go({storyboardPhase:row.id,selected:'',storyboardInspect:undefined,storyboardMinute:undefined});};
 const promptMinute=playback.status==='choosing'?playback.marker?.minute:undefined;
 const viewId=useMemo(()=>crypto.randomUUID(),[d,key,session,ui.selected,create,playback.status,promptMinute]);
 const playFromCursor=()=>playback.play(playback.status==='complete'?undefined:idle.length||stops.some(s=>s.minute===timeline.minute)?timeline.minute:undefined);
 const stopPreview=()=>{stopPlayback();setShowIdleFrame(false);};
 useLayoutEffect(()=>{
  if(!controls)return;
  controls.current={viewId,editing:!!create||newPhase||settings||addPlace,
   state:()=>({phase_id:phase?.id??null,at_minute:timeline.minute,selected_id:ui.selected||null,camera:canvas.current?.camera()??null,
    actor_offsets:session.actorOffsets??{},editing:!!create,playback:{status:playback.status??'idle',minute:playback.minute??null,
     frame:frame??null,active:playback.status?playback.active:idle,prompt:playback.status==='choosing'&&playback.marker?
      {at_minute:playback.marker.minute,choice_minute:playback.marker.choiceMinute,branches:[...playback.marker.branches]}:null}}),
   navigate:command=>{
    if(create||gestureOwner.current)throw Error('窗口正在编辑或拖动，请先结束当前操作');
    if(command.action==='phase'){
     const target=d.phases.find(p=>p.id===command.phase_id);
     if(!target)throw Error('当前模组没有这一幕');
     selectPhase(target);return;
    }
    if(!phase||!canvas.current)throw Error('请先打开一幕');
    switch(command.action){
     case 'seek':
      if(command.at_minute>limit)throw Error('分钟超出本幕范围');
      seek(command.at_minute);break;
     case 'select':
      if(command.entity_id&&!nodes.some(n=>n.entity.id===command.entity_id&&!n.node.hidden))throw Error('对象不在当前画布');
      go({selected:command.entity_id??'',storyboardInspect:undefined});break;
     case 'pan':update({view:{...canvas.current.camera(),x:command.x,y:command.y}});break;
     case 'zoom':canvas.current.zoomTo(command.scale);break;
     case 'fit':update({view:undefined});break;
     case 'focus_dialogue':
      if(!frame)throw Error('当前没有正在播放的对白');
      canvas.current.focusDialogue();break;
     case 'actor_offset':{
      if(!nodes.some(n=>n.entity.id===command.actor_id&&n.entity.kind==='actor'&&!n.node.hidden)||
         !nodes.some(n=>n.entity.id===command.location_id&&n.entity.kind==='location'&&!n.node.hidden))throw Error('角色或地点不在当前画布');
      const offsets=sessions.get(key)?.actorOffsets??{};
      update({actorOffsets:{...offsets,[command.actor_id]:{...offsets[command.actor_id],[command.location_id]:{x:command.x,y:command.y}}}});break;
     }
    }
   },
   playback:command=>{
    if(!phase||create||gestureOwner.current)throw Error('当前故事板无法排练');
    switch(command.action){
     case 'play':
      if(!stops.length)throw Error('本幕没有可排练的时间点或行动');
      if(command.at_minute===undefined)playFromCursor();
      else{if(command.at_minute>limit)throw Error('分钟超出本幕范围');playback.play(command.at_minute);}
      break;
     case 'pause':if(playback.status!=='playing')throw Error('排练未在播放');playback.pause();break;
     case 'resume':if(playback.status!=='paused')throw Error('排练未暂停');playback.resume();break;
     case 'stop':stopPreview();break;
     case 'choose':
      if(playback.status!=='choosing'||!playback.marker||command.branch&&!playback.marker.branches.has(command.branch))throw Error('当前没有这个对白选项');
      playback.choose(command.branch);break;
    }
   }};
  return ()=>{controls.current=null;};
 });
 const hide=(entity:string)=>guard(()=>attempt(()=>{change(n=>setHidden(n,phase!.id,entity,true));go({storyboardInspect:undefined});setLastHidden({phase:phase!.id,entity});}),{unmountsForm:true});
 const restore=(entity:string,position?:Point)=>attempt(()=>{change(n=>{setHidden(n,phase!.id,entity,false);if(position)setNodePosition(n,phase!.id,entity,position);});setLastHidden(null);if(position)setBox(null);go({selected:entity});});
 const hidden=nodes.filter(n=>n.node.hidden);const stored=hidden.filter(n=>n.entity.kind===box);const storage=storageTypes.find(t=>t.kind===box);const onStorageHover=useCallback((v:StorageKind|null)=>setBoxHover(v),[]);
 const openEncounters=(location?:string)=>guard(()=>{stopPlayback();setBox(null);showEncounters({location});},{unmountsForm:true});
 const path=ui.storyboardInspect ? d.paths.find(edge=>edge.id===ui.storyboardInspect) : undefined;
 const visiblePath=path&&[path.from,path.to].every(id=>nodes.some(n=>n.entity.id===id&&!n.node.hidden))?path:undefined;
 const inspect=(id:string,selected=id)=>{showEncounters(null);setBox(null);go({selected,storyboardInspect:id});};
 const openPath=(id:string)=>inspect(id,'');
 const selectedObject=objects.find(o=>o.id===ui.storyboardInspect);
 const inspectedNode=boardNodes.find(n=>n.entity.id===ui.storyboardInspect && !n.node.hidden);
 const locations=boardNodes.filter(n=>n.entity.kind==='location'&&!n.node.hidden).map(n=>({id:n.entity.id,name:String(n.entity.name)}));
 const connect=(id:string,location:string)=>attempt(()=>{
  const object=objects.find(o=>o.id===id);
  if(object){if(!object.links.some(l=>l.location===location))change(n=>linkSceneObject(n,object,location));}
  else change(n=>setLocation(n,phase!.id,id,timeline.minute,location,route.trackAt(timeline.minute)));
 });
 const openStorage=(kind:StorageKind)=>guard(()=>{showEncounters(null);setBox(v=>v===kind?null:kind);go({storyboardInspect:undefined});},{unmountsForm:true});
 const pickExisting=()=>attempt(()=>{change(n=>{const entity=n.entities.find(e=>e.id===existing);if(!entity)return;if(entity.phase_scope?.mode==='selected'&&!entity.phase_scope.phase_ids.includes(phase!.id))entity.phase_scope.phase_ids.push(phase!.id);ensureNode(n,phase!.id,entity.id).hidden=false;});setAddPlace(false);reveal.current=existing;go({selected:existing});});
 const makePhase=()=>attempt(()=>{const row=record('phases',{name:phaseName.trim()||'新的一幕',type:'act'});change(n=>n.phases.push(row));selectPhase(row);setNewPhase(false);setPhaseName('');});
 return <section className="sb-root" style={{'--sb-dialogue-height':Math.min(3,lanes.dialogue.length)*12+'px','--sb-action-height':Math.min(3,lanes.action.length)*12+'px'} as React.CSSProperties} data-session-version={version} aria-label="故事板">
  <header className="sb-masthead">
   {!create&&<StoryboardPhaseList phases={d.phases} currentId={phase?.id} onSelect={selectPhase} onSettings={()=>setSettings(true)} onAdd={()=>setNewPhase(true)}/>}
   {moduleHeader}
  </header>
  {create&&phase?<StoryboardCreate key={phase.id+create} phase={phase.id} kind={create} close={()=>setCreate(null)} created={id=>{reveal.current=id;setCreate(null);go({selected:id});notify('已创建');}}/>:<>
  {phase?<>
   <StoryboardCanvas ref={canvas} labels={labels} frame={frame} activeActors={activeActors} conditions={conditions} playback={playback.status==='choosing'?'paused':playback.status} offsets={offsets} onOffset={(id,location,offset)=>{
    const field=objects.some(o=>o.id===id)?'objectOffsets':'actorOffsets';
    const current=sessions.get(key)![field]??{};
    update({[field]:{...current,[id]:{...current[id],[location]:offset}}});
   }} onRestore={restore} gestureOwner={gestureOwner} key={'canvas:'+phase.id} d={d} nodes={nodes} index={index} minute={timeline.minute} view={session.view} selected={(!encounters&&visiblePath?.id)||ui.selected} onView={view=>update({view})} onSelect={id=>go({selected:id})} onEdit={inspect} onOpenPath={openPath} onMove={(id,p)=>attempt(()=>change(n=>setNodePosition(n,phase.id,id,p)))} onHide={hide} onConnect={connect} onStorageHover={onStorageHover}>
   <StoryboardTimeline phase={phase.id} trackAt={route.trackAt} lanes={lanes} stops={stops} endMinute={endMinute} markers={route.markers.filter(marker=>marker.at_minute<=limit)} switches={route.switches} activeTrack={route.trackAt(timeline.minute)} dialogueChoices={dialogueChoices} onChooseDialogue={chooseDialogueBranch} playback={playback} canPlay={stops.length>0} onPlay={playFromCursor} onStop={stopPreview} gestureOwner={gestureOwner} key={'timeline:'+phase.id} origin={board?.origin||null} viewportSpan={viewportSpan} onResize={setTimelineWidth} value={timeline} onChange={changeTimeline}/>
   </StoryboardCanvas>
   <div className="sb-storage-tools">{storageTypes.map(({kind,label,Icon,unit})=>{const count=hidden.filter(n=>n.entity.kind===kind).length;return <button key={kind} data-sb-storage={kind} className={'sb-storage '+(boxHover===kind?'drop-active':'')} aria-expanded={box===kind} aria-controls={box===kind?'sb-storage-drawer':undefined} aria-label={`${label}，${count} ${unit}已收起`} onClick={()=>openStorage(kind)}><Icon size={28} weight="light"/><span className="sb-count">{count}</span><b>{label}</b></button>;})}{encountersSupported&&<button className="sb-storage" aria-label="本幕战斗与追逐" aria-expanded={!!encounters} onClick={()=>encounters?showEncounters(null):openEncounters()}><Sword size={28} weight="light"/><b>遭遇</b></button>}</div>
   {encounters&&<StoryboardEncounters phase={phase.id} origin={encounters} close={()=>showEncounters(null)}/>}
   {storage&&<aside id="sb-storage-drawer" className="sb-storage-drawer" aria-label={'本幕'+storage.label}><header><h2>{storage.label} · {stored.length}</h2><IconButton icon={X} label={'关闭'+storage.label} onClick={()=>{setBox(null);document.querySelector<HTMLButtonElement>(`[data-sb-storage="${box}"]`)?.focus();}}/></header>
    <Button icon={Plus} className="btn sb-storage-create" onClick={()=>{
     setBox(null);stopPlayback();
     if(storage.kind==='actor')setCreate('actor');else setAddPlace(true);
    }}>{storage.kind==='actor'?'新增角色':'新增地点'}</Button>
    {stored.map(n=><div className="sb-stored-row" key={n.entity.id}><button className="sb-stored-drag" aria-label={"拖回画布 "+n.entity.name} onPointerDown={e=>canvas.current?.startStoredDrag(e,n)} onClick={e=>{if(e.detail===0)restore(n.entity.id);}}><DotsSixVertical size={18} aria-hidden/><span>{n.entity.name}</span></button><Button onClick={()=>restore(n.entity.id)}>放回本幕</Button></div>)}{!stored.length&&<p className="sb-empty-label">暂无收起的{storage.label}</p>}</aside>}
   {!encounters&&visiblePath&&<StoryboardPathInspector key={visiblePath.id} path={visiblePath} phase={phase.id} onSelect={openPath} close={()=>go({storyboardInspect:undefined})}/>}
   {!encounters&&selectedObject&&<ObjectInspector key={phase.id+selectedObject.id} object={selectedObject} phase={phase.id} locations={locations}
     onLink={location=>connect(selectedObject.id,location)} onInspect={inspect} close={()=>go({storyboardInspect:undefined})}/>}
   {!encounters&&inspectedNode&&<StoryboardInspector objects={objects} onInspectObject={inspect} onEncounters={encountersSupported?openEncounters:undefined} trackAt={route.trackAt} key={phase.id+inspectedNode.entity.id} phase={phase.id} entityId={inspectedNode.entity.id} minute={timeline.minute} close={()=>go({storyboardInspect:undefined})} onSeek={seek}/>}
   {(settings||ui.storyboardInspect==='board')&&<Modal title="本幕设置" close={()=>{setSettings(false);go({storyboardInspect:undefined});}}><Field label="幕名称"><Input value={phase.name} onChange={name=>change(n=>{n.phases.find(p=>p.id===phase.id)!.name=name;},'phase-name:'+phase.id)}/></Field><PhaseTimeSettings key={phase.id+':'+JSON.stringify([board?.origin,board?.end_minute])} phase={phase.id} board={board} minute={timeline.minute} onSaved={(origin,seekTo)=>{
    if(seekTo!==undefined)changeTimeline({minute:seekTo,start:clampTimelineStart(seekTo,viewportSpan,seekTo)},true);
    else if(timeline.minute>maxMinute(origin)||session.timeline.start>maxMinute(origin))seek(Math.min(timeline.minute,maxMinute(origin)),origin);
    setSettings(false);go({storyboardInspect:undefined});
   }}/><div className="row wrap"><Button icon={Trash} onClick={()=>{setSettings(false);go({storyboardInspect:undefined});remove('phases',phase.id);}}>删除阶段</Button></div>{board&&<details><summary>故事板数据</summary><JsonEditor value={board} onChange={v=>change(n=>{n.storyboards=n.storyboards.map(b=>b.id===board.id?v:b);})}/><SourceLinks target={board.id}/><Button onClick={()=>{setSettings(false);go({storyboardInspect:undefined});remove('storyboards',board.id);}}>删除故事板记录</Button></details>}</Modal>}
   {lastHidden&&<div className="sb-undo-toast" role="status">已收起{d.entities.find(e=>e.id===lastHidden.entity)?.kind==='location'?'位置':'角色'}<Button icon={ArrowUUpLeft} onClick={()=>attempt(()=>{change(n=>setHidden(n,lastHidden.phase,lastHidden.entity,false));setLastHidden(null);})}>放回本幕</Button></div>}
  </>:<div className="sb-no-phases"><Empty title="从第一幕开始"><Button variant="primary" icon={Plus} onClick={()=>setNewPhase(true)}>新建一幕</Button></Empty></div>}
  </>}
  {error&&<div role="alert" className="sb-error"><span>{error}</span><IconButton icon={X} label="关闭错误提示" onClick={()=>setError('')}/></div>}
  {newPhase&&<Modal title="新建一幕" close={()=>setNewPhase(false)}><form onSubmit={e=>{e.preventDefault();makePhase();}}><Field label="幕名称"><Input autoFocus value={phaseName} maxLength={8000} onChange={setPhaseName}/></Field><Button type="submit" variant="primary">创建一幕</Button></form></Modal>}
  {addPlace&&<Modal title="新增地点" close={()=>setAddPlace(false)}><Field label="已有地点"><Select value={existing} options={d.entities.filter(e=>e.kind==='location').map(e=>[e.id,e.name])} onChange={setExisting}/></Field><div className="row"><Button disabled={!existing} onClick={pickExisting}>放入当前幕</Button><Button icon={Plus} variant="primary" onClick={()=>{setAddPlace(false);setCreate('location');}}>创建新地点</Button></div></Modal>}
 </section>;
}
