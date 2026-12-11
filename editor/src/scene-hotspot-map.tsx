import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowsOut,Crosshair,Trash,Warning} from '@phosphor-icons/react';
import {
  clientToHotspotPercent,
  HOTSPOT_MAX,
  HOTSPOT_MIN,
  hotspotDiagnostics,
  roundHotspotCoordinate,
  type ActionHotspot,
  type SceneHotspotAction,
} from '../shared/action-hotspots';
import {Button,Field,Input,Modal,Select} from './controls';

type DragState={
  id:string;
  pointerId:number;
  startClient:{x:number;y:number};
  moved:boolean;
  current:ActionHotspot;
};

type MapProps={
  locationName:string;
  imageSrc:string;
  actions:SceneHotspotAction[];
  expanded?:boolean;
  imageChangedNotice?:boolean;
  onDismissImageNotice?:()=>void;
  onInspectObject:(id:string)=>void;
  onSetHotspot:(actionId:string,point:ActionHotspot)=>void;
  onClearHotspot:(actionId:string)=>void;
  onExpand?:()=>void;
};

export function SceneHotspotMap({
  locationName,
  imageSrc,
  actions,
  expanded=false,
  imageChangedNotice=false,
  onDismissImageNotice,
  onInspectObject,
  onSetHotspot,
  onClearHotspot,
  onExpand,
}:MapProps){
  const frameRef=useRef<HTMLDivElement>(null);
  const dragRef=useRef<DragState|null>(null);
  const suppressClickRef=useRef(false);
  const [nonWidescreen,setNonWidescreen]=useState(false);
  const [placingId,setPlacingId]=useState('');
  const [dragging,setDragging]=useState<{id:string;point:ActionHotspot}|null>(null);

  useEffect(()=>{setNonWidescreen(false);},[imageSrc]);

  const placeable=actions.filter(a=>!a.movement);
  const placingAction=placeable.find(a=>a.id===placingId);

  const cancelDrag=useCallback(()=>{
    dragRef.current=null;
    setDragging(null);
  },[]);

  useEffect(()=>{
    if(!dragging && !placingAction)return;
    const onKeyDown=(e:KeyboardEvent)=>{
      if(e.key!=='Escape')return;
      e.preventDefault();
      e.stopPropagation();
      if(dragRef.current){cancelDrag();return;}
      if(placingAction)setPlacingId('');
    };
    window.addEventListener('keydown',onKeyDown,true);
    return()=>window.removeEventListener('keydown',onKeyDown,true);
  },[dragging,placingAction,cancelDrag]);

  useEffect(()=>{
    if(!dragging)return;
    window.addEventListener('blur',cancelDrag);
    return()=>window.removeEventListener('blur',cancelDrag);
  },[dragging,cancelDrag]);

  const pointFromPointer=(clientX:number,clientY:number):ActionHotspot|null=>{
    const frame=frameRef.current;
    if(!frame)return null;
    return clientToHotspotPercent(clientX,clientY,frame.getBoundingClientRect());
  };

  const handleStageClick=(e:React.MouseEvent)=>{
    if(suppressClickRef.current){
      suppressClickRef.current=false;
      return;
    }
    if(!placingAction)return;
    const point=pointFromPointer(e.clientX,e.clientY);
    if(!point)return;
    e.stopPropagation();
    onSetHotspot(placingAction.id,point);
    setPlacingId('');
  };

  const startPinDrag=(e:React.PointerEvent,action:SceneHotspotAction,point:ActionHotspot)=>{
    if(e.button!==0 || placingAction || action.movement)return;
    e.preventDefault();
    e.stopPropagation();
    suppressClickRef.current=false;
    dragRef.current={
      id:action.id,
      pointerId:e.pointerId,
      startClient:{x:e.clientX,y:e.clientY},
      moved:false,
      current:point,
    };
    frameRef.current?.setPointerCapture?.(e.pointerId);
  };

  const movePinDrag=(e:React.PointerEvent)=>{
    const g=dragRef.current;
    if(!g || g.pointerId!==e.pointerId)return;
    const dist=Math.hypot(e.clientX-g.startClient.x,e.clientY-g.startClient.y);
    if(dist>4)g.moved=true;
    if(!g.moved)return;
    const next=pointFromPointer(e.clientX,e.clientY);
    if(!next)return;
    g.current=next;
    setDragging({id:g.id,point:next});
  };

  const finishPinDrag=(e:React.PointerEvent)=>{
    const g=dragRef.current;
    if(!g || g.pointerId!==e.pointerId)return;
    dragRef.current=null;
    setDragging(null);
    if(g.moved){
      suppressClickRef.current=true;
      const finalPoint=pointFromPointer(e.clientX,e.clientY)??g.current;
      onSetHotspot(g.id,finalPoint);
    }
  };

  const nudgePin=(e:React.KeyboardEvent,action:SceneHotspotAction,point:ActionHotspot)=>{
    if(e.key==='Delete' || e.key==='Backspace'){
      e.preventDefault();
      onClearHotspot(action.id);
      return;
    }
    if(action.movement)return;
    const delta:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    const move=delta[e.key];
    if(!move)return;
    e.preventDefault();
    const step=e.shiftKey?5:1;
    onSetHotspot(action.id,{
      x:roundHotspotCoordinate(point.x+move[0]*step),
      y:roundHotspotCoordinate(point.y+move[1]*step),
    });
  };

  const effective=actions.map(action=>({
    ...action,
    hotspot:dragging?.id===action.id ? dragging.point : action.hotspot,
  }));
  const positioned=effective.filter((a):a is SceneHotspotAction & {hotspot:ActionHotspot}=>a.hotspot!==null);
  const diagnostics=hotspotDiagnostics(effective);
  const activeDragAction=dragging ? actions.find(a=>a.id===dragging.id) : undefined;
  const movementWarnings=positioned.filter(a=>a.movement).map(a=>`移动类行动「${a.label}」不应设置背景图热区，请清除`);
  const allWarnings=[...movementWarnings,...diagnostics.warnings];

  return <div className={'sb-scene-map'+(expanded?' is-expanded':'')}>
    <div className="sb-scene-stage">
      <div
        ref={frameRef}
        className={'sb-scene-stage-frame'+(placingAction?' is-placing':'')}
        onPointerDownCapture={()=>{suppressClickRef.current=false;}}
        onClickCapture={e=>{
          if(suppressClickRef.current && e.detail>0){
            suppressClickRef.current=false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onClick={handleStageClick}
        onPointerMove={movePinDrag}
        onPointerUp={finishPinDrag}
        onPointerCancel={cancelDrag}
      >
        <img
          className="sb-scene-image"
          src={imageSrc}
          alt={locationName+'场景配图'}
          draggable={false}
          onLoad={e=>{
            const {naturalWidth,naturalHeight}=e.currentTarget;
            if(naturalWidth>0 && naturalHeight>0){
              setNonWidescreen(Math.abs(naturalWidth/naturalHeight - 16/9) > 0.05);
            }
          }}
        />
        {(placingAction || dragging) && <div className="sb-scene-safe-area" aria-hidden="true"/>}
        {positioned.length>0 && <div className="sb-scene-pins" role="group" aria-label="背景图热区标注">
          {positioned.map(action=>{
            const point=action.hotspot;
            const alignX=point.x<14?'start':point.x>86?'end':'center';
            const placeAbove=point.y>84;
            const isDragging=dragging?.id===action.id;
            const outOfMargin=diagnostics.outsideMargin.has(action.id);
            const overlapping=diagnostics.overlapping.has(action.id);
            const warn=outOfMargin||overlapping||action.movement;
            const label=`${action.label}（${point.x}%, ${point.y}%）`;
            const title=`${action.label}${action.subjectName && action.subjectName!==action.label ? ' · '+action.subjectName : ''} · 热区 (${point.x}%, ${point.y}%) · 点击查看详情，拖动调整中心点`;
            return <button
              key={action.id}
              type="button"
              data-hotspot-action={action.id}
              data-align-x={alignX}
              data-label-above={placeAbove?'true':undefined}
              data-out-of-margin={outOfMargin?'true':undefined}
              data-overlapping={overlapping?'true':undefined}
              className={'sb-scene-pin'+(isDragging?' dragging':'')+(warn?' has-warning':'')}
              style={{left:`${point.x}%`,top:`${point.y}%`}}
              aria-label={label}
              title={title}
              onPointerDown={e=>startPinDrag(e,action,point)}
              onKeyDown={e=>nudgePin(e,action,point)}
              onClick={e=>{
                if(placingAction)return;
                e.stopPropagation();
                if(action.subjectIsObject && action.subject)onInspectObject(action.subject);
                else if(!expanded && onExpand)onExpand();
              }}
            >
              <span className="sb-scene-hotspot-ring" aria-hidden/>
              <span className="sb-scene-pin-label">{action.label}</span>
            </button>;
          })}
        </div>}
      </div>
    </div>
    {imageChangedNotice && positioned.length>0 && <div className="sb-hotspot-notice" role="status">
      <Warning size={16} aria-hidden/>
      <span>背景图已更换，请核对并更新本场景下 {positioned.length} 个热区坐标。</span>
      {onDismissImageNotice && <Button onClick={onDismissImageNotice}>已知晓</Button>}
    </div>}
    {nonWidescreen && <small className="muted">提示：当前背景图比例非 16:9，已按 nacha-player 的 16:9 裁切预览。</small>}
    {actions.length>0 && <div className="sb-scene-map-controls">
      <div className="sb-scene-map-meta">
        {activeDragAction && dragging
          ? <span role="status" className="sb-scene-map-status">正在移动「{activeDragAction.label}」：({dragging.point.x}%, {dragging.point.y}%)</span>
          : placingAction
            ? <span role="status" className="sb-scene-map-status">点击背景图设置「{placingAction.label}」的视觉中心点</span>
            : <small className="muted">16:9 热区坐标（0–100%）· 已标注 {positioned.length}/{placeable.length}</small>}
      </div>
      <div className="row wrap sb-scene-map-bar">
        <Select
          aria-label="选择要标注到背景图的行动"
          value={placingId}
          empty="点选摆放热区…"
          options={placeable.map(a=>[
            a.id,
            `${a.label}${a.subjectName && a.subjectName!==a.label ? ` · ${a.subjectName}` : ''}${a.hotspot ? ` (${a.hotspot.x}%, ${a.hotspot.y}%)` : '（未定位）'}`,
          ] as [string,string])}
          onChange={setPlacingId}
        />
        {placingAction && <Button onClick={()=>setPlacingId('')}>取消定位</Button>}
        {!expanded && onExpand && <Button icon={ArrowsOut} onClick={onExpand}>放大定位</Button>}
      </div>
      {allWarnings.length>0 && <ul className="sb-hotspot-warnings" aria-label="热区自检提示">
        {allWarnings.map((warning,i)=><li key={i}><Warning size={14} aria-hidden/><span>{warning}</span></li>)}
      </ul>}
    </div>}
    {expanded && actions.length>0 && <ul className="sb-scene-coord-list" aria-label="背景图热区列表">
      {actions.map(action=><HotspotActionRow
        key={action.id+':'+JSON.stringify(action.hotspot)}
        action={action}
        active={placingId===action.id}
        onPick={()=>setPlacingId(placingId===action.id?'':action.id)}
        onSave={point=>onSetHotspot(action.id,point)}
        onClear={()=>onClearHotspot(action.id)}
        onInspect={action.subjectIsObject && action.subject ? ()=>onInspectObject(action.subject!) : undefined}
      />)}
    </ul>}
  </div>;
}

function HotspotActionRow({
  action,
  active,
  onPick,
  onSave,
  onClear,
  onInspect,
}:{
  action:SceneHotspotAction;
  active:boolean;
  onPick:()=>void;
  onSave:(point:ActionHotspot)=>void;
  onClear:()=>void;
  onInspect?:()=>void;
}){
  const [x,setX]=useState(action.hotspot?String(action.hotspot.x):'');
  const [y,setY]=useState(action.hotspot?String(action.hotspot.y):'');
  const parsedX=x.trim()===''?NaN:Number(x),parsedY=y.trim()===''?NaN:Number(y);
  const valid=!action.movement && Number.isFinite(parsedX) && Number.isFinite(parsedY)
    && parsedX>=HOTSPOT_MIN && parsedX<=HOTSPOT_MAX && parsedY>=HOTSPOT_MIN && parsedY<=HOTSPOT_MAX;
  const dirty=!action.hotspot || roundHotspotCoordinate(parsedX)!==action.hotspot.x || roundHotspotCoordinate(parsedY)!==action.hotspot.y;
  return <li className="sb-scene-coord-row">
    <div className="sb-scene-coord-info">
      {onInspect ? <button type="button" onClick={onInspect}>{action.label}</button> : <strong>{action.label}</strong>}
      <small>{action.movement?'移动类行动（不可设热区）':action.subjectName && action.subjectName!==action.label ? action.subjectName : '场景行动'}</small>
    </div>
    <form className="sb-scene-coord-form" onSubmit={e=>{e.preventDefault();if(valid)onSave({x:parsedX,y:parsedY});}}>
      {!action.movement && <>
        <Field label="X (%)"><Input type="number" min={HOTSPOT_MIN} max={HOTSPOT_MAX} step="0.1" aria-label={action.label+' X 坐标'} value={x} onChange={setX}/></Field>
        <Field label="Y (%)"><Input type="number" min={HOTSPOT_MIN} max={HOTSPOT_MAX} step="0.1" aria-label={action.label+' Y 坐标'} value={y} onChange={setY}/></Field>
        <Button type="submit" disabled={!valid||!dirty}>保存</Button>
        <Button icon={Crosshair} variant={active?'primary':''} onClick={onPick}>{active?'点击图中位置…':'图上点选'}</Button>
      </>}
      {action.hotspot && <Button icon={Trash} aria-label={'清除热区 '+action.label} onClick={onClear}>清除</Button>}
    </form>
  </li>;
}

export function SceneHotspotModal({
  locationName,
  imageSrc,
  actions,
  imageChangedNotice,
  onDismissImageNotice,
  onInspectObject,
  onSetHotspot,
  onClearHotspot,
  close,
}:{
  locationName:string;
  imageSrc:string;
  actions:SceneHotspotAction[];
  imageChangedNotice?:boolean;
  onDismissImageNotice?:()=>void;
  onInspectObject:(id:string)=>void;
  onSetHotspot:(actionId:string,point:ActionHotspot)=>void;
  onClearHotspot:(actionId:string)=>void;
  close:()=>void;
}){
  return <Modal title={locationName+' · 背景图热区定位'} close={close}>
    <SceneHotspotMap
      locationName={locationName}
      imageSrc={imageSrc}
      actions={actions}
      expanded
      imageChangedNotice={imageChangedNotice}
      onDismissImageNotice={onDismissImageNotice}
      onInspectObject={id=>{close();onInspectObject(id);}}
      onSetHotspot={onSetHotspot}
      onClearHotspot={onClearHotspot}
    />
  </Modal>;
}
