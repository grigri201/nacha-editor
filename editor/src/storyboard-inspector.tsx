import {useEffect,useState} from 'react';
import {Markdown} from './controls';
import {ArrowLeft,Plus,Trash,X,Archive} from '@phosphor-icons/react';
import {useEditor} from './context';
import {Button,Field,IconButton,Input,JsonEditor,NumberField,Ordered,Select,SourceLinks,Textarea} from './controls';
import {description,label,record} from './model';
import {StoryboardDialogueEditor} from './storyboard-dialogue-editor';
import {StoryboardActorTabs} from './storyboard-actor-tabs';
import {PortraitField} from './portrait-field';
import {conditionLabels,type Condition} from '../shared/storyboard-status';
import {setActorCondition,addAction,boardNodes,boardFor,ensureNode,setLocation,setHidden,timelineText,validMinute,type Cue} from './storyboard-model';

import {SceneInspector} from './storyboard-scene';
import {LocationObjects} from './storyboard-objects';
import type {SceneObject} from '../shared/scene-objects';

import {ACTION_MINUTES,storyboardDuration,validDuration} from '../shared/action-timing';

const conditionOptions=Object.entries(conditionLabels);

export function StoryboardCreate({phase,kind,close,created}:{phase:string;kind:'actor'|'location';close:()=>void;created:(id:string)=>void}){
 const {d,change,flushSave}=useEditor();const [name,setName]=useState('');const [body,setBody]=useState('');const [portrait,setPortrait]=useState<string|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [createdId,setCreatedId]=useState<string>();
 const submit=async()=>{if(!name.trim()||busy)return;setBusy(true);setError('');try{
  const row=record('entities',{...(createdId?{id:createdId}:{}),kind,name:name.trim(),description:body,...(kind==='actor'?{portrait_asset:portrait}:{})});
  change(n=>{const existing=n.entities.find(e=>e.id===createdId);if(existing)Object.assign(existing,{name:row.name,description:body,...(kind==='actor'?{portrait_asset:portrait}:{})});else n.entities.push(row);ensureNode(n,phase,row.id);});setCreatedId(row.id);
  if(flushSave&&!(await flushSave()))throw Error('保存失败，输入已保留，请重试。');created(row.id);
 }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}};
 return <section className="sb-create" aria-label={kind==='actor'?'新增角色':'新增地点'}><header><Button icon={ArrowLeft} onClick={close} disabled={busy}>返回故事板</Button><h1>{kind==='actor'?'新增角色':'新增地点'}</h1></header><form onSubmit={e=>{e.preventDefault();void submit();}}><Field label="名称"><Input autoFocus value={name} maxLength={8000} onChange={setName}/></Field>{kind==='actor'&&<PortraitField value={portrait} onChange={setPortrait}/>}<Field label="描述"><Textarea value={body} maxLength={8000} rows={6} onChange={setBody}/></Field>{error&&<p role="alert" className="error">{error}</p>}<div className="row"><Button onClick={close} disabled={busy}>取消</Button><Button type="submit" variant="primary" disabled={!name.trim()||busy}>{busy?'保存中…':createdId?'重试保存并返回':'创建并返回'}</Button></div></form></section>;
}

