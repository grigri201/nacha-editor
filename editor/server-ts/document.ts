import { randomUUID } from 'node:crypto';
import {preserveTruthFields} from '../shared/truth.js';
import { decode,encode,type JsonValue } from '../../packages/contracts/codec.js';
import { object,list,type JsonObject } from '../../packages/contracts/json-data.js';
import { isObject } from '../../packages/contracts/contracts.js';
import {collections as COLLECTIONS,isPhysicalObject,phaseAssociations,type Collection} from '../shared/authoring-queries.js';
export {COLLECTIONS,type Collection};
export const PHASE_ASSOCIATIONS = new Set(phaseAssociations);
export class Invalid extends Error {constructor(readonly path:string, message:string,readonly status = 422,readonly code?:string) {super(message); this.name = 'Invalid';}}
export function need(ok:unknown,path:string,message:string):asserts ok {if (!ok) throw new Invalid(path,message);}
export const uid = () => randomUUID();
export function copy<T extends JsonValue>(value:T):T {return decode(encode(value,false)) as T;}
const get = (r:JsonObject,k:string,f:JsonValue) => k in r ? r[k]! : f;
const setDefault = (r:JsonObject,k:string,v:JsonValue) => {if (!(k in r)) r[k] = copy(v);};
export function compatibleDocument(doc:JsonObject,previous:JsonObject = {}):JsonObject {
  const result = copy(doc);
  if (!('rule_catalog' in result) && 'rule_catalog' in previous) result.rule_catalog = copy(previous.rule_catalog!);
  for (const c of ['actor_schedules','phases','storyboards','storyboard_nodes','storyboard_cues','storyboard_markers','encounters']) setDefault(result,c,get(previous,c,[]));
  if (isObject(result.start)) setDefault(result.start,'phase',get(object(previous.start ?? {}),'phase',null));
  if (Array.isArray(result.phases)) {
    const old = new Map(list(previous.phases ?? []).map(object).map(r => [r.id,r]));
    for (const row of result.phases) if (isObject(row)) {
      const prior = typeof row.id === 'string' ? old.get(row.id) ?? {} : {};
      for (const [field,fallback] of Object.entries({interlude:null,exit:null,summary:'',note:''})) setDefault(row,field,get(prior,field,fallback));
      if ('outro' in prior) setDefault(row,'outro',prior.outro!);
      if (!('body' in row) && !('body_ref' in row)) {const field = 'body_ref' in prior ? 'body_ref' : 'body'; row[field] = get(prior,field,'');}
    }
  }
  for (const collection of PHASE_ASSOCIATIONS) {
    const old = new Map(list(previous[collection] ?? []).map(object).map(r => [r.id,r])),rows = result[collection];
    if (!Array.isArray(rows)) continue;
    for (const row of rows) if (isObject(row)) {
      const prior = typeof row.id === 'string' ? old.get(row.id) ?? {} : {};
      setDefault(row,'phase_scope',get(prior,'phase_scope',{mode:'all'}));
      if (collection === 'entities' && row.kind === 'actor' && 'portrait_asset' in prior) setDefault(row,'portrait_asset',prior.portrait_asset!);
      if (collection === 'entities' && row.kind==='location' && 'scene_image_asset' in prior) setDefault(row,'scene_image_asset',prior.scene_image_asset!);
      if (collection === 'entities' && isPhysicalObject(row.kind) && 'item_image_asset' in prior) setDefault(row,'item_image_asset',prior.item_image_asset!);
      if (collection==='actions') for (const field of ['duration_minutes','push_minutes','image_asset']) if (field in prior) setDefault(row,field,prior[field]!);
      if (collection === 'entities' && row.kind === 'location') setDefault(row,'phase_descriptions',get(prior,'phase_descriptions',[]));
    }
  }
  const oldCues = new Map(list(previous.storyboard_cues??[]).map(object).filter(c=>c.kind==='action'||c.kind==='dialogue').map(c=>[c.id,c]));
  for (const cue of list(result.storyboard_cues??[]).map(object)) if (cue.kind==='action'||cue.kind==='dialogue') {
    const prior=oldCues.get(cue.id);
    if (prior) for (const field of ['duration_minutes','push_minutes']) if (field in prior) setDefault(cue,field,prior[field]!);
  }
  preserveTruthFields(result,previous);
  const priorInfo=new Map(list(previous.information??[]).map(object).map(r=>[r.id,r]));
  for (const row of list(result.information??[]).map(object)) {
    const prior=priorInfo.get(row.id);
    if (prior && 'image_asset' in prior) setDefault(row,'image_asset',prior.image_asset!);
  }
  return result;
}
export const DEFAULT_START_LOCATION = '起始地点';
export function newModule(title:string,summary:string,location:string,opening=''):JsonObject {
  const id = uid(),entity = uid();
  return compatibleDocument({...Object.fromEntries(COLLECTIONS.map(k => [k,[]])),id,format_version:1,rule_id:'rule-coc7',title,summary,opening,start:{location:entity,time:{day:1,minute_of_day:480}},rule_config:{},entities:[{id:entity,key:'e_'+entity.replaceAll('-',''),kind:'location',name:location,description:'',initial:{},properties:{}}]});
}
export function* walk(value:JsonValue,path = ''):Generator<[string,JsonValue]> {
  yield [path,value];
  if (Array.isArray(value)) {for (const [i,v] of value.entries()) yield* walk(v,path+'/'+i);}
  else if (isObject(value)) for (const [k,v] of Object.entries(value)) yield* walk(v,path+'/'+k);
}
