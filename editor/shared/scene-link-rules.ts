import {belongsToPhase,recordName,rows,type Collection,type Row} from './authoring-queries.js';
import {encode} from '../../packages/contracts/json-wire.js';

type Fields=Record<string,any>;
export type SceneLinkRule = {
  source:{collection:Collection;id:string;index?:number};
  name:string;conditions:Fields[];check?:Fields;location?:string;
  effect?:'出现'|'抵达'|'发现';results?:string[];trigger?:Fields;
};

/** Reduce only facts supplied by this view. Other game conditions remain author-visible. */
export function conditionInScene(rule:Fields,phase:string,location?:string):Fields|boolean {
  switch(rule.predicate){
    case 'always':return true;
    case 'phase':if(rule.status==='current')return rule.phase===phase;break;
    case 'at':if(location&&(!rule.actor||rule.actor==='self'))return rule.location===location;break;
    case 'source_item':if(location&&location!==rule.location)return false;break;
    case 'all':case 'any':{
      const all=rule.predicate==='all';
      const items=(rule.items??[]).map((item:Fields)=>conditionInScene(item,phase,location));
      if(items.includes(!all))return !all;
      const remaining=items.filter((item:Fields|boolean)=>typeof item!=='boolean');
      if(!remaining.length)return all;
      return remaining.length===1?remaining[0]:{...rule,items:remaining};
    }
    case 'not':{
      const value=conditionInScene(rule.item??{},phase,location);
      return typeof value==='boolean'?!value:{...rule,item:value};
    }
  }
  return rule;
}

export function ruleConditions(rule:SceneLinkRule,phase:string,location?:string) {
  // A move can start in another place. Its destination is not a fact about the initiator.
  const context=rule.effect&&rule.location?undefined:location;
  return rule.conditions.map(condition=>conditionInScene(condition,phase,context));
}

/** A required lower time bound can order changes. Deadlines and alternative triggers do not fix an arrival minute. */
export function firstTriggerMinute(rule?:Fields):number|undefined {
  if(rule?.predicate==='time'&&Number.isSafeInteger(rule.minimum))return rule.minimum;
  if(rule?.predicate!=='all')return undefined;
  const items:Fields[]=rule.items??[];
  const bounds=items.map(firstTriggerMinute).filter((n):n is number=>n!==undefined);
  return bounds.length?Math.max(...bounds):undefined;
}

