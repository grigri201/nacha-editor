import {object,list,text,type JsonObject} from '../../packages/contracts/json-data.js';
import {directedPath,encounterSchema,type Combat,type Chase,type Encounter,type OutcomeCondition} from '../shared/encounters.js';

const rows=(doc:JsonObject,key:string)=>list(doc[key]??[]).map(object);
const always:JsonObject={predicate:'always'};
const pred=(predicate:string,fields:JsonObject={}):JsonObject=>({predicate,...fields});
function group(predicate:'all'|'any',items:JsonObject[]):JsonObject{
  if(items.length===1)return items[0]!;
  if(items.length<=32)return {predicate,items};
  const groups:JsonObject[]=[];
  for(let start=0;start<items.length;start+=32)groups.push(group(predicate,items.slice(start,start+32)));
  return group(predicate,groups);
}
const all=(...items:JsonObject[])=>group('all',items);
const not=(item:JsonObject)=>pred('not',{item});
const effect=(op:string,args:JsonObject={},when?:JsonObject):JsonObject=>({op,args,...(when?{when}:{})});
const mechanism=(code:string,parameters:JsonObject)=>effect('mechanism',{code,parameters});
const automatic=(effects:JsonObject[],body=''):JsonObject=>({automatic:{text:body,effects}});
const healthy=(actor:string)=>all(...Object.entries({death_state:'alive',consciousness:'conscious',dying_state:'none'}).map(([key,value])=>pred('actor_status',{actor,key,value})));
type AddAction=(key:string,label:string,gate:JsonObject,branches:JsonObject,fields?:JsonObject)=>void;
type Edge={from:string;to:string;kind:string;skill:string;label:string;conditions:JsonObject};

function combatTurns(enc:Combat,active:JsonObject,name:(key:string)=>string,action:AddAction,parleys:Map<string,string>){
  enc.participants.forEach(({actor},i)=>{
    const turn=all(active,pred('combat_turn',{actor}),healthy(actor));
    const wait=mechanism('combat.turn',{actor,operation:'wait'});
    if(enc.moves.includes('wait'))action('wait_'+i,name(actor)+' · 等待',turn,automatic([wait]));
    if(enc.moves.includes('parley')){
      const branches:JsonObject={};
      for(const [key,body] of Object.entries({success:'交涉成功。',failure:'交涉失败。',fumble:'交涉大失败。'}))branches[key]={text:body,effects:[wait]};
      const flag=parleys.get(actor);
      if(flag)list(object(branches.success).effects).push(effect('state',{entity:enc.location,key:flag,value:'passed'}));
      action('parley_'+i,name(actor)+' · 交涉',turn,branches,{check:{kind:'skill',skill:'persuade',target:actor}});
    }
    if(!enc.moves.includes('melee'))return;
    enc.participants.forEach(({actor:target},j)=>{
      if(actor===target)return;
      const gate=all(turn,healthy(target),pred('at',{actor,location:enc.location}),pred('at',{actor:target,location:enc.location}));
      const label=name(actor)+' · 攻击'+name(target);
      const args={actor,target,kind:'melee'};
      if(target!=='self'){action('attack_'+i+'_'+j,label,gate,automatic([effect('combat_attack',args)]));return;}
      const choices=[{key:'dodge',label:'闪避'},{key:'fight_back',label:'反击'},{key:'none',label:'放弃反应'}];
      const branches=Object.fromEntries(choices.map(({key})=>[key,{effects:[effect('combat_attack',{...args,reaction:key})]}]));
      action('attack_'+i+'_'+j,label,gate,branches,{decision:{prompt:'调查员如何应对这次攻击？',choices}});
    });
  });
}
function chaseTurns(enc:Chase,edges:Edge[],active:JsonObject,name:(key:string)=>string,action:AddAction){
  enc.participants.forEach(({actor},i)=>{
    const turn=all(active,pred('chase_turn',{actor}));
    action('wait_'+i,name(actor)+' · 等待',turn,automatic([mechanism('chase.wait',{actor})]));
    edges.forEach((edge,j)=>{
      const gate=all(turn,pred('chase_at',{actor,location:edge.from}),edge.conditions);
      action('move_'+i+'_'+j,name(actor)+' → '+name(edge.to)+(edge.label?' · '+edge.label:''),gate,automatic([effect('chase_move',{actor,destination:edge.to})]));
    });
  });
}
function outcomeCondition(w:OutcomeCondition,enc:Encounter,edges:Edge[],parleys:Map<string,string>):JsonObject{
  switch(w.kind){
    case 'choice':return always;
    case 'parley':return pred('state',{entity:enc.location,key:parleys.get(w.actor)!,value:'passed'});
    case 'round':return pred('combat_round',{minimum:w.round});
    case 'down':return not(healthy(w.actor));
    case 'arrive':return pred('chase_at',{actor:w.actor,location:w.location});
    case 'catch':return group('any',[...new Set(edges.flatMap(e=>[e.from,e.to]))].map(location=>all(
      pred('chase_at',{actor:w.pursuer,location}),pred('chase_at',{actor:w.fugitive,location})
    )));
    case 'ended':return enc.kind==='combat'?not(pred('combat_active')):not(group('any',enc.participants.map(p=>pred('chase_active',{actor:p.actor}))));
  }
}

