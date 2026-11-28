import {recordName,type Row} from '../shared/authoring-queries';
import {obstacleNames,routeEnds,type Encounter} from '../shared/encounters';
import {attrs,outcomes,type Document} from './model';
import {equalDraft} from './draft-json';
import {ruleDescriptions,valueText} from '../shared/rule-descriptions';
export {ranks,resources,ruleDescriptions,statusFields,statusValues,valueText} from '../shared/rule-descriptions';
import type {JsonValue} from '../../packages/contracts/json-wire';

export type Fields = Record<string,any>;
export type CheckOwner = {collection:'checks';id:string} | {collection:'actions'|'events';id:string;step:string}
  | {collection:'entities';id:string;index:number;step?:string};
export const pathOutcomes = ['success','failure','fumble'] as const;
export type PathOutcome = typeof pathOutcomes[number];
export type PathState = {entity:string;key:string;name:string;value:JsonValue;initial:string;values:JsonValue[];transitions:[JsonValue,JsonValue][]};
type StateChange = {entity:string;key:string;value:JsonValue;address:number[];guard:string;when?:Fields;summary:string};
export type RuleBranch = {key:string;label:string;body:string;textRef?:string;changes:StateChange[]};
export type RuleSource = {id:string;title:string;context:string[];check:string;owner?:CheckOwner;answer?:string;branches:RuleBranch[]};
export const difficulties:Record<string,string> = {regular:'常规',hard:'困难',extreme:'极难',critical:'大成功'};
const triggerNames:Record<string,string> = {observe:'观察',interact:'互动',acquire:'尝试获取'};
const stateId = (value:Fields) => JSON.stringify([value.entity,value.key]);

// Retain the author's association when all three outcomes keep the current state.
export function pathCheckLink({id,...location}:CheckOwner) {
  return {...location,record:id};
}

export function checkText(spec:Fields|undefined,skillNames:ReadonlyMap<string,string>,name:(id:string)=>string,compact=false) {
  if (!spec) return '';
  const rating = (r:Fields) => skillNames.get(r.skill) || r.skill || attrs[r.attribute] || r.attribute || '待选择';
  const types:Record<string,string> = {san:'理智',luck:'幸运'};
  let target = types[spec.kind] || rating(spec);
  if (spec.kind==='combined') {
    const values = Object.values<Fields>(spec.values ?? {}).map(rating);
    const modes:Record<string,string> = {all:'全部成功',any:'任一成功',individual:'分别判定'};
    target = '联合检定（'+values.join('、')+'，'+(modes[spec.requirement ?? 'all'] || spec.requirement)+'）';
  }
  const difficulty=difficulties[spec.difficulty??'regular']??spec.difficulty;
  if(compact)return [spec.target&&spec.target!=='self'&&name(spec.target),
    difficulty+target+(spec.kind==='combined'?'':'检定')].filter(Boolean).join(' ');
  return [name(spec.target ?? 'self'),target,difficulty+'难度',
    spec.bonus && '奖励骰 × '+spec.bonus,spec.penalty && '惩罚骰 × '+spec.penalty,
    spec.push && '可孤注一掷',spec.luck && '可消耗幸运'].filter(Boolean).join(' · ');
}

export function ownedCheckNode(doc:Document,owner:CheckOwner):Fields|undefined {
  const row = doc[owner.collection].find(r=>r.id===owner.id);
  if (owner.collection==='checks') return row?.node;
  if (owner.collection==='entities') {
    const node = row?.properties?.capabilities?.[owner.index]?.node;
    return node?.key===owner.step ? node : undefined;
  }
  return row?.plan?.steps?.find((step:Fields)=>step.key===owner.step);
}

function statePredicates(rule?:Fields):Fields[] {
  switch (rule?.predicate) {
    case 'state': return rule.entity && rule.key ? [rule] : [];
    case 'not': return statePredicates(rule.item);
    case 'all': case 'any': return (rule.items ?? []).flatMap(statePredicates);
    default: return [];
  }
}

