import {editorResource} from './api';
import {useEffect,useMemo,useRef,useState} from 'react';
import {User} from '@phosphor-icons/react';
import {storyboardScene} from '../shared/storyboard-scene';
import {conditionLabels} from '../shared/storyboard-status';
import {type SceneObject} from '../shared/scene-objects';
import {clearActionHotspot,locationHotspotActions,setActionHotspot,type ActionHotspot} from '../shared/action-hotspots';
import {useEditor} from './context';
import {Button,Field,Markdown,Textarea} from './controls';
import {PortraitField} from './portrait-field';
import {record,type Row} from './model';
import {boardFor,ensureNode,timelineText} from './storyboard-model';
import {SceneHotspotMap,SceneHotspotModal} from './scene-hotspot-map';

export function SceneInspector({phase,location,minute,trackAt,onSeek,objects=[],onInspectObject}:{
  phase:string;location:Row;minute:number;trackAt:(at:number)=>string;onSeek:(at:number)=>void;
  objects?:SceneObject[];onInspectObject?:(id:string)=>void;
}) {
  const {d,change,patch,remove,truthSupported}=useEditor();
  const [expanded,setExpanded]=useState(false);
  const [imageChangedNotice,setImageChangedNotice]=useState(false);
  const prevAssetRef=useRef<{locationId:string;asset:string|null}>({locationId:location.id,asset:location.scene_image_asset??null});
  const scene=useMemo(()=>storyboardScene(d,phase,minute,location.id),[d,phase,minute,location.id]);
  const linkedObjectIds=useMemo(()=>new Set(objects.filter(o=>o.links.some(l=>l.location===location.id)).map(o=>o.id)),[objects,location.id]);
  const hotspotActions=useMemo(()=>locationHotspotActions(d,phase,location.id,linkedObjectIds),[d,phase,location.id,linkedObjectIds]);
  const currentAsset=(location.scene_image_asset??null) as string|null;
  useEffect(()=>{
    const prev=prevAssetRef.current;
    if(prev.locationId!==location.id){
      prevAssetRef.current={locationId:location.id,asset:currentAsset};
      setImageChangedNotice(false);
      return;
    }
    if(prev.asset && currentAsset && prev.asset!==currentAsset && hotspotActions.some(a=>a.hotspot!==null)){
      setImageChangedNotice(true);
    }
    prevAssetRef.current={locationId:location.id,asset:currentAsset};
  },[location.id,currentAsset,hotspotActions]);
  if(!scene)return null;
  const board=boardFor(d,phase);
  const node=d.storyboard_nodes.find(n=>n.storyboard===board?.id && n.entity===location.id);
  const cues=d.storyboard_cues.filter(c=>c.node===node?.id && c.kind==='scene' && (c.track??'')===trackAt(c.at_minute))
    .sort((a,b)=>a.at_minute-b.at_minute);
  const exact=cues.find(c=>c.at_minute===minute);
  const file=(id:string|null)=>d.assets.find(a=>a.id===id)?.file_id;
  const assetUrl=(id:string)=>editorResource('/api/modules/'+d.id+'/files/'+id);
  const image=file(scene.image_asset);
  const imageSrc=image?assetUrl(image):undefined;
  const setHotspot=(actionId:string,point:ActionHotspot)=>change(n=>{setActionHotspot(n,actionId,point,location.id);});
  const clearHotspot=(actionId:string)=>change(n=>{clearActionHotspot(n,actionId);});
  const inspect=(id:string)=>onInspectObject?.(id);
  function save(text:string,isTruth:boolean) {
    change(n=>{
      const owner=ensureNode(n,phase,location.id),track=trackAt(minute);
      const current=n.storyboard_cues.find(c=>c.kind==='scene' && c.node===owner.id && c.at_minute===minute && (c.track??'')===track);
      const fields={text,...(truthSupported?{is_truth:isTruth}:{})};
      if(current)Object.assign(current,fields);
      else n.storyboard_cues.push(record('storyboard_cues',{kind:'scene',node:owner.id,at_minute:minute,...fields,...(track?{track}:{})}));
    });
  }
  return <section className="sb-scene-preview" aria-label="场景预览">
    <small>{timelineText(minute,board?.origin,true)}</small>
    {imageSrc&&<SceneHotspotMap
      locationName={scene.name}
      imageSrc={imageSrc}
      actions={hotspotActions}
      imageChangedNotice={imageChangedNotice}
      onDismissImageNotice={()=>setImageChangedNotice(false)}
      onInspectObject={inspect}
      onSetHotspot={setHotspot}
      onClearHotspot={clearHotspot}
      onExpand={()=>setExpanded(true)}
    />}
    {imageSrc&&expanded&&<SceneHotspotModal
      locationName={scene.name}
      imageSrc={imageSrc}
      actions={hotspotActions}
      imageChangedNotice={imageChangedNotice}
      onDismissImageNotice={()=>setImageChangedNotice(false)}
      onInspectObject={inspect}
      onSetHotspot={setHotspot}
      onClearHotspot={clearHotspot}
      close={()=>setExpanded(false)}
    />}
    {scene.truth&&<section className="sb-scene-truth" aria-label="场景真相"><strong>真相 · 实际发生</strong><Markdown text={scene.truth}/></section>}
    {scene.truth&&<h3>调查员可能获知</h3>}
    {scene.truth&&!scene.description?<p className="muted">暂无可获知的场景描述</p>:<Markdown text={scene.description}/>}
    <h3>当前在场 NPC</h3>
    {scene.npcs.length?<ul className="sb-present-actors">{scene.npcs.map(actor=>{
      const portrait=file(actor.portrait_asset);
      return <li key={actor.id}>{portrait?<img src={assetUrl(portrait)} alt=""/>:<User size={24} aria-hidden/>}
        <span>{actor.name}</span><small>{conditionLabels[actor.status]}</small></li>;
    })}</ul>:<p className="muted">此时没有在场 NPC。</p>}
    <details><summary>编辑场景配图和分时描述</summary>
      <PortraitField scene value={location.scene_image_asset} onChange={id=>patch('entities',location.id,{scene_image_asset:id})}/>
      <SceneDescriptionForm key={JSON.stringify([phase,location.id,trackAt(minute),minute,exact?.text,exact?.is_truth])}
        initial={exact?.text??scene.description} initialTruth={exact?.is_truth===true} truthSupported={truthSupported} onSave={save}/>
      {cues.length>0&&<ul className="sb-description-cues">{cues.map(c=><li key={c.id}>
        <Button onClick={()=>onSeek(c.at_minute)}>{timelineText(c.at_minute,board?.origin)} · {c.is_truth?'真相 · ':''}{c.text.slice(0,32)}</Button>
        <Button onClick={()=>remove('storyboard_cues',c.id)}>删除</Button></li>)}</ul>}
    </details>
  </section>;
}
function SceneDescriptionForm({initial,initialTruth,truthSupported,onSave}:{initial:string;initialTruth:boolean;truthSupported?:boolean;onSave:(value:string,isTruth:boolean)=>void}) {
  const [draft,setDraft]=useState(initial);
  const [isTruth,setTruth]=useState(initialTruth);
  return <form onSubmit={e=>{e.preventDefault();if(draft.trim())onSave(draft.trim(),isTruth);}}>
    <Field label="从游标时刻起的场景描述"><Textarea rows={4} value={draft} onChange={setDraft} maxLength={8000}/></Field>
    {truthSupported&&<label className="toggle"><input type="checkbox" checked={isTruth} onChange={e=>setTruth(e.target.checked)}/>设为真相（实际发生）</label>}
    <Button type="submit" disabled={!draft.trim()}>保存此刻描述</Button>
  </form>;
}
