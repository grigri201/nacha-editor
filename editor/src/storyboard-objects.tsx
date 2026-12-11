import {useState} from 'react';
import {Archive,Cube,FileText,LinkSimple,Package,X} from '@phosphor-icons/react';
import {objectLabels,unassignedSceneActions,type ObjectKind,type SceneObject} from '../shared/scene-objects';
import {clearActionHotspot,HOTSPOT_MAX,HOTSPOT_MIN,isMovementAction,roundHotspotCoordinate,setActionHotspot,singleVisibilityLocation,type ActionHotspot} from '../shared/action-hotspots';
import {editorResource} from './api';
import {useEditor} from './context';
import {Button,Field,IconButton,Input,Markdown,Select,Textarea} from './controls';
import {record} from './model';
import {PortraitField} from './portrait-field';
import {linkSceneObject,OBJECT_WIDTH,OBJECT_HEIGHT,type Point} from './storyboard-model';
import {checkText} from './storyboard-path-details';

const icons={item:Package,object:Cube,container:Archive,information:FileText};

function ObjectArtwork({object,moduleId}:{object:SceneObject;moduleId:string}){
  const [failed,setFailed]=useState(false);
  const Icon=icons[object.kind];
  return object.file&&!failed
    ? <img src={editorResource('/api/modules/'+moduleId+'/files/'+object.file)} alt="" draggable={false} onError={()=>setFailed(true)}/>
    : <Icon size={36} weight="light" aria-hidden/>;
}

export function ObjectCard({object,moduleId,point,selected,onDrag,onConnect,onEdit,onNudge}:{
  object:SceneObject;moduleId:string;point:Point;selected:boolean;onDrag:React.PointerEventHandler;
  onConnect:React.PointerEventHandler;onEdit:()=>void;onNudge:React.KeyboardEventHandler;
}){
  const label=objectLabels[object.kind]+'：'+object.name;
  return <div data-sb-node={object.id} className={'sb-object'+(selected?' selected':'')}
    style={{left:point.x,top:point.y,width:OBJECT_WIDTH,height:OBJECT_HEIGHT}}>
    <button type="button" className="sb-object-face" aria-label={label} title={label}
      onPointerDown={onDrag} onKeyDown={onNudge} onClick={onEdit}>
      <span className="sb-object-picture"><ObjectArtwork key={object.file} object={object} moduleId={moduleId}/></span>
      <span className="sb-object-name">{object.name}</span>
    </button>
    <button type="button" className="sb-port" aria-label={'关联地点 '+object.name} title="关联地点"
      onPointerDown={onConnect} onClick={e=>{if(!e.detail)onEdit();}}><LinkSimple size={14}/></button>
  </div>;
}

export function LocationObjects({phase,location,objects,onInspect}:{phase:string;location:string;objects:SceneObject[];onInspect:(id:string)=>void}){
  const {d,change}=useEditor();
  const [selection,setSelection]=useState(''),[kind,setKind]=useState<ObjectKind>('item');
  const [name,setName]=useState(''),[body,setBody]=useState('');
  const linked=objects.filter(o=>o.links.some(l=>l.location===location));
  const available=objects.filter(o=>!linked.includes(o));
  const unassigned=unassignedSceneActions(d,phase,new Set([location]));
  const create=selection==='new';
  function submit(e:React.FormEvent){
    e.preventDefault();
    if(create&&!name.trim())return;
    const existing=available.find(o=>o.id===selection);
    if(!create&&!existing)return;
    let id=existing?.id??'';
    change(d=>{
      if(existing){linkSceneObject(d,existing,location);return;}
      const title=name.trim();
      if(kind==='information'){
        const text=record('texts',{name:title,body:body.trim()});
        const info=record('information',{name:title,text:text.id});
        d.texts.push(text);d.information.push(info);id=info.id;
      }else{
        const entity=record('entities',{kind,name:title,description:body.trim()});
        d.entities.push(entity);id=entity.id;
      }
      linkSceneObject(d,{id,kind},location);
    });
    setSelection('');setName('');setBody('');
    onInspect(id);
  }
  return <section className="sb-location-objects" aria-label="场景交互对象">
    <h3>交互对象 · {linked.length}</h3>
    {linked.length>0&&<ul className="sb-object-list">{linked.map(o=>{
      const Icon=icons[o.kind];
      return <li key={o.id}><button type="button" onClick={()=>onInspect(o.id)}><Icon size={18} aria-hidden/>{o.name}</button><small>{objectLabels[o.kind]}</small></li>;
    })}</ul>}
    <details><summary>添加交互对象</summary><form onSubmit={submit}>
      <Field label="对象"><Select aria-label="选择交互对象" value={selection} empty="选择对象" onChange={setSelection}
        options={[[ 'new','新建对象…'],...available.map(o=>[o.id,objectLabels[o.kind]+' · '+o.name] as [string,string])]}/></Field>
      {create&&<>
        <Field label="对象类型"><Select empty={false} value={kind} options={Object.entries(objectLabels)} onChange={v=>setKind(v as ObjectKind)}/></Field>
        <Field label="对象名称"><Input value={name} onChange={setName} maxLength={8000}/></Field>
        <Field label={kind==='information'?'信息正文':'对象描述'}><Textarea value={body} onChange={setBody} rows={3} maxLength={8000}/></Field>
      </>}
      <Button type="submit" disabled={create?!name.trim():!available.some(o=>o.id===selection)}>{create?'创建并关联':'关联到此地点'}</Button>
    </form></details>
    {unassigned.length>0&&<details><summary>待关联对象的操作 · {unassigned.length}</summary>
      <ul>{unassigned.map(a=><li key={a.id}>{a.name}</li>)}</ul>
      <p className="muted">打开对应的对象卡，在「添加操作」中选择已有操作。</p>
    </details>}
  </section>;
}