export function pathDetails(doc:Document,path:Row,phase:string,skills:{code:string;name:string}[]) {
  const {records,name,condition,stateDefinition,stateName}=ruleDescriptions(doc);
  const skillNames = new Map(skills.map(s=>[s.code,s.name]));
  const gates = new Map(statePredicates(path.conditions).map(r=>[stateId(r),r]));
  const states:PathState[] = [...gates.values()].map(r=>{
    const initial = records.get(r.entity)?.initial?.states ?? {}, def = stateDefinition(r);
    return {entity:r.entity as string,key:r.key as string,value:r.value,name:stateName(r),initial:valueText(Object.hasOwn(initial,r.key)?initial[r.key]:def?.values?.[0]),
      values:def?.values ?? [],transitions:def?.transitions ?? []};
  });
  function prerequisites(...rules:(Fields|undefined)[]) {
    return [...new Set(rules.filter(r=>r && r.predicate!=='always').map(condition))];
  }
  function changes(effects:Fields[] = [],guards:string[] = [],parent:number[] = []):StateChange[] {
    return effects.flatMap((effect,index)=>{
      const args = effect.args ?? {}, when = [...guards,...prerequisites(effect.when)], address=[...parent,index];
      if (effect.op==='state' && gates.has(stateId(args))) {
        const guard=when.length?'当'+when.join(' 且 ')+'时':'';
        return [{entity:args.entity,key:args.key,value:args.value,address,guard,when:effect.when,
          summary:(guard?guard+'，':'')+stateName(args)+' → '+valueText(args.value)}];
      }
      if (effect.op==='mechanism' && args.parameters?.on_success) {
        return changes(args.parameters.on_success,[...when,...prerequisites(args.parameters.conditions),args.code+' 成功'],address);
      }
      return [];
    });
  }
  const sources:RuleSource[] = [];
  function checkOrigin(check:Row) {
    const source = check.source ?? {};
    return source.type==='answer' ? '对话回答 · '+name(source.answer)
      : name(source.location)+' · '+(triggerNames[check.trigger] || '互动')+'「'+name(source.item)+'」';
  }
  function collect(origin:CheckOwner|string,title:string,step:Fields,conditions:(Fields|undefined)[],context:string[]) {
    const ref = step.check_ref && records.get(step.check_ref);
    const node = ref?.node ?? step;
    const owner = ref ? {collection:'checks' as const,id:ref.id} : typeof origin==='string' ? undefined : origin;
    const record = owner?.collection==='checks' ? records.get(owner.id) : undefined;
    const answer = record?.source?.type==='answer' ? records.get(record.source.answer) : undefined;
    const branchKeys=Object.keys(node.branches ?? {});
    const keys=node.check ? new Set([...pathOutcomes,...branchKeys]) : branchKeys;
    const branches=Array.from(keys,key=>{
      const branch=node.branches?.[key] ?? {};
      const useAnswer=key==='success' && answer;
      const textRef=useAnswer?answer.body_ref:branch.text_ref;
      return {key,textRef,label:node.decision?.choices?.find((c:Fields)=>c.key===key)?.label || outcomes[key] || key,
        body:String(textRef ? records.get(textRef)?.body ?? '' : (useAnswer?answer.body:branch.text) ?? ''),changes:changes(branch.effects)};
    });
    const linked=owner && node.check && path.outcome_checks?.some((link:Fields)=>equalDraft(link,pathCheckLink(owner)));
    if (!linked && !branches.some(b=>b.changes.length)) return;
    const stepLabel = step.label || node.label;
    sources.push({id:JSON.stringify(origin),owner,answer:answer?.id,title,context:[...context,ref && '关联检定 · '+name(ref.id),ref && checkOrigin(ref),stepLabel && '步骤 · '+stepLabel,
      ...prerequisites(...conditions,node.conditions).map(text=>'前提 · '+text),node.decision?.prompt].filter(Boolean),
      check:checkText(node.check,skillNames,name),branches:branches.filter(b=>b.changes.length || b.body || node.check && pathOutcomes.some(key=>key===b.key))});
  }
  function scope(row:Row) {
    return row.phase_scope?.mode==='selected' ? ['适用幕 · '+(row.phase_scope.phase_ids.map(name).join('、') || '未选择')] : [];
  }
  function automatic(effects:Fields[]|undefined) { return {branches:{automatic:{effects}}}; }
  if (gates.size || path.outcome_checks?.length) {
    for (const action of doc.actions) {
      const context = scope(action);
      if (action.subject) context.push('对象 · '+name(action.subject));
      if (action.visibility && action.visibility.predicate!=='always' && !equalDraft(action.visibility,action.conditions))
        context.push('显示条件 · '+condition(action.visibility));
      for (const step of action.plan?.steps ?? [])
        collect({collection:'actions',id:action.id,step:step.key},'行动 · '+recordName(action,'未命名行动'),step,[action.conditions],context);
    }
    for (const event of doc.events) for (const step of event.plan?.steps ?? [])
      collect({collection:'events',id:event.id,step:step.key},'事件 · '+recordName(event,'未命名事件'),step,[event.trigger],scope(event));
    for (const c of doc.checks) if (c.node) {
      const answer = records.get(c.source?.answer);
      collect({collection:'checks',id:c.id},'检定 · '+recordName(c,'未命名检定'),c.node,[answer?.conditions],[...scope(c),checkOrigin(c)]);
    }
    for (const answer of doc.answers)
      collect(answer.id,'回答 · '+recordName(answer,'未命名回答'),automatic(answer.effects),[answer.conditions],[...scope(answer),name(answer.actor)]);
    for (const entry of doc.phases) if (entry.interlude?.effects)
      collect(entry.id,'幕间 · '+name(entry.id),automatic(entry.interlude.effects),[],[]);
    for (const entity of doc.entities) for (const [index,capability] of (entity.properties?.capabilities ?? []).entries()) if (capability.node)
      collect({collection:'entities',id:entity.id,index,step:capability.node.key},'行动能力 · '+(capability.label || name(entity.id)),capability.node,[capability.conditions],[...scope(entity),name(entity.id)]);
  }
  const obstacles = (doc.encounters as Encounter[]).flatMap(e=>e.kind!=='chase' || e.phase!==phase ? []
    : e.route.filter(s=>s.path===path.id && s.kind!=='clear').map(s=>{
      const {from,to}=routeEnds(path,s.reverse);
      return {encounter:e.id,reverse:s.reverse,skill:s.skill,label:[e.name,s.label,name(from)+' → '+name(to),obstacleNames[s.kind],(skillNames.get(s.skill) || s.skill || '敏捷')+'检定'].filter(Boolean).join(' · ')};
    }));
  return {from:name(path.from),to:name(path.to),condition:condition(Object.hasOwn(path,'conditions')?path.conditions:{predicate:'always'}),states,sources,obstacles};
}
