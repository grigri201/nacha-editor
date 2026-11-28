import {useState} from 'react';
import {GitBranch,Check,Plus,PencilSimple,Trash} from '@phosphor-icons/react';
import {useEditor} from './context';
import {Button,Field,IconButton,Input,Select,RefSelect} from './controls';
import {attrs,label,type Document} from './model';
import type {BranchCondition,TimelineBranch,TimeMarker} from './storyboard-model';

export const trackName=(track?:string)=>track||'主线';
const comparisons={gte:'≥',lte:'≤',eq:'='};
export function branchConditionText(d:Document,c:BranchCondition) {
 switch(c.kind){
  case 'always':return '无条件';
  case 'item':return '玩家'+(c.held?'持有':'未持有')+'「'+label(d,c.item)+'」';
  case 'attribute':return '玩家'+attrs[c.attribute]+' '+comparisons[c.op]+' '+c.value;
  case 'check':return '「'+label(d,c.check)+'」检定'+(c.passed?'通过':'未通过');
 }
}
function newCondition(kind:string):BranchCondition{
 switch(kind){
  case 'item':return {kind,item:'',held:true};
  case 'attribute':return {kind,attribute:'str',op:'gte',value:50};
  case 'check':return {kind,check:'',passed:true};
  default:return {kind:'always'};
 }
}

function BranchForm({branch,tracks,save,close}:{branch?:TimelineBranch;tracks:string[];save:(branch:TimelineBranch)=>void;close:()=>void}){
 const [target,setTarget]=useState(branch?.target??'');
 const [newTrack,setNewTrack]=useState(!branch);
 const [c,set]=useState<BranchCondition>(branch?.condition??newCondition('item'));
 const [error,setError]=useState('');
 return <form className="sb-branch-form" aria-label="编辑时间线分支" onSubmit={e=>{
  e.preventDefault();
  try{
   if(newTrack&&(!target.trim()||target.trim()==='主线'))throw Error('请填写独立的线路名称');
   if(newTrack&&tracks.includes(target.trim()))throw Error('同名线路已存在，请选择「接入已有线路」');
   if(c.kind==='item'&&!c.item||c.kind==='check'&&!c.check)throw Error('请选择条件引用的记录');
   if(c.kind==='attribute'&&!Number.isSafeInteger(c.value))throw Error('属性值须为整数');
   save({target:target.trim(),condition:c});
  }catch(e){setError(e instanceof Error?e.message:String(e));}
 }}>
  {!branch&&<><Field label="去向"><Select empty={false} value={newTrack?'new':'existing'} options={[['new','新建线路'],...(tracks.length?[['existing','接入已有线路'] as [string,string]]:[])]} onChange={v=>{setNewTrack(v==='new');setTarget(v==='new'?'':tracks[0]);}}/></Field>
  {newTrack?<Field label="线路名称"><Input required maxLength={80} value={target} onChange={setTarget}/></Field>:<Field label="目标线路"><Select empty={false} value={target} onChange={setTarget} options={tracks.map(t=>[t,trackName(t)])}/></Field>}</>}
  <Field label="分支条件"><Select empty={false} value={c.kind} onChange={v=>set(newCondition(v))} options={[['item','持有物品'],['attribute','玩家属性'],['check','检定结果'],['always','无条件']]}/></Field>
  {c.kind==='item'&&<div className="grid two"><Field label="物品"><RefSelect label="条件物品" kinds={['item']} value={c.item} onChange={item=>set({...c,item})}/></Field><Field label="持有状态"><Select empty={false} value={String(c.held)} options={[['true','持有'],['false','未持有']]} onChange={v=>set({...c,held:v==='true'})}/></Field></div>}
  {c.kind==='attribute'&&<div className="row wrap"><Field label="玩家属性"><Select empty={false} value={c.attribute} options={Object.entries(attrs)} onChange={attribute=>set({...c,attribute})}/></Field><Field label="比较"><Select empty={false} value={c.op} options={Object.entries(comparisons)} onChange={op=>set({...c,op:op as keyof typeof comparisons})}/></Field><Field label="属性值"><Input required type="number" step={1} value={Number.isFinite(c.value)?c.value:''} onChange={v=>set({...c,value:v===''?NaN:Number(v)})}/></Field></div>}
  {c.kind==='check'&&<div className="grid two"><Field label="检定"><RefSelect label="条件检定" collections={['checks']} value={c.check} onChange={check=>set({...c,check})}/></Field><Field label="要求结果"><Select empty={false} value={String(c.passed)} options={[['true','通过'],['false','未通过']]} onChange={v=>set({...c,passed:v==='true'})}/></Field></div>}
  {error&&<p role="alert" className="error">{error}</p>}
  <div className="row"><Button type="submit" variant="primary">保存分支</Button><Button onClick={close}>取消</Button></div>
 </form>;
}