function ActionHotspotForm({
  actionName,
  hotspot,
  movement,
  locationOptions,
  currentLocation,
  onSave,
  onClear,
}:{
  actionName:string;
  hotspot?:ActionHotspot;
  movement:boolean;
  locationOptions:[string,string][];
  currentLocation:string|null;
  onSave:(point:ActionHotspot,locationId?:string)=>void;
  onClear:()=>void;
}){
  const [x,setX]=useState(hotspot?String(hotspot.x):'');
  const [y,setY]=useState(hotspot?String(hotspot.y):'');
  const [loc,setLoc]=useState(currentLocation??locationOptions[0]?.[0]??'');
  const parsedX=x.trim()===''?NaN:Number(x),parsedY=y.trim()===''?NaN:Number(y);
  const targetLoc=loc||currentLocation||'';
  const valid=!movement && Boolean(targetLoc) && Number.isFinite(parsedX) && Number.isFinite(parsedY)
    && parsedX>=HOTSPOT_MIN && parsedX<=HOTSPOT_MAX && parsedY>=HOTSPOT_MIN && parsedY<=HOTSPOT_MAX;
  const dirty=!hotspot || roundHotspotCoordinate(parsedX)!==hotspot.x || roundHotspotCoordinate(parsedY)!==hotspot.y || targetLoc!==currentLocation;
  if(movement){
    return <div className="sb-action-hotspot-form">
      <small className="muted">移动类行动不支持设置背景图热区。</small>
      {hotspot&&<Button aria-label={'清除热区 '+actionName} onClick={onClear}>清除热区</Button>}
    </div>;
  }
  return <form className="sb-action-hotspot-form" onSubmit={e=>{e.preventDefault();if(valid)onSave({x:parsedX,y:parsedY},targetLoc);}}>
    {locationOptions.length>1&&<Field label="热区所属地点"><Select empty={false} aria-label={actionName+' 热区地点'} value={targetLoc} options={locationOptions} onChange={setLoc}/></Field>}
    <div className="sb-rule-pair">
      <Field label="热区 X (%)"><Input type="number" min={HOTSPOT_MIN} max={HOTSPOT_MAX} step="0.1" aria-label={actionName+' 热区 X'} value={x} onChange={setX}/></Field>
      <Field label="热区 Y (%)"><Input type="number" min={HOTSPOT_MIN} max={HOTSPOT_MAX} step="0.1" aria-label={actionName+' 热区 Y'} value={y} onChange={setY}/></Field>
    </div>
    {!targetLoc&&<small className="muted">请先为对象关联地点，再设置背景图热区。</small>}
    <div className="row">
      <Button type="submit" disabled={!valid||!dirty}>保存热区</Button>
      {hotspot&&<Button aria-label={'清除热区 '+actionName} onClick={onClear}>清除热区</Button>}
    </div>
  </form>;
}