/** Index interaction requirements and the outcomes that actually place or reveal a card. */
export function sceneLinkRules(doc:Record<string,unknown>,phase:string) {
  const active=(collection:Collection)=>rows(doc,collection).filter(row=>belongsToPhase(row,phase));
  const checks=new Map(active('checks').map(row=>[row.id,row]));
  const routes=new Map(rows(doc,'routes').map(row=>[row.id,row]));
  const locations=new Set(active('entities').filter(r=>r.kind==='location').map(r=>r.id));
  const rules=new Map<string,SceneLinkRule[]>();
  function add(id:string|undefined,rule:SceneLinkRule){
    if(!id||rule.location&&!locations.has(rule.location))return;
    if(rule.conditions.some(c=>conditionInScene(c,phase)===false))return;
    const entries=rules.get(id);
    if(entries)entries.push(rule);else rules.set(id,[rule]);
  }
  function step(owner:string|undefined,base:SceneLinkRule,raw:Fields){
    const ref=raw.check_ref?checks.get(raw.check_ref):undefined;
    if(raw.check_ref&&!ref)return;
    const node=ref?.node??raw;
    const conditions=[...base.conditions,...[node.conditions].filter(Boolean)];
    if(ref?.source?.type==='item')conditions.push({predicate:'source_item',item:ref.source.item,location:ref.source.location});
    const rule={...base,conditions,check:node.check};
    add(owner,rule);
    const produced=new Map<string,{id:string;rule:SceneLinkRule;branches:Set<string>}>();
    function effects(list:Fields[],branch:string,guards:Fields[]){
      for(const effect of list){
        const args=effect.args??{},params=args.parameters??{};
        const when=effect.when?[...guards,effect.when]:guards;
        let id:string,location:string|undefined,kind:SceneLinkRule['effect'],conditions=when;
        if(effect.op==='mechanism'&&args.code==='entity.spawn'){
          id=params.entity;location=params.destination;kind='出现';
        }else if(effect.op==='move'){
          id=args.actor;location=args.destination;kind='抵达';
        }else if(effect.op==='reveal'&&routes.has(args.route)){
          const route=routes.get(args.route)!;
          id=route.information;location=route.method?.location??base.location;kind='发现';
          conditions=route.conditions?[...when,route.conditions]:when;
        }else{
          if(effect.op==='mechanism'&&Array.isArray(params.on_success))
            effects(params.on_success,branch,params.conditions?[...when,params.conditions]:when);
          continue;
        }
        if(!id||id==='self'||(kind!=='发现'&&!locations.has(location!)))continue;
        const key=encode([id,location??null,kind,conditions]);
        let entry=produced.get(key);
        if(!entry){entry={id,rule:{...rule,conditions,...(location?{location}:{}),effect:kind},branches:new Set()};produced.set(key,entry);}
        entry.branches.add(branch);
      }
    }
    for(const [branch,value] of Object.entries<Fields>(node.branches??{}))effects(value.effects??[],branch,conditions);
    for(const entry of produced.values()){
      const branches=[...entry.branches].filter(b=>b!=='automatic');
      const allRolls=['success','failure','fumble'].every(b=>entry.branches.has(b))&&
        (!node.branches?.push_failure||entry.branches.has('push_failure'));
      entry.rule.results=allRolls?['任一结果']:branches.map(b=>node.decision?.choices?.find((c:Fields)=>c.key===b)?.label??b);
      add(entry.id,entry.rule);
    }
  }
  function plan(collection:'actions'|'events',row:Row,owner?:string){
    const base={source:{collection,id:row.id},name:recordName(row,'未命名行动'),conditions:[row.visibility,row.conditions,row.trigger].filter(Boolean)};
    if(!row.plan?.steps?.length)add(owner,base);
    for(const node of row.plan?.steps??[])step(owner,base,node);
  }
  for(const row of active('actions'))plan('actions',row,row.subject);
  for(const row of active('events'))plan('events',row);
  for(const entity of active('entities'))for(const [index,cap] of (entity.properties?.capabilities??[]).entries())
    step(entity.id,{source:{collection:'entities',id:entity.id,index},name:cap.label||'互动',conditions:[cap.conditions].filter(Boolean)},cap.node??{});

  const answers=new Map(active('answers').map(row=>[row.id,row]));
  const keywords=new Map(active('keywords').map(row=>[row.id,row]));
  const answerKeywords=new Map<string,Fields[]>();
  for(const link of rows(doc,'dialogue_links')){
    const alternatives=answerKeywords.get(link.answer)??[];
    const keyword=keywords.get(link.keyword);
    if(keyword)alternatives.push(keyword.conditions??{predicate:'always'});
    answerKeywords.set(link.answer,alternatives);
  }
  function dialogue(answer:Row):SceneLinkRule {
    const alternatives=answerKeywords.get(answer.id);
    const conditions=[answer.conditions].filter(Boolean);
    if(alternatives)conditions.push({predicate:'any',items:alternatives});
    return {source:{collection:'answers',id:answer.id},name:answer.title||'对话回答',conditions};
  }
  for(const answer of answers.values())
    step(answer.actor,dialogue(answer),{branches:{automatic:{effects:answer.effects}}});
  for(const check of checks.values()){
    const source=check.source??{};
    if(source.type==='item')
      step(source.item,{source:{collection:'checks',id:check.id},name:recordName(check,'物品互动'),location:source.location,conditions:[]},check.node??{});
    const answer=source.type==='answer'&&answers.get(source.answer);
    if(answer)step(answer.actor,{...dialogue(answer),source:{collection:'checks',id:check.id},name:answer.title||recordName(check,'对话检定')},check.node??{});
  }
  for(const route of routes.values())
    add(route.information,{source:{collection:'routes',id:route.id},name:recordName(route,'发现条件'),location:route.method?.location,conditions:[route.conditions].filter(Boolean)});
  for(const row of rows(doc,'actor_schedules'))if(row.enabled!==false&&row.to)
    add(row.actor,{source:{collection:'actor_schedules',id:row.id},name:recordName(row,'行程'),effect:'抵达',location:row.to,trigger:row.trigger,conditions:[row.conditions].filter(Boolean)});
  return rules;
}