export function MarkerBranches({marker,onChoose}:{marker:TimeMarker;onChoose:()=>void}){
 const {d,change}=useEditor();
 const [editing,setEditing]=useState<{target?:string}|null>(null);
 const branches=marker.branches??[],source=marker.track??'',selected=marker.selected_track??source;
 const tracks=new Set(['']);
 const nodes=new Set(d.storyboard_nodes.filter(n=>n.storyboard===marker.storyboard).map(n=>n.id));
 for(const row of d.storyboard_markers.filter(m=>m.storyboard===marker.storyboard) as TimeMarker[]){
  tracks.add(row.track??'');
  for(const b of row.branches??[])tracks.add(b.target);
 }
 for(const c of d.storyboard_cues)if(nodes.has(c.node)&&c.track)tracks.add(c.track);
 const edit=(fn:(m:TimeMarker)=>void)=>change(doc=>{
  const m=doc.storyboard_markers.find(r=>r.id===marker.id) as TimeMarker|undefined;
  if(!m)throw Error('时间点已不存在');
  fn(m);
 });
 function choose(target:string){
  edit(m=>{if(target===source)delete m.selected_track;else m.selected_track=target;});
  onChoose();
 }
 return <section className="sb-marker-branches" aria-label="时间线分支">
  <header className="row spread"><h3><GitBranch size={18}/> 时间线分支</h3>{!editing&&<Button icon={Plus} onClick={()=>setEditing({})}>添加分支</Button>}</header>
  {branches.length>0&&<div className="sb-branch-list">
   {[{target:source,condition:null},...branches].map(b=><div key={b.target} className="sb-branch-row">
    <button type="button" aria-pressed={selected===b.target} onClick={()=>choose(b.target)}><span>{trackName(b.target)}{selected===b.target&&<Check size={16}/>}</span><small>{b.condition?branchConditionText(d,b.condition):'沿当前线路继续'}</small></button>
    {b.condition&&<><IconButton icon={PencilSimple} label={'编辑分支条件：'+trackName(b.target)} onClick={()=>setEditing({target:b.target})}/><IconButton icon={Trash} label={'移除分支：'+trackName(b.target)} onClick={()=>{edit(m=>{m.branches=m.branches?.filter(x=>x.target!==b.target);if(m.selected_track===b.target)delete m.selected_track;});setEditing(null);}}/></>}
   </div>)}
  </div>}
  {editing&&<BranchForm key={JSON.stringify(editing)} branch={branches.find(b=>b.target===editing.target)} tracks={[...tracks].filter(t=>t!==source&&!branches.some(b=>b.target===t))} close={()=>setEditing(null)} save={b=>{
   if(b.target===source||editing.target===undefined&&branches.some(x=>x.target===b.target))throw Error('此线路已在当前打点中');
   edit(m=>{m.branches=editing.target===undefined?[...(m.branches??[]),b]:(m.branches??[]).map(x=>x.target===editing.target?b:x);});setEditing(null);
  }}/>}
 </section>;
}
