/** Deterministic authoring projection. Content is rewritten only through validated references. */
import { previewAdjustments,adjustmentCounts } from '../shared/preview-adjustments.js';
import { endingLabel,lacksEndingConditions } from '../shared/preview-endings.js';
import { compileEncounters } from './preview-encounter-compiler.js';
import {informationPassages,publicLocationBody} from '../shared/truth.js';
import { copy,compatibleDocument,Invalid } from './document.js';
import { documentValidator } from './model.js';
import { ATTRIBUTES } from './validation-context.js';
import { authoringCatalog } from './catalog.js';
import { digest } from '../../packages/contracts/codec.js';
import { object,list,text,equal,type JsonObject } from '../../packages/contracts/json-data.js';
import { truth } from '../../packages/contracts/values.js';
import { endingPriorityIssues,isObject } from '../../packages/contracts/contracts.js';
import type { Validate } from './store.js';
const get = (r:JsonObject,k:string,f:JsonObject[string]) => k in r ? r[k]! : f;
const rows = (r:JsonObject,k:string) => list(get(r,k,[])).map(object);
const pick = (r:JsonObject,fields:string[],nonempty = false):JsonObject => Object.fromEntries(fields.filter(k => k in r && (!nonempty || r[k] !== null && r[k] !== '')).map(k => [k,copy(r[k]!)]));
export function compileModule(document:JsonObject,releaseRevision:unknown,validate:Validate = documentValidator(authoringCatalog)):JsonObject {
  const d = compatibleDocument(document),conflicts:JsonObject[] = [];
  const conflict = (code:string,path:string,message:string) => {conflicts.push({code,path,message});};
  if (typeof releaseRevision !== 'string' || !/^[a-zA-Z0-9_.-]{1,64}$/.test(releaseRevision)) conflict('RELEASE_REVISION','/revision','发布版本须为 1–64 位字母、数字、点、下划线或短横线');
  const endings = Array.isArray(d.endings) ? d.endings : [];
  const priorities = endingPriorityIssues(endings.map(r => isObject(r) && lacksEndingConditions(r) ? null : r));
  for (const issue of priorities) {
    const index = Number(issue.path.split('/')[2]);
    conflict(issue.code,issue.path,'结局「'+endingLabel(object(endings[index]),index)+'」：'+issue.message);
  }
  let checked:ReturnType<Validate>;
  let adjustments:ReturnType<typeof adjustmentCounts>;
  try {
    checked = validate(d,undefined,'preview');
    const changes = previewAdjustments(checked.issues,rows(d,'entities'),[...ATTRIBUTES]);
    adjustments = adjustmentCounts(changes);
    if (changes.phases.length || changes.entities.length || changes.actors.length) {
      const phases = rows(d,'phases'),entities = rows(d,'entities');
      for (const i of changes.phases) phases[i]!.exit = {condition:{predicate:'always'}};
      for (const i of [...changes.entities,...changes.dependents]) {
        const entity = entities[i]!;
        const initial = object(entity.initial ?? {});
        entity.initial = {...initial,spawn:false,...(initial.spawn_with_holder ? {spawn_with_holder:false} : {})};
      }
      for (const {index,missing} of changes.actors) {
        const entity = entities[index]!,initial = object(entity.initial ?? {});
        const attributes = object(initial.attributes ?? {});
        for (const key of missing) attributes[key]=50;
        entity.initial = {...initial,attributes};
      }
      checked = validate(d,undefined,'preview');
    }
  } catch(error) {
    if (!(error instanceof Invalid || error instanceof TypeError || error instanceof RangeError || error instanceof SyntaxError)) throw error;
    if (!(priorities.length && error instanceof Invalid && error.path === '/endings')) conflict(error instanceof Invalid && error.code ? error.code : 'INVALID_DRAFT',error instanceof Invalid ? error.path : '/',error.message); return {ready:false,conflicts};
  }
  const {refs,issues} = checked; for (const issue of issues) conflict(issue.code ?? 'INCOMPLETE_DRAFT',issue.path,issue.message);
  if (issues.length || priorities.length) return {ready:false,conflicts};
  const mapping = new Map(['entities','texts','information','routes','actions','events','endings','investigators','checks','keywords','answers','phases','actor_schedules'].flatMap(c => rows(d,c).map(r => [text(r.id),text(get(r,'key','u_'+text(r.id).replaceAll('-','')))] as const)));
  const mapped = (id:unknown):string => {const value = mapping.get(text(id)); if (value === undefined) throw new TypeError('Missing compiled identity: '+String(id)); return value;};
  for (const ref of refs) {
    const target = mapping.get(ref.target); if (target === undefined) continue;
    try {
      const parts = ref.path.replace(/^\/+|\/+$/g,'').split('/'); let node:unknown = d;
      for (const part of parts.slice(0,-1)) node = Array.isArray(node) ? node[Number(part)] : object(node)[part];
      const key = parts.at(-1)!,container = node as Record<string,unknown>,value = container[key];
      if (value === ref.target) container[key] = target; else if (typeof value === 'string') container[key] = value.replaceAll('{{content:'+ref.target+'}}','{{content:'+target+'}}');
    } catch {continue;}
  }
  const byText = new Map(rows(d,'texts').map(r => [mapped(r.id),r.body!]));
  const body = (r:JsonObject,field = 'description',ref = 'description_ref') => truth(r[ref]) ? byText.get(text(r[ref])) ?? '' : get(r,field,'');
  const pkg:JsonObject = {format_version:1,rule_id:'rule-coc7',key:'editor-'+text(d.id),revision:typeof releaseRevision === 'string' ? releaseRevision : null,title:d.title!,summary:d.summary!,rule_config:copy(d.rule_config!),start:copy(d.start!),entities:[],texts:[],information:[],routes:[],links:[],actions:[],events:[],endings:[]};
  const start = object(pkg.start); if (!truth(start.phase)) delete start.phase; if (!truth(start.actor)) conflict('START_ACTOR','/start/actor','发布必须指定执行角色');
  const push = (collection:string,value:JsonObject) => list(pkg[collection]).push(value);
  for (const r of rows(d,'texts')) push('texts',{key:mapped(r.id),body:r.body!});
  if (truth(d.phases)) pkg.phases = rows(d,'phases').map(r => ({key:mapped(r.id),type:r.type!,name:r.name!,body:body(r,'body','body_ref'),exit:copy(r.exit!),interlude:copy(get(r,'interlude',null))}));
  for (const e of rows(d,'entities')) {
    const row = pick(e,['kind','name','initial','properties','states','mechanisms','equipment','vehicle','tome_spells'],true); row.key = mapped(e.id); if (!('properties' in row)) row.properties = {};
    const props = object(row.properties),description = e.description_is_truth ? '' : body(e);
    if(e.description_is_truth && !publicLocationBody(e,byText)) delete props.public_description;
    if (truth(description)) {if (props.public_description != null && !equal(props.public_description,description)) conflict('DESCRIPTION_CONFLICT','/entities/'+text(e.id),'description 与 properties.public_description 不同，需作者确定玩家可见正文'); else props.public_description = description;}
    if (truth(e.nickname)) props.nickname = e.nickname!;
    if (truth(e.phase_descriptions)) row.phase_descriptions = rows(e,'phase_descriptions').filter(x=>!x.description_is_truth).map(x => ({phase:x.phase!,mode:x.mode!,...(x.mode === 'override' ? {description:body(x)} : {})})); push('entities',row);
  }
  for (const p of rows(d,'paths')) {const edge = Object.fromEntries(['from','to','conditions','distance_mm'].filter(k => p[k] != null).map(k => [k,copy(p[k]!)])); push('links',edge); if (p.direction === 'both') push('links',{...copy(edge),from:edge.to!,to:edge.from!});}
  if (truth(d.actor_schedules)) pkg.actor_schedules = rows(d,'actor_schedules').map(r => ({key:mapped(r.id),...pick(r,['name','actor','enabled','trigger','from','to','conditions'])}));
  const textKeys = new Set(byText.keys());
  for (const r of rows(d,'information')) {
    const entry:JsonObject = {key:mapped(r.id),...pick(r,['kind','truth','text'])};
    const fields = list(r.truth_fields??['truth']);
    if (fields.length!==1 || fields[0]!=='truth') {
      const original = byText.get(text(r.text));
      const parts = informationPassages(r,original);
      entry.truth = parts.filter(p=>p.isTruth).map(p=>p.body).join('\n\n');
      const publicBody = parts.filter(p=>!p.isTruth).map(p=>p.body).join('\n\n');
      if (publicBody!==original) {
        // Discovery routes still point to this clue. Other clues may share the original text.
        const base = 'public_'+text(r.id).replaceAll('-','');
        let key=base;
        for(let suffix=1;textKeys.has(key);suffix++) key=base+'_'+suffix;
        textKeys.add(key);
        push('texts',{key,body:publicBody});
        entry.text=key;
      }
    }
    push('information',entry);
  }
  for (const r of rows(d,'routes')) push('routes',{key:mapped(r.id),conditions:{predicate:'always'},...pick(r,['information','conditions','method'])});
  compileEncounters(d,pkg,mapped,conflict);
  const checks = new Map(rows(d,'checks').map(r => [mapped(r.id),r]));
  const checkNode = (check:JsonObject,key:string,dialogue = false):JsonObject => {
    const expanded = copy(object(check.node)); expanded.key = key; expanded.source_check = {id:text(check.id).replaceAll('-',''),retry:copy(get(check,'retry',{enabled:false,extra:0}))}; const source = object(check.source);
    if (source.type === 'item') expanded.conditions = {predicate:'all',items:[{predicate:'source_item',location:source.location!,item:source.item!},get(expanded,'conditions',{predicate:'always'})]};
    else if (!dialogue) conflict('DIALOGUE_CHECK_CONTEXT','/checks/'+text(check.id),'回答检定仅在所属对象的对话流内执行，不能从普通行动绕过关键字与回答条件。');
    if (!truth(expanded.label)) delete expanded.label; return expanded;
  };
  const entities = rows(pkg,'entities');
  for (const [i,e] of rows(d,'entities').entries()) {
    const row = entities[i]!,props = object(row.properties),ownKeys = rows(d,'keywords').filter(k => k.actor === row.key),ownAnswers = rows(d,'answers').filter(a => a.actor === row.key);
    if (!(ownKeys.length || ownAnswers.length || truth(e.fallback) || truth(e.fallback_ref))) continue;
    const spec:JsonObject = {format_version:1,fallback:truth(body(e,'fallback','fallback_ref')) ? body(e,'fallback','fallback_ref') : '我不清楚这件事。',keywords:[],answers:[]};
    for (const k of ownKeys) list(spec.keywords).push({id:mapped(k.id),...pick(k,['name','aliases','match_note','conditions']),answers:rows(d,'dialogue_links').filter(link => link.keyword === mapped(k.id)).map(link => link.answer!)});
    for (const a of ownAnswers) {
      const nodes = rows(d,'checks').filter(check => object(check.source).type === 'answer' && object(check.source).answer === mapped(a.id)).map(check => checkNode(check,'check_'+text(check.id).replaceAll('-',''),true));
      list(spec.answers).push({id:mapped(a.id),body:body(a,'body','body_ref'),conditions:copy(get(a,'conditions',{predicate:'always'})),effects:copy(get(a,'effects',[])),checks:nodes});
    }
    if ('dialogue' in props && !equal(props.dialogue,spec)) conflict('DIALOGUE_DEFINITION_CONFLICT','/entities/'+text(e.id),'properties.dialogue 与对话编辑内容不同，请保留唯一内容来源。'); else props.dialogue = spec;
  }
  const plan = (value:JsonObject):JsonObject => {
    const result = copy(value),steps = list(get(result,'steps',[]));
    for (const [i,raw] of steps.entries()) {let node = object(raw); if (truth(node.check_ref)) {const expanded = checkNode(checks.get(text(node.check_ref))!,text(node.key)); if (truth(node.label)) expanded.label = node.label!; steps[i] = node = expanded;} if (!truth(node.label)) delete node.label;}
    return result;
  };
  for (const row of entities) for (const slot of rows(object(get(row,'properties',{})),'capabilities')) slot.node = list(plan({steps:[slot.node!]}).steps)[0]!;
  for (const name of ['actions','events']) for (const row of rows(d,name)) {const entry:JsonObject = {key:mapped(row.id),plan:plan(object(row.plan)),...pick(row,name === 'actions' ? ['subject','visibility','conditions','context','recommended','hotspot'] : ['trigger','repeat','order'],true)}; if (name === 'actions') entry.label = truth(row.name) ? row.name! : '未命名行动'; push(name,entry);}
  const groups = new Map<string,{location:JsonObject[string];item:JsonObject[string];trigger:JsonObject[string];checks:JsonObject[]}>();
  for (const r of rows(d,'checks')) {const source = object(r.source); if (source.type === 'answer') continue; const key = digest([source.location!,source.item!,r.trigger!]); let group = groups.get(key); if (!group) {group = {location:source.location!,item:source.item!,trigger:r.trigger!,checks:[]}; groups.set(key,group);} group.checks.push(r);}
  for (const [hash,group] of groups) {const name = entities.find(e => e.key === group.item)!.name; push('actions',{key:'source_'+hash.slice(0,32),label:({observe:'观察',interact:'互动',acquire:'尝试获取'} as Record<string,string>)[text(group.trigger)]+' · '+text(name),subject:group.item,visibility:{predicate:'source_item',location:group.location,item:group.item},plan:{format_version:1,steps:group.checks.map(r => checkNode(r,'source_'+text(r.id).replaceAll('-','')))}});}
  for (const r of rows(d,'endings').filter(r => !lacksEndingConditions(r))) push('endings',{key:mapped(r.id),title:get(r,'name','未命名结局'),priority:r.priority!,conditions:copy(r.conditions!),description:r.description_ref!,epilogue:r.epilogue_ref!});
  if (truth(start.characters)) {
    const selection = object(start.characters),presets = new Map(rows(d,'investigators').map(r => [mapped(r.id),r]));
    selection.presets = list(selection.presets).map(key => {const r = presets.get(text(key))!; return {key:text(r.id).replaceAll('-',''),label:get(r,'name','未命名调查员'),summary:get(r,'summary',''),card:copy(r.card!),items:copy(get(r,'items',[])),states:copy(get(r,'states',{})),...Object.fromEntries(['location','resources','occupation'].filter(k => truth(r[k])).map(k => [k,copy(r[k]!)]))};});
  }
  if (truth(d.opening)) pkg.opening = d.opening!;
  return {ready:!conflicts.length,conflicts,adjustments,package:pkg};
}