function ObjectOperations({object,phase}:{object:SceneObject;phase:string}){
  const {d,catalog,change}=useEditor();
  const [selected,setSelected]=useState(''),[name,setName]=useState(''),[body,setBody]=useState('');
  const places=new Set(object.links.map(link=>link.location));
  const candidates=unassignedSceneActions(d,phase,places,true);
  const skillNames=new Map<string,string>((catalog.skills??[]).map((s:{code:string;name:string})=>[s.code,s.name]));
  const checksById=new Map(d.checks.map(c=>[c.id,c]));
  const locationOptions=object.links.map(l=>[l.location,String(d.entities.find(e=>e.id===l.location)?.name||'地点')] as [string,string]);
  const targetName=(id:string)=>id==='self'?'调查员':d.entities.find(e=>e.id===id)?.name||'待选对象';
  const create=selected==='new';
  function submit(e:React.FormEvent){
    e.preventDefault();
    if(create?!name.trim():!candidates.some(a=>a.id===selected))return;
    change(doc=>{
      const owner=doc.entities.find(r=>r.id===object.id);
      if(!owner)return;
      if(create){
        const action=record('actions',{name:name.trim(),subject:owner.id,phase_scope:owner.phase_scope??{mode:'all'}});
        action.plan.steps[0].branches.automatic.text=body.trim();
        doc.actions.push(action);
      }else{
        const action=unassignedSceneActions(doc,phase,places,true).find(a=>a.id===selected);
        if(!action)return;
        if(action.subject&&!places.has(action.subject))linkSceneObject(doc,object,action.subject);
        action.subject=owner.id;
      }
    });
    setSelected('');setName('');setBody('');
  }
  return <section className="sb-object-operations" aria-label="对象操作">
    <h3>操作 · {object.operations.length}</h3>
    <ul>{object.operations.map(op=>{
      const actionRow=d.actions.find(a=>a.id===op.id);
      const movement=actionRow?isMovementAction(actionRow,checksById):false;
      const currentLoc=actionRow?singleVisibilityLocation(actionRow.visibility):null;
      const details=op.steps.length>0||op.body||op.file||op.location||Boolean(actionRow);
      return <li key={op.id}>{details?<details><summary>{op.name}{op.hotspot?` · 热区 (${op.hotspot.x}%, ${op.hotspot.y}%)`:''}</summary>
        {op.location&&<small className="muted">{targetName(op.location)}</small>}
        {op.body&&<Markdown text={op.body}/>}
        {op.file&&<img className="sb-operation-image" src={editorResource('/api/modules/'+d.id+'/files/'+op.file)} alt={op.name}/>}
        {op.steps.length>0&&<ol aria-label="操作步骤">{op.steps.map((step,i)=><li key={i}>
          {step.label}{step.check&&<small>{checkText(step.check,skillNames,targetName)}</small>}
        </li>)}</ol>}
        {actionRow&&<ActionHotspotForm
          key={actionRow.id+':'+JSON.stringify([op.hotspot??null,currentLoc])}
          actionName={op.name}
          hotspot={op.hotspot}
          movement={movement}
          locationOptions={locationOptions}
          currentLocation={currentLoc}
          onSave={(point,locationId)=>change(doc=>{setActionHotspot(doc,actionRow.id,point,locationId);})}
          onClear={()=>change(doc=>{clearActionHotspot(doc,actionRow.id);})}
        />}
      </details>:<span>{op.name}</span>}</li>;
    })}</ul>
    <details><summary>添加操作</summary><form onSubmit={submit}>
      <Field label="操作"><Select aria-label="选择要添加的操作" value={selected} empty="选择操作" onChange={setSelected}
        options={[[ 'new','新建操作…'],...candidates.map(a=>[a.id,a.name||'未命名操作'] as [string,string])]}/></Field>
      {create&&<><Field label="操作名称"><Input value={name} onChange={setName} maxLength={200}/></Field>
        <Field label="操作正文"><Textarea value={body} onChange={setBody} rows={3} maxLength={8000}/></Field></>}
      <Button type="submit" disabled={create?!name.trim():!candidates.some(a=>a.id===selected)}>{create?'创建操作':'关联操作'}</Button>
    </form></details>
  </section>;
}

export function ObjectInspector({object,phase,locations,onLink,onInspect,close}:{
  object:SceneObject;phase:string;locations:{id:string;name:string}[];onLink:(location:string)=>void;onInspect:(id:string)=>void;close:()=>void;
}){
  const {d,patch,remove}=useEditor();
  const [location,setLocation]=useState('');
  const collection=object.kind==='information'?'information':'entities';
  const field=collection==='entities'?'item_image_asset':'image_asset';
  const row=d[collection].find(r=>r.id===object.id);
  const available=locations.filter(p=>!object.links.some(l=>l.location===p.id));
  return <aside className="sb-inspector" aria-label="交互对象详情">
    <header><h2>{object.name}</h2><IconButton icon={X} label="关闭对象详情" onClick={close}/></header>
    <div className="sb-inspector-body">
      <div className="sb-object-preview"><ObjectArtwork key={object.file} object={object} moduleId={d.id}/></div>
      <p className="muted">{objectLabels[object.kind]}</p>
      {collection==='entities'&&<ObjectOperations object={object} phase={phase}/>}
      {object.body&&<Markdown text={object.body}/>}
      <PortraitField label="对象配图" empty="使用正文插图或占位图" value={row?.[field]} onChange={id=>patch(collection,object.id,{[field]:id})}/>
      <h3>关联地点</h3>
      <ul className="sb-object-list">{object.links.map(link=>{
        const place=d.entities.find(e=>e.id===link.location);
        return <li key={link.location}><span>{locations.some(p=>p.id===link.location)
          ? <button type="button" onClick={()=>onInspect(link.location)}>{place?.name}</button>:place?.name}
          {link.initial&&<small>初始地点</small>}{link.discovery&&<small>发现渠道</small>}{link.fromAction&&<small>操作关联地点</small>}{link.fromEffect&&<small>由剧情触发</small>}</span>
          {link.placement&&<Button aria-label={'解除地点关联 '+place?.name} onClick={()=>remove('placements',link.placement!)}>{link.initial||link.discovery||link.fromAction||link.fromEffect?'解除手动关联':'解除关联'}</Button>}</li>;
      })}</ul>
      {available.length>0&&<div className="row">
        <Field label="添加地点"><Select value={location} options={available.map(p=>[p.id,p.name])} onChange={setLocation}/></Field>
        <Button disabled={!available.some(p=>p.id===location)} onClick={()=>{onLink(location);setLocation('');}}>关联地点</Button>
      </div>}
    </div>
  </aside>;
}
