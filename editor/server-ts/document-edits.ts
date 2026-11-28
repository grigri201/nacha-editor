/** Pure edit batches; persistence validates the complete resulting document atomically. */
import {newEncounter} from '../shared/encounters.js';
import templates from '../shared/record-templates.json' with {type:'json'};
import healthStates from '../shared/health-states.json' with {type:'json'};
import { object,list,text,type JsonObject } from '../../packages/contracts/json-data.js';
import { truth } from '../../packages/contracts/values.js';
import { COLLECTIONS,PHASE_ASSOCIATIONS,copy,compatibleDocument,uid,type Collection } from './document.js';
const KEYED = new Set<Collection>(['entities','texts','information','routes','actions','events','endings','investigators']);
const HEAD = new Set(['title','summary','opening','start','rule_config']);
export type Edit =
  | {op:'set_module';fields:JsonObject}
  | {op:'put_record';collection:Collection;record:JsonObject}
  | {op:'patch_record';collection:Collection;id:string;fields?:JsonObject;unset?:string[]}
  | {op:'delete_record';collection:Collection;id:string}
  | {op:'reorder_records';collection:Collection;ids:string[]}
  | {op:'copy_dialogue';source_actor:string;target_actor:string}
  | {op:'split_path';id:string}
  | {op:'migrate_opening';name?:string}
  | {op:'set_storyboard_storage';node:string;hidden:boolean};