export function StoryboardInspector({phase,entityId,minute,trackAt,close,onSeek,onEncounters,objects,onInspectObject}:{objects:SceneObject[];onInspectObject:(id:string)=>void;onEncounters?:(location:string)=>void;phase:string;entityId:string;minute:number;trackAt:(at:number)=>string;close:()=>void;onSeek:(n:number)=>void}){
 const {d,change,patch,remove}=useEditor();const entity=d.entities.find(e=>e.id===entityId);const board=boardFor(d,phase);const node=d.storyboard_nodes.find(n=>n.storyboard===board?.id&&n.entity===entityId);
 const [condition,setCondition]=useState<Condition|''>('');
 const [duration,setDuration]=useState<number|undefined>(ACTION_MINUTES);
 const [text,setText]=useState('');const [location,setPlace]=useState('');const [error,setError]=useState('');const [at,setAt]=useState(minute);const [editing,setEditing]=useState<string|null>(null);
 useEffect(()=>setAt(minute),[minute]);
 useEffect(()=>{const previous=document.activeElement as HTMLElement;return()=>previous?.focus();},[]);
 if(!entity)return null;
 const cues=(d.storyboard_cues.filter(c=>c.node===node?.id&&(c.track??'')===trackAt(c.at_minute)) as Cue[]).map((r,i)=>({...r,ordinal:i})).sort((a,b)=>a.at_minute-b.at_minute||a.ordinal-b.ordinal);
 const attempt=(fn:()=>void)=>{try{fn();setError('');}catch(e){setError(e instanceof Error?e.message:String(e));}};
 const associate=(id:string|null)=>attempt(()=>change(n=>{
  if(id){const target=n.entities.find(e=>e.id===id)!;if(target.phase_scope?.mode==='selected'&&!target.phase_scope.phase_ids.includes(phase))target.phase_scope={mode:'selected',phase_ids:[...target.phase_scope.phase_ids,phase]};}
  setLocation(n,phase,entityId,at,id,trackAt(at));
 }));
 const details = <>
  {entity.kind==='actor'&&<section className="sb-actor-details" aria-label="角色详细信息">{description(d,entity)?<Markdown text={description(d,entity)}/>:<p className="sb-empty-label">暂无描述</p>}<div className="sb-history"><b>本幕已做的事</b>{cues.some(c=>c.kind==='action'&&c.at_minute<=minute)?<ul>{cues.filter(c=>c.kind==='action'&&c.at_minute<=minute).map(c=><li key={c.id}>{c.text}</li>)}</ul>:<p className="sb-empty-label">截至当前时刻暂无行动记录</p>}</div></section>}
  {entity.kind==='location'&&onEncounters&&<Button onClick={()=>onEncounters(entity.id)}>此地点的战斗与追逐 · {(d.encounters??[]).filter(e=>e.phase===phase&&e.location===entity.id).length}</Button>}
  {entity.kind==='location'&&<SceneInspector phase={phase} location={entity} minute={minute} trackAt={trackAt} onSeek={onSeek} objects={objects} onInspectObject={onInspectObject}/>}
  {entity.kind==='location'&&<LocationObjects phase={phase} location={entity.id} objects={objects} onInspect={onInspectObject}/>}
  <div className="row wrap"><Button icon={Archive} onClick={()=>attempt(()=>{change(n=>setHidden(n,phase,entityId,!node?.hidden));close();})}>{node?.hidden?'放回本幕':'收起本幕'}</Button></div>
  {entity.kind==='actor'&&<><PortraitField value={entity.portrait_asset} onChange={id=>patch('entities',entity.id,{portrait_asset:id})}/><h3 className="sb-section-title">当前记录时刻</h3><NumberField label="距本幕起点的分钟数" min={0} value={at} onChange={v=>setAt(v??0)}/><div className="row"><Button onClick={()=>setAt(minute)}>使用游标时刻</Button><Button onClick={()=>onSeek(at)} disabled={!validMinute(at,board?.origin)}>定位</Button></div><small>{timelineText(at,board?.origin,true)}</small>
  <Field label="地点"><Select aria-label="角色地点" value={location} empty="选择地点" options={d.entities.filter(e=>e.kind==='location').map(e=>[e.id,e.name])} onChange={setPlace}/></Field>
  <div className="row wrap"><Button disabled={!location||!validMinute(at,board?.origin)} onClick={()=>associate(location)}>关联此刻地点</Button><Button disabled={!validMinute(at,board?.origin)} onClick={()=>associate(null)}>从此刻解除</Button>{entity.initial?.location&&<Button onClick={()=>attempt(()=>change(n=>{const target=n.entities.find(e=>e.id===entity.initial.location);if(target?.phase_scope?.mode==='selected'&&!target.phase_scope.phase_ids.includes(phase))target.phase_scope.phase_ids.push(phase);setLocation(n,phase,entityId,0,entity.initial.location,trackAt(0));} ))}>采用初始地点</Button>}</div>
  <Field label="角色状态"><Select empty="选择状态" value={condition} options={conditionOptions} onChange={v=>setCondition(v as Condition|'')}/></Field>
  <Button disabled={!condition||!validMinute(at,board?.origin)} onClick={()=>condition&&attempt(()=>change(n=>setActorCondition(n,phase,entityId,at,condition,trackAt(at))))}>记录状态变化</Button>
  <Field label="行动"><Textarea value={text} rows={3} maxLength={8000} onChange={setText}/></Field><NumberField label="行动耗时（分钟）" min={ACTION_MINUTES} value={duration} onChange={setDuration}/><Button icon={Plus} disabled={!validDuration(duration,ACTION_MINUTES)||!text.trim()||!validMinute(at,board?.origin)} onClick={()=>attempt(()=>{change(n=>addAction(n,phase,entityId,at,text,trackAt(at),{duration_minutes:duration}));setText('');setDuration(ACTION_MINUTES);})}>记录行动</Button>
  <Button icon={Plus} onClick={()=>setEditing('new-dialogue')}>新增对话</Button>{editing==='new-dialogue'&&<StoryboardDialogueEditor trackAt={trackAt} phase={phase} actor={entityId} minute={at} close={()=>setEditing(null)}/>}
  <h3 className="sb-section-title">时间记录 · {cues.length}</h3><ol className="sb-cue-list">{cues.map(cue=><li key={cue.id} className={cue.at_minute<=minute?'past':'future'}><button className="sb-cue-time" onClick={()=>onSeek(cue.at_minute)}>{timelineText(cue.at_minute,board?.origin,true)}</button><p>{cue.kind==='status'?`状态 · ${conditionLabels[cue.status!]}`:cue.kind==='dialogue'?`${cue.scene} · 第${cue.round}轮 · ${cue.text}`:cue.kind==='action'?cue.text:cue.location?`地点 · ${label(d,cue.location)}`:'未关联地点'}</p><div className="row"><Button onClick={()=>setEditing(editing===cue.id?null:cue.id)}>编辑</Button>{cue.kind!=='action'&&<Button icon={Trash} onClick={()=>remove('storyboard_cues',cue.id)}>删除记录</Button>}</div>{cue.kind==='action'&&<Ordered onRemove={()=>remove('storyboard_cues',cue.id)} removeLabel="删除行动记录" index={cues.filter(c=>c.kind==='action'&&c.at_minute===cue.at_minute).findIndex(c=>c.id===cue.id)} total={cues.filter(c=>c.kind==='action'&&c.at_minute===cue.at_minute).length} onMove={delta=>change(n=>{const peers=n.storyboard_cues.filter(c=>c.node===cue.node&&(c.track??'')===(cue.track??'')&&c.kind==='action'&&c.at_minute===cue.at_minute);const i=peers.findIndex(c=>c.id===cue.id);const a=n.storyboard_cues.findIndex(c=>c.id===peers[i]?.id),b=n.storyboard_cues.findIndex(c=>c.id===peers[i+delta]?.id);if(a>=0&&b>=0)[n.storyboard_cues[a],n.storyboard_cues[b]]=[n.storyboard_cues[b],n.storyboard_cues[a]];})}/>} {editing===cue.id&&cue.kind==='dialogue'&&<StoryboardDialogueEditor trackAt={trackAt} key={cue.id} phase={phase} actor={entityId} minute={cue.at_minute} cue={cue} close={()=>setEditing(null)}/>} {editing===cue.id&&cue.kind!=='dialogue'&&<CueEditor trackAt={trackAt} key={cue.id} cue={cue as Cue} phase={phase} close={()=>setEditing(null)}/>}<details><summary>资料来源</summary><SourceLinks target={cue.id}/></details></li>)}</ol></>}

  {error&&<p role="alert" className="error">{error}</p>}
  {node&&<details><summary>节点数据</summary><JsonEditor value={node} onChange={value=>change(n=>{n.storyboard_nodes=n.storyboard_nodes.map(r=>r.id===node.id?value:r);})}/><SourceLinks target={node.id}/><Button icon={Trash} onClick={()=>remove('storyboard_nodes',node.id)}>删除节点记录</Button></details>}
 </>;
 return <aside className="sb-inspector" aria-label="故事板记录编辑">
  <header><h2>{entity.name}</h2><IconButton icon={X} label="关闭记录编辑" onClick={close}/></header>
  {entity.kind==='actor'
   ? <StoryboardActorTabs initial={entity.initial}>{details}</StoryboardActorTabs>
   : <div className="sb-inspector-body">{details}</div>}
 </aside>;
}
export function CueEditor({cue,phase,trackAt,close}:{trackAt:(at:number)=>string;cue:Cue;phase:string;close:()=>void}){
 const {d,change}=useEditor();const [condition,setCondition]=useState<Condition>(cue.status??'normal');const [at,setAt]=useState(cue.at_minute);const [text,setText]=useState(cue.text||'');const [location,setPlace]=useState(cue.location||'');const [error,setError]=useState('');
 const [duration,setDuration]=useState<number|undefined>(()=>storyboardDuration(cue));
 return <form className="sb-cue-edit" onSubmit={e=>{e.preventDefault();try{
  if(!validMinute(at,boardFor(d,phase)?.origin))throw Error('时间不合法');
  if(cue.kind==='action'&&!validDuration(duration,ACTION_MINUTES))throw Error('行动至少需要 10 分钟');
  if(cue.kind==='action'&&(!text.trim()||text.length>8000))throw Error('行动须为 1–8000 字符');
  if(cue.kind==='location'&&location&&boardNodes(d,phase).some(n=>(n.node.id===cue.node||n.entity.id===location)&&n.node.hidden))throw Error('请先将角色和地点放回本幕，再建立关联');
  if(cue.kind==='location'&&d.storyboard_cues.some(c=>c.id!==cue.id&&c.node===cue.node&&(c.track??'')===trackAt(at)&&c.kind==='location'&&c.at_minute===at))throw Error('此刻已有地点记录，请修改已有记录');
  if(cue.kind==='status'&&d.storyboard_cues.some(c=>c.id!==cue.id&&c.node===cue.node&&(c.track??'')===trackAt(at)&&c.kind==='status'&&c.at_minute===at))throw Error('此刻已有状态记录，请修改已有记录');
  change(n=>{const row=n.storyboard_cues.find(c=>c.id===cue.id);if(!row)throw Error('记录已被删除');row.at_minute=at;if(trackAt(at))row.track=trackAt(at);else delete row.track;if(cue.kind==='action'){row.text=text.trim();row.duration_minutes=duration;}else if(cue.kind==='status')row.status=condition;else{if(location){const target=n.entities.find(e=>e.id===location)!;if(target.phase_scope?.mode==='selected'&&!target.phase_scope.phase_ids.includes(phase))target.phase_scope.phase_ids.push(phase);ensureNode(n,phase,location);}row.location=location||null;}});close();
 }catch(e){setError(e instanceof Error?e.message:String(e));}}}><NumberField label="发生分钟" value={at} min={0} onChange={v=>setAt(v??0)}/>{cue.kind==='action'?<><NumberField label="行动耗时（分钟）" min={ACTION_MINUTES} value={duration} onChange={setDuration}/><Field label="行动正文"><Textarea value={text} maxLength={8000} onChange={setText}/></Field></>:cue.kind==='status'?<Field label="记录状态"><Select empty={false} value={condition} options={conditionOptions} onChange={v=>setCondition(v as Condition)}/></Field>:<Field label="记录地点"><Select value={location} onChange={setPlace} empty="未关联地点" options={d.entities.filter(e=>e.kind==='location').map(e=>[e.id,e.name])}/></Field>}{error&&<p className="error" role="alert">{error}</p>}<div className="row"><Button type="submit" variant="primary" disabled={!validMinute(at,boardFor(d,phase)?.origin)||cue.kind==='action'&&(!text.trim()||!validDuration(duration,ACTION_MINUTES))}>保存记录</Button><Button onClick={close}>取消</Button></div></form>;
}