/** Expand validated, remapped authoring records into ordinary game actions, events and state transitions. */
export function compileEncounters(doc:JsonObject,pkg:JsonObject,mapped:(id:unknown)=>string,conflict:(code:string,path:string,message:string)=>void){
  const encounters=rows(doc,'encounters').map(r=>encounterSchema.parse(r));
  if(!encounters.length)return;
  const anchor=text(object(pkg.start).location);
  const entities=new Map(rows(pkg,'entities').map(r=>[text(r.key),r]));
  const actions=new Map(rows(doc,'actions').map(r=>[mapped(r.id),r]));
  const checks=new Map(rows(doc,'checks').map(r=>[mapped(r.id),r]));
  const paths=new Map(rows(doc,'paths').map(r=>[text(r.id),r]));
  const unlocked=new Map<string,JsonObject[]>();
  const name=(key:string)=>key==='self'?'调查员':String(entities.get(key)?.name??key);
  function state(location:string,key:string,values:string[],transitions:string[][]){
    const entity=entities.get(location)!;
    const states=list(entity.states??=[]);
    if(states.some(s=>object(s).key===key)||Object.hasOwn(object(object(entity.initial??{}).states??{}),key)){
      conflict('ENCOUNTER_STATE_CONFLICT','/encounters','遭遇状态与已有地点状态重名：'+key);return;
    }
    states.push({key,values,transitions});
  }
  const lock={entity:anchor,key:'sb_encounter_busy'};
  state(anchor,lock.key,['idle','busy'],[['idle','busy'],['busy','idle']]);
  for(const enc of encounters){
    const key='sb_enc_'+enc.id.replaceAll('-',''),slot={entity:enc.location,key};
    const pending=enc.trigger.kind==='check';
    const values=enc.outcomes.map((_,i)=>'result_'+i);
    state(enc.location,key,['idle',...(pending?['pending']:[]),'active',...values],[['idle',pending?'pending':'active'],...(pending?[['pending','active']]:[]),...values.map(v=>['active',v])]);
    const atState=(value:string)=>pred('state',{...slot,value});
    const setState=(value:string)=>effect('state',{...slot,value});
    const active=atState('active');
    const available=all(pred('phase',{phase:enc.phase,status:'current'}),pred('state',{...lock,value:'idle'}),not(pred('combat_active')),
      ...enc.participants.map(p=>all(healthy(p.actor),pred('at',{actor:p.actor,location:'start' in p?p.start:enc.location}),not(pred('chase_active',{actor:p.actor})))));
    const ready=all(atState('idle'),available);
    const edges:Edge[]=enc.kind==='chase'?enc.route.map(edge=>{
      const path=paths.get(edge.path)!;
      return {...directedPath({from:text(path.from),to:text(path.to)},edge.reverse),label:edge.label,kind:edge.kind,skill:edge.skill,conditions:object(path.conditions??always)};
    }):[];
    const start=enc.kind==='combat'?effect('combat_start',{actors:enc.participants.map(p=>p.actor)}):
      effect('chase_start',{participants:enc.participants.map(p=>({actor:p.actor,role:p.role,node:p.start})),
        route:{edges:edges.map(({from,to,kind,skill})=>({from,to,kind,...(skill?{skill}:{})}))}});
    const open=automatic([start,setState('active'),effect('state',{...lock,value:'busy'})],enc.name);
    const node=(gate:JsonObject,branches:JsonObject,fields:JsonObject={}):JsonObject=>({key:'resolve',conditions:gate,...fields,branches});
    const plan=(step:JsonObject)=>({format_version:1,steps:[step]});
    const action:AddAction=(suffix,label,gate,branches,fields)=>{list(pkg.actions).push({key:key+'_'+suffix,label,visibility:gate,conditions:gate,plan:plan(node(gate,branches,fields))});};
    const event=(suffix:string,gate:JsonObject,branches:JsonObject,order:number)=>{list(pkg.events).push({key:key+'_'+suffix,trigger:gate,repeat:'repeat',order,plan:plan(node(gate,branches))});};
    const t=enc.trigger;
    if(t.kind==='offer')action('start',t.label,ready,open);
    if(t.kind==='enter')event('start',ready,open,0);
    if(t.kind==='action')list(object(actions.get(t.action)!.plan).steps).push({...node(ready,open),key});
    if(t.kind==='check'){
      const branch=object(object(object(checks.get(t.check)!.node).branches)[t.branch]);
      list(branch.effects??=[]).push({...setState('pending'),when:ready});
      event('start',all(atState('pending'),available),open,0);
    }
    const parleys=new Map<string,string>();
    if(enc.kind==='combat')enc.participants.forEach(({actor},i)=>{
      if(!enc.outcomes.some(o=>o.when.kind==='parley'&&o.when.actor===actor))return;
      const flag=key+'_parley_'+i;parleys.set(actor,flag);state(enc.location,flag,['idle','passed'],[['idle','passed']]);
    });
    if(enc.kind==='combat')combatTurns(enc,active,name,action,parleys);else chaseTurns(enc,edges,active,name,action);

    enc.outcomes.forEach((o,i)=>{
      const gate=all(active,outcomeCondition(o.when,enc,edges,parleys));
      const close=enc.kind==='combat'?[effect('combat_end',{},pred('combat_active'))]:
        enc.participants.map(p=>effect('chase_end',{actor:p.actor},pred('chase_active',{actor:p.actor})));
      const branch:JsonObject={effects:[...close,setState(values[i]!),effect('state',{...lock,value:'idle'})]};
      if(o.next.kind==='scene')list(branch.effects).push(mechanism('world.relocate',{actor:'self',destination:o.next.location,eligibility:atState(values[i]!)}));
      if(o.next.kind==='text')branch.text_ref=o.next.text;else branch.text=o.next.kind==='narrate'&&o.next.body?o.next.body:o.label;
      if(o.next.kind==='action'){
        const gates=unlocked.get(o.next.action)??[];gates.push(atState(values[i]!));unlocked.set(o.next.action,gates);
      }
      if(o.when.kind==='choice')action('out_'+i,o.label,gate,{automatic:branch});
      else event('out_'+i,gate,{automatic:branch},o.when.kind==='ended'?100:i+1);
    });
  }
  for(const [id,gates] of unlocked){
    const action=actions.get(id)!,gate=group('any',gates);
    action.visibility=all(object(action.visibility??always),gate);
    action.conditions=all(object(action.conditions??always),gate);
  }
}
