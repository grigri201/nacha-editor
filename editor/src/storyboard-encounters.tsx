import {stringifyDraft} from './draft-json';
import {useEffect,useId,useRef,useState} from 'react';
import {ArrowLeft,FlagCheckered,GitBranch,Path,Sword,Trash,X} from '@phosphor-icons/react';
import {useEditor} from './context';
import {Button,Field,IconButton,Input,Select} from './controls';
import {copy,type Document,type Row} from './model';
import {belongsToPhase,recordName} from '../shared/authoring-queries';
import {branchNames,encounterNames,entityName,moveNames,newEncounter,sourceName,type Encounter,type EncounterTrigger} from '../shared/encounters';
import {encounterIssues} from '../shared/encounter-issues';
import {EncounterOutcomes,OutcomeSummary,options} from './encounter-outcomes';
import {EncounterRoute} from './encounter-route';

type Origin={location?:string};
function TriggerFields({doc,enc,change}:{doc:Document;enc:Encounter;change:(t:EncounterTrigger)=>void}){
  const t=enc.trigger,actions=doc.actions.filter(r=>belongsToPhase(r,enc.phase)),checks=doc.checks.filter(r=>belongsToPhase(r,enc.phase));
  const check=t.kind==='check'?checks.find(c=>c.id===t.check):undefined;
  function selectKind(kind:string){
    if(kind==='enter')change({kind});
    if(kind==='offer')change({kind,label:''});
    if(kind==='action')change({kind,action:actions[0]?.id??''});
    if(kind==='check')change({kind,check:checks[0]?.id??'',branch:'failure'});
  }
  return <><Field label="触发方式"><Select empty={false} value={t.kind} options={[[ 'enter','进入地点'],['offer','玩家选择行动'],['action','已有行动完成后'],['check','检定结果']]} onChange={selectKind}/></Field>
    {t.kind==='offer'&&<Field label="玩家可见的行动名称"><Input value={t.label} maxLength={200} onChange={label=>change({...t,label})}/></Field>}
    {t.kind==='action'&&<Field label="来源行动"><Select value={t.action} options={options(actions)} onChange={action=>change({...t,action})}/></Field>}
    {t.kind==='check'&&<div className="enc-pair"><Field label="来源检定"><Select options={options(checks)} value={t.check} onChange={id=>change({...t,check:id,branch:'failure'})}/></Field><Field label="触发结果"><Select empty={false} value={t.branch} options={Object.entries(branchNames).filter(([k])=>!check||Object.hasOwn(check.node?.branches??{},k))} onChange={branch=>change({...t,branch:branch as typeof t.branch})}/></Field></div>}
  </>;
}
function EncounterParty({doc,enc,change,places}:{doc:Document;enc:Encounter;change:(e:Encounter)=>void;places:Row[]}){
  const actors=[{id:'self',name:'调查员'},...doc.entities.filter(r=>r.kind==='actor'&&r.id!==doc.start.actor&&(belongsToPhase(r,enc.phase)||enc.participants.some(p=>p.actor===r.id)))];
  return <fieldset className="enc-party"><legend>{enc.kind==='combat'?'参战角色':'追逐参与者'}</legend>
    <small className="enc-help">{enc.kind==='combat'?'开战时，参战者须在触发地点。':'开始时，每位参与者须已在各自的起点。'}</small>
    {actors.map(r=>{
      const joined=enc.participants.some(p=>p.actor===r.id);
      const part=enc.kind==='chase'?enc.participants.find(p=>p.actor===r.id):undefined;
      return <div className="enc-member" key={r.id}><label className="enc-check"><input type="checkbox" checked={joined} disabled={r.id==='self'||!joined&&enc.participants.length>=20} onChange={()=>{
        if(enc.kind==='combat')change({...enc,participants:joined?enc.participants.filter(p=>p.actor!==r.id):[...enc.participants,{actor:r.id}]});
        else change({...enc,participants:joined?enc.participants.filter(p=>p.actor!==r.id):[...enc.participants,{actor:r.id,role:'fugitive',start:places.find(l=>l.id===r.initial?.location)?.id??enc.location}]});
      }}/>{r.name}</label>
      {enc.kind==='chase'&&part&&<div className="enc-pair">
        <Field label={r.name+'阵营'}><Select empty={false} options={[[ 'pursuer','追方'],['fugitive','逃方']]} value={part.role} onChange={role=>change({...enc,participants:enc.participants.map(p=>p.actor===r.id?{...p,role:role as typeof p.role}:p)})}/></Field>
        <Field label={r.name+'起点'}><Select disabled={r.id==='self'} options={options(places)} value={part.start} onChange={start=>change({...enc,participants:enc.participants.map(p=>p.actor===r.id?{...p,start}:p)})}/></Field>
      </div>}</div>;
    })}
    {actors.length<2&&<small className="enc-help">先在本幕添加一名 NPC，即可将其加入遭遇。</small>}
  </fieldset>;
}
function Workbench({initial,existing,done}:{initial:Encounter;existing:boolean;done:()=>void}){
  const {d,catalog,change,flushSave,notify,setBuffer}=useEditor();
  const [enc,edit]=useState(()=>copy(initial)),[newPaths,setNewPaths]=useState<Row[]>([]),[tab,setTab]=useState<'settings'|'outcomes'>('settings');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const baseline=useRef(existing?stringifyDraft(initial):undefined),dialog=useRef<HTMLDialogElement>(null),key=useId();
  const dirty=stringifyDraft(enc)!==stringifyDraft(initial)||newPaths.length>0;
  useEffect(()=>{const prior=document.activeElement as HTMLElement;const el=dialog.current!;el.showModal();el.querySelector<HTMLInputElement>('input')?.focus();return()=>{el.close();prior?.focus();};},[]);
  useEffect(()=>{setBuffer(key,dirty);return()=>setBuffer(key,false);},[dirty,setBuffer,key]);
  const paths=newPaths.filter(p=>enc.kind==='chase'&&enc.route.some(e=>e.path===p.id)&&!d.paths.some(x=>x.id===p.id));
  const draft=paths.length?{...d,paths:[...d.paths,...paths]}:d;
  const skills:[string,string][]=(catalog.skills??[]).map((s:{code:string;name?:string})=>[s.code,s.name||s.code]);
  const issues=encounterIssues(draft,enc,new Set(skills.map(([k])=>k)));
  const places=d.entities.filter(r=>r.kind==='location'&&belongsToPhase(r,enc.phase));
  function close(){if(!busy&&(!dirty||window.confirm('放弃这次遭遇设置的修改？')))done();}
  function setPlace(location:string){
    edit(enc.kind==='chase'?{...enc,location,participants:enc.participants.map(p=>p.actor==='self'?{...p,start:location}:p)}:{...enc,location});
  }
  async function save(){
    if(busy)return;
    if(issues.length){setError(issues.map(i=>i.message).filter((m,i,a)=>a.indexOf(m)===i).join('；'));return;}
    setBusy(true);setError('');
    try{
      change(n=>{
        const index=n.encounters.findIndex(e=>e.id===enc.id);
        if((index<0?undefined:stringifyDraft(n.encounters[index]))!==baseline.current)throw Error('这场遭遇已被其他编辑修改，请重新打开后再保存。');
        for(const path of paths){
          if(n.paths.some(p=>p.from===path.from&&p.to===path.to||p.direction==='both'&&p.from===path.to&&p.to===path.from))throw Error('地点间已存在这个方向的通道，请选择已有通道。');
          n.paths.push(copy(path));
        }
        const issue=encounterIssues(n,enc,new Set(skills.map(([k])=>k)))[0];if(issue)throw Error(issue.message);
        if(index<0)n.encounters.push(copy(enc));else n.encounters[index]=copy(enc);
      });
      baseline.current=stringifyDraft(enc);
      if(flushSave&&!await flushSave())throw Error('保存失败，设置已保留，可再次保存。');
      setBuffer(key,false);notify(encounterNames[enc.kind]+'已保存');done();
    }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
  }
  const isMap=enc.kind==='chase'&&tab==='settings';
  return <dialog ref={dialog} className={'enc-work '+(isMap?'enc-work-map':'enc-work-side')} aria-label={tab==='outcomes'?'结束与后续':encounterNames[enc.kind]+'设置'} onCancel={e=>{e.preventDefault();e.stopPropagation();close();}} onKeyDown={e=>{if(e.key==='Escape')e.stopPropagation();}}>
    <header className="enc-head"><div>{tab==='outcomes'?<GitBranch/>:enc.kind==='combat'?<Sword/>:<Path/>}<h2>{tab==='outcomes'?'结束与后续':encounterNames[enc.kind]+'设置'}</h2></div><IconButton icon={X} label="关闭遭遇设置" onClick={close} disabled={busy}/></header>
    <div className={'enc-work-body'+(isMap?' enc-map-layout':'')}>
      {isMap&&enc.kind==='chase'&&<EncounterRoute doc={draft} enc={enc} skills={skills} onRoute={route=>edit({...enc,route})} onNewPath={p=>{
        setNewPaths(previous=>[...previous,p]);edit({...enc,route:[...enc.route,{path:p.id,reverse:false,kind:'clear',skill:'',label:''}]});
      }}/>}
      <div className="enc-form">{tab==='settings'?<>
        <Field label="遭遇名称"><Input value={enc.name} maxLength={200} placeholder={enc.kind==='combat'?'为这场战斗命名':'为这条追逐路线命名'} onChange={name=>edit({...enc,name})}/></Field>
        <fieldset><legend>触发来源</legend><Field label="触发地点"><Select options={options(places)} value={enc.location} onChange={setPlace}/></Field><TriggerFields doc={d} enc={enc} change={trigger=>edit({...enc,trigger})}/></fieldset>
        <EncounterParty doc={d} enc={enc} change={edit} places={places}/>
        {enc.kind==='combat'&&<fieldset><legend>回合行动</legend>{(Object.keys(moveNames) as (keyof typeof moveNames)[]).map(k=><label className="enc-check" key={k}><input type="checkbox" checked={enc.moves.includes(k)} onChange={()=>edit({...enc,moves:enc.moves.includes(k)?enc.moves.filter(x=>x!==k):[...enc.moves,k]})}/>{moveNames[k]}</label>)}</fieldset>}
        <Button icon={GitBranch} onClick={()=>setTab('outcomes')}>结束与后续</Button><OutcomeSummary doc={draft} enc={enc}/>
      </>:<><small className="enc-context">{enc.name||encounterNames[enc.kind]} · {sourceName(draft,enc)}</small><EncounterOutcomes doc={draft} enc={enc} change={outcomes=>edit({...enc,outcomes})}/></>}</div>
    </div>
    {error&&<p role="alert" className="enc-error">{error}</p>}
    <footer>{tab==='outcomes'?<Button icon={ArrowLeft} onClick={()=>setTab('settings')}>返回设置</Button>:<Button onClick={close} disabled={busy}>取消</Button>}<Button variant="primary" disabled={busy} onClick={()=>void save()}>{busy?'保存中…':'保存'+encounterNames[enc.kind]}</Button></footer>
  </dialog>;
}
export function StoryboardEncounters({phase,origin,close}:{phase:string;origin:Origin;close:()=>void}){
  const {d,remove}=useEditor();
  const [editing,setEditing]=useState<{enc:Encounter;existing:boolean}|null>(null);
  const entries=(d.encounters??[]).filter(r=>r.phase===phase&&(!origin.location||r.location===origin.location)) as Encounter[];
  const places=d.entities.filter(r=>r.kind==='location'&&belongsToPhase(r,phase));
  const location=origin.location||places.find(p=>p.id===d.start.location)?.id||places[0]?.id||'';
  const [source,setSource]=useState('enter');
  const sources:{id:string;label:string;trigger:EncounterTrigger}[]=[
    {id:'enter',label:'进入地点',trigger:{kind:'enter'}},
    {id:'offer',label:'玩家选择新行动',trigger:{kind:'offer',label:''}},
    ...d.actions.filter(r=>belongsToPhase(r,phase)).map(r=>({id:r.id,label:'行动完成 · '+recordName(r,'未命名行动'),trigger:{kind:'action' as const,action:r.id}})),
    ...d.checks.filter(r=>belongsToPhase(r,phase)&&(!origin.location||r.source?.type!=='item'||r.source.location===location)).flatMap(r=>
      (Object.keys(branchNames) as (keyof typeof branchNames)[]).filter(k=>r.node?.branches?.[k]).map(branch=>({
        id:r.id+'-'+branch,label:recordName(r,'未命名检定')+' · '+branchNames[branch],trigger:{kind:'check' as const,check:r.id,branch}
      }))),
  ];
  function create(kind:Encounter['kind']){
    const trigger=sources.find(s=>s.id===source)?.trigger??{kind:'enter'};
    const check=trigger.kind==='check'?d.checks.find(r=>r.id===trigger.check):undefined;
    const anchor=check?.source?.type==='item'&&places.some(p=>p.id===check.source.location)?check.source.location:location;
    setEditing({enc:newEncounter(kind,phase,anchor,trigger),existing:false});
  }
  return <>{!editing?<aside className="sb-inspector enc-list" aria-label="本幕遭遇"><header><div><small>{origin.location?entityName(d,origin.location):d.phases.find(p=>p.id===phase)?.name}</small><h2>战斗与追逐</h2></div><IconButton icon={X} label="关闭遭遇列表" onClick={close}/></header>
    <div className="sb-inspector-body"><Field label="剧情触发点"><Select empty={false} options={sources.map(s=>[s.id,s.label])} value={source} onChange={setSource}/></Field><div className="enc-add"><Button icon={Sword} onClick={()=>create('combat')}>添加战斗</Button><Button icon={Path} onClick={()=>create('chase')}>添加追逐</Button></div>
      {entries.length===0&&<p className="enc-help">此处还没有配置战斗或追逐。</p>}
      {entries.map(enc=><article className="enc-list-row" key={enc.id}><div className="enc-list-title"><button onClick={()=>setEditing({enc,existing:true})}>{enc.kind==='combat'?<Sword/>:<FlagCheckered/>}<strong>{enc.name||'未命名'+encounterNames[enc.kind]}</strong></button><IconButton icon={Trash} label={'删除'+enc.name} onClick={()=>remove('encounters',enc.id)}/></div>
        <small>{entityName(d,enc.location)} · {sourceName(d,enc)}</small><OutcomeSummary doc={d} enc={enc}/></article>)}
    </div></aside>:<Workbench key={editing.enc.id} initial={editing.enc} existing={editing.existing} done={()=>setEditing(null)}/>}</>;
}
