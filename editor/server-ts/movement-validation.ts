import { object,list,type JsonObject } from '../../packages/contracts/json-data.js';
import { isObject } from '../../packages/contracts/contracts.js';
import { truth } from '../../packages/contracts/values.js';
import { need } from './document.js';
import { get,type ValidationContext } from './validation-context.js';
import { isDatabaseInteger } from '../../packages/contracts/integer.js';
export function validatePlacement(ctx:ValidationContext,r:JsonObject,p:string,pairs:Set<string>):void {
  ctx.ref(r.location,p+'/location',new Set(['entities']),new Set(['location']),true);
  const targets=(['entity','information','action'] as const).filter(field=>truth(r[field]));
  need(targets.length===1,p,'每条地点关联须选择一个实体、信息或行动');
  const field=targets[0]!;
  if (field==='entity') ctx.ref(r.entity,p+'/entity',new Set(['entities']),new Set(['actor','item','object','container']),true);
  else ctx.ref(r[field],p+'/'+field,new Set([field==='action'?'actions':'information']),undefined,true);
  const pair = JSON.stringify([r.location,r[field]]);
  need(truth(r.location) && !pairs.has(pair),p,'地点关联缺少端点或重复'); pairs.add(pair);
}
export function validatePath(ctx:ValidationContext,r:JsonObject,p:string):void {
  for (const k of ['from','to']) ctx.ref(r[k],p+'/'+k,new Set(['entities']),new Set(['location']),true);
  need(truth(r.from) && truth(r.to) && r.from !== r.to,p,'通路须连接两个不同地点'); need(['one','both'].includes(String(r.direction)),p,'方向不合法');
  if (r.distance_mm != null) need(isDatabaseInteger(r.distance_mm) && r.distance_mm >= 0,p+'/distance_mm','距离须为数据库范围内的非负整数毫米'); ctx.condition(get(r,'conditions',{predicate:'always'}),p+'/conditions');
}
export function validateSchedule(ctx:ValidationContext,r:JsonObject,p:string,startMinute:number|null):void {
  need(Object.keys(r).every(k => ['id','name','actor','enabled','trigger','from','to','conditions'].includes(k)),p,'行程包含未知字段');
  if (!truth(r.name)) ctx.issue(p+'/name','行程名称待填写'); ctx.ref(r.actor,p+'/actor',new Set(['entities']),new Set(['actor']),true);
  for (const field of ['from','to']) ctx.ref(r[field],p+'/'+field,new Set(['entities']),new Set(['location']),true);
  if (!('enabled' in r)) ctx.issue(p+'/enabled','行程启用状态待设置'); else need(typeof r.enabled === 'boolean',p+'/enabled','行程启用状态须为布尔值');
  const trigger = r.trigger;
  if (trigger == null) ctx.issue(p+'/trigger','行程触发时机待设置');
  else {
    need(isObject(trigger),p+'/trigger','触发时机须为对象'); const kind = trigger.kind;
    if (kind == null || kind === '') ctx.issue(p+'/trigger/kind','触发方式待选择'); else need(['time','event_completed'].includes(String(kind)),p+'/trigger/kind','行程触发方式不合法');
    need(Object.keys(trigger).every(k => ['kind','at','event'].includes(k)) && (kind !== 'time' || !('event' in trigger)) && (kind !== 'event_completed' || !('at' in trigger)),p+'/trigger','触发字段不符合所选方式');
    if ('at' in trigger && kind !== 'time') ctx.moduleTime(trigger.at,p+'/trigger/at');
    if ('event' in trigger && kind !== 'event_completed') ctx.ref(trigger.event,p+'/trigger/event',new Set(['events']));
    if (kind === 'time') {const at = ctx.moduleTime(trigger.at,p+'/trigger/at'); if (at !== null && startMinute === null) ctx.issue(p+'/trigger','请先设置模组开局时间'); if (at !== null && startMinute !== null && at < startMinute) ctx.issue(p+'/trigger/at','行程早于开局时间，请调整');}
    else if (kind === 'event_completed') ctx.ref(trigger.event,p+'/trigger/event',new Set(['events']),undefined,true);
  }
  ctx.condition(r.conditions,p+'/conditions');
  if (truth(r.from) && truth(r.to)) {
    if (r.from === r.to) ctx.issue(p+'/to','起点与目的地相同，无需移动');
    else if (!list(ctx.doc.paths).map(object).some(x => x.from === r.from && x.to === r.to || x.direction === 'both' && x.to === r.from && x.from === r.to)) ctx.issue(p+'/to','起点与目的地缺少直接通路');
  }
}