function requireValue(value:unknown,message:string):asserts value {if (!value) throw new Error(message);}
export function recordTemplate(collection:Collection,fields:JsonObject = {},idFactory:()=>string = uid):JsonObject {
  requireValue(COLLECTIONS.includes(collection),'未知记录集合');
  const id=idFactory();
  const template=collection==='encounters'?newEncounter(fields.kind==='chase'?'chase':'combat',text(fields.phase??''),text(fields.location??''),{kind:'enter'},id):templates[collection];
  const row:JsonObject = {id,...copy(template),...copy(fields)};
  if (collection==='placements' && ('information' in fields || 'action' in fields) && !('entity' in fields)) delete row.entity;
  if (collection === 'storyboard_cues' && row.kind === 'status') delete row.text;
  if (collection === 'storyboard_cues' && row.kind === 'location') {delete row.text; if (!('location' in row)) row.location = null;}
  if (collection === 'phases' && 'body_ref' in fields && !('body' in fields)) delete row.body;
  if (PHASE_ASSOCIATIONS.has(collection) && !('phase_scope' in row)) row.phase_scope = {mode:'all'};
  if (collection === 'entities' && row.kind === 'location' && !('phase_descriptions' in row)) row.phase_descriptions = [];
  if (collection === 'entities' && row.kind === 'actor') {if (!('nickname' in row)) row.nickname = ''; row.initial = {...healthStates.normal.initial,...object(row.initial ?? {})};}
  if (collection === 'actor_schedules' && !('conditions' in fields)) row.conditions = {predicate:'all',items:Object.entries(healthStates.normal.initial).map(([key,value]) => ({predicate:'actor_status',actor:row.actor!,key,value}))};
  if (KEYED.has(collection) && !('key' in row)) row.key = 'r_'+text(row.id).replaceAll('-','');
  return row;
}
function rows(doc:JsonObject,c:Collection):JsonObject[] {return list(doc[c]) as JsonObject[];}
function rowAt(doc:JsonObject,c:Collection,id:string):JsonObject {const row = rows(doc,c).find(r => r.id === id); requireValue(row,`${c}/${id}：记录不存在`); return row;}
export function applyEdits(document:JsonObject,operations:Edit[],idFactory:()=>string = uid):{document:JsonObject;created:Record<string,string>} {
  requireValue(operations.length >= 1 && operations.length <= 500,'每批操作须为 1–500 条');
  const doc = compatibleDocument(document),created:Record<string,string> = {};
  for (const op of operations) {
    switch (op.op) {
      case 'set_storyboard_storage': {
        const node = rowAt(doc,'storyboard_nodes',op.node); node.hidden = op.hidden;
        if (op.hidden) {const peers = new Set(rows(doc,'storyboard_nodes').filter(r => r.storyboard === node.storyboard).map(r => r.id)); for (const cue of rows(doc,'storyboard_cues')) if (cue.kind === 'location' && peers.has(cue.node) && (cue.node === node.id || cue.location === node.entity)) cue.location = null;}
        break;
      }
      case 'migrate_opening': {
        requireValue(text(doc.opening ?? '').trim(),'没有可迁移的开场正文');
        const phase = recordTemplate('phases',{type:'prologue',name:op.name ?? '序幕',body:doc.opening!},idFactory);
        rows(doc,'phases').unshift(phase); doc.opening = ''; object(doc.start).phase = phase.id!; created.opening_phase = text(phase.id); break;
      }
      case 'set_module': requireValue(Object.keys(op.fields).every(k => HEAD.has(k)),'仅可编辑名称、简介、开场、起始配置和规则选项'); Object.assign(doc,copy(op.fields)); break;
      case 'put_record': {
        const row = copy(op.record); requireValue(truth(row.id),'put_record 需要 id；可先调用 editor_record_template');
        const group = rows(doc,op.collection),index = group.findIndex(r => r.id === row.id); if (index < 0) group.push(row); else group[index] = row; break;
      }
      case 'patch_record': {
        const fields = op.fields ?? {},unset = op.unset ?? []; requireValue(!('id' in fields) && !unset.includes('id'),'不能修改记录 ID');
        const row = rowAt(doc,op.collection,op.id); Object.assign(row,copy(fields)); for (const field of unset) delete row[field]; break;
      }
      case 'delete_record': rowAt(doc,op.collection,op.id); doc[op.collection] = rows(doc,op.collection).filter(r => r.id !== op.id); break;
      case 'reorder_records': {
        const group = rows(doc,op.collection),byId = new Map(group.map(r => [r.id,r]));
        requireValue(op.ids.length === group.length && new Set(op.ids).size === group.length && op.ids.every(id => byId.has(id)),'排序需要该集合全部且不重复的记录 ID'); doc[op.collection] = op.ids.map(id => byId.get(id)!); break;
      }
      case 'split_path': {
        const path = rowAt(doc,'paths',op.id); requireValue(path.direction === 'both','只能拆分双向通路');
        const reverse = {...copy(path),id:idFactory(),from:path.to!,to:path.from!,direction:'one'}; if ('key' in reverse) reverse.key = 'r_'+reverse.id.replaceAll('-','');
        path.direction = 'one'; rows(doc,'paths').push(reverse); created[op.id] = reverse.id; break;
      }
      case 'copy_dialogue': {
        const source = rowAt(doc,'entities',op.source_actor),target = rowAt(doc,'entities',op.target_actor),kinds = new Set(['actor','item','object','container']);
        requireValue(kinds.has(text(source.kind)) && kinds.has(text(target.kind)) && source.id !== target.id,'对话复制需要两个不同的本地对象');
        const groups = {keywords:rows(doc,'keywords').filter(r => r.actor === source.id),answers:rows(doc,'answers').filter(r => r.actor === source.id),checks:[] as JsonObject[]};
        const answerIds = new Set(groups.answers.map(r => r.id)); groups.checks = rows(doc,'checks').filter(r => object(r.source).type === 'answer' && answerIds.has(object(r.source).answer));
        const ids = new Map(Object.values(groups).flat().map(r => [r.id,idFactory()]));
        for (const [collection,group] of Object.entries(groups)) for (const original of group) {
          const r = copy(original); r.id = ids.get(original.id)!; if ('key' in r) r.key = 'r_'+text(r.id).replaceAll('-','');
          if (collection === 'checks') object(r.source).answer = ids.get(object(r.source).answer)!; else r.actor = target.id!;
          rows(doc,collection as Collection).push(r);
        }
        const links = rows(doc,'dialogue_links').filter(r => ids.has(r.keyword) && ids.has(r.answer));
        rows(doc,'dialogue_links').push(...links.map(r => ({...copy(r),id:idFactory(),keyword:ids.get(r.keyword)!,answer:ids.get(r.answer)!})));
        target.fallback = source.fallback ?? ''; for (const [id,replacement] of ids) created[text(id)] = replacement; break;
      }
      default: throw new Error('未知编辑操作');
    }
  }
  return {document:doc,created};
}
