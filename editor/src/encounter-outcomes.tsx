import {useState} from 'react';
import {Plus} from '@phosphor-icons/react';
import {Button,Field,Input,NumberField,Ordered,Select,Textarea} from './controls';
import {move,type Document,type Row} from './model';
import {conditionName,conditionNames,continuationName,entityName,routeEnds,type Encounter,type EncounterOutcome,type OutcomeCondition} from '../shared/encounters';
import {recordName} from '../shared/authoring-queries';

export const options=(rows:Row[]):[string,string][]=>rows.map(r=>[r.id,recordName(r,'未命名')]);
export function OutcomeSummary({doc,enc}:{doc:Document;enc:Encounter}){
  return <ul className="enc-results">{enc.outcomes.map((o,i)=><li key={i}><b>{o.label||conditionName(doc,o.when)}</b><span aria-hidden> → </span>{continuationName(doc,o.next)}</li>)}</ul>;
}
export function EncounterOutcomes({doc,enc,change}:{doc:Document;enc:Encounter;change:(rows:EncounterOutcome[])=>void}){
  const [expanded,setExpanded]=useState<number|null>(null);
  const actors:[string,string][]=enc.participants.map(p=>[p.actor,entityName(doc,p.actor)]);
  const routeNodes=new Set(enc.kind==='chase'?enc.route.flatMap(edge=>{
    const path=doc.paths.find(p=>p.id===edge.path);
    return path?Object.values(routeEnds(path,edge.reverse)):[];
  }):[]);
  const locations=options(doc.entities.filter(e=>routeNodes.has(e.id)));
  const roles=(role:'pursuer'|'fugitive'):[string,string][]=>enc.kind==='chase'?enc.participants.filter(p=>p.role===role).map(p=>[p.actor,entityName(doc,p.actor)]):[];
  const conditions:OutcomeCondition['kind'][]=['choice',...(enc.kind==='combat'?['round','down','parley'] as const:['arrive','catch'] as const),'ended'];
  function newCondition(kind:OutcomeCondition['kind']):OutcomeCondition{
    switch(kind){
      case 'round':return {kind,round:2};
      case 'parley':return {kind,actor:'self'};
      case 'down':return {kind,actor:actors.find(([id])=>id!=='self')?.[0]??'self'};
      case 'arrive':return {kind,actor:'self',location:locations[0]?.[0]??''};
      case 'catch':return {kind,pursuer:roles('pursuer')[0]?.[0]??'',fugitive:roles('fugitive')[0]?.[0]??''};
      default:return {kind};
    }
  }
  function patch(index:number,fields:Partial<EncounterOutcome>){change(enc.outcomes.map((r,i)=>i===index?{...r,...fields}:r));}
  return <section aria-label="结束与后续" className="enc-outcomes">
    <p className="enc-help">自动结果按列表顺序判定。「规则已结束」用于接住剩余结果。</p>
    {enc.outcomes.map((o,i)=>{
      const w=o.when,n=o.next;
      return <article className="enc-outcome" key={i}>
        <div className="enc-outcome-head"><button type="button" aria-expanded={expanded===i} onClick={()=>setExpanded(expanded===i?null:i)}>
          <strong>{o.label||'新结果'}</strong><small>{conditionName(doc,w)} → {continuationName(doc,n)}</small>
        </button><Ordered index={i} total={enc.outcomes.length} onMove={delta=>{change(move(enc.outcomes,i,delta));setExpanded(i+delta);}} onRemove={()=>{change(enc.outcomes.filter((_,k)=>k!==i));setExpanded(null);}} removeLabel={'删除结果 '+(o.label||'新结果')}/></div>
        {expanded===i&&<div className="enc-outcome-fields">
          <Field label="结果名称"><Input maxLength={200} value={o.label} onChange={label=>patch(i,{label})}/></Field>
          <Field label="结束条件"><Select empty={false} options={conditions.map(k=>[k,conditionNames[k]])} value={w.kind} onChange={kind=>patch(i,{when:newCondition(kind as OutcomeCondition['kind'])})}/></Field>
          {w.kind==='round'&&<NumberField label="回合数" min={1} max={999} value={w.round} onChange={v=>patch(i,{when:{...w,round:v??1}})}/>}
          {'actor' in w&&<Field label="条件角色"><Select empty={false} value={w.actor} options={actors} onChange={actor=>patch(i,{when:{...w,actor}})}/></Field>}
          {w.kind==='arrive'&&<Field label="抵达地点"><Select options={locations} value={w.location} onChange={location=>patch(i,{when:{...w,location}})}/></Field>}
          {w.kind==='catch'&&<div className="enc-pair">{(['pursuer','fugitive'] as const).map(role=><Field key={role} label={role==='pursuer'?'追方角色':'逃方角色'}><Select options={roles(role)} value={w[role]} onChange={actor=>patch(i,{when:{...w,[role]:actor}})}/></Field>)}</div>}
          <Field label="接回剧情"><Select empty={false} options={[[ 'narrate','继续叙事'],['scene','进入剧情场景'],['text','显示已有正文'],['action','解锁已有行动']]} value={n.kind} onChange={kind=>patch(i,{next:kind==='scene'?{kind,location:''}:kind==='action'?{kind,action:''}:kind==='text'?{kind,text:''}:{kind:'narrate',body:''}})}/></Field>
          {n.kind==='narrate'?<Field label="后续叙事"><Textarea rows={3} maxLength={8000} placeholder="留空以继续当前剧情" value={n.body} onChange={body=>patch(i,{next:{...n,body}})}/></Field>:
            n.kind==='scene'?<Field label="后续场景"><Select options={options(doc.entities.filter(p=>p.kind==='location'))} value={n.location} onChange={location=>patch(i,{next:{...n,location}})}/></Field>:
            n.kind==='text'?<Field label="已有正文"><Select options={options(doc.texts)} value={n.text} onChange={text=>patch(i,{next:{...n,text}})}/></Field>:
            <Field label="后续行动"><Select options={options(doc.actions)} value={n.action} onChange={action=>patch(i,{next:{...n,action}})}/></Field>}
        </div>}
      </article>;
    })}
    <Button icon={Plus} disabled={enc.outcomes.length>=12} onClick={()=>{setExpanded(enc.outcomes.length);change([...enc.outcomes,{label:'',when:{kind:'choice'},next:{kind:'narrate',body:''}}]);}}>添加结束结果</Button>
  </section>;
}
