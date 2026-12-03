import { object,type JsonObject } from '../../packages/contracts/json-data.js';
import { isObject,template } from '../../packages/contracts/contracts.js';
import { truth } from '../../packages/contracts/values.js';
import { need,PHASE_ASSOCIATIONS,type Collection } from './document.js';
import { UUID,get,integer,type ValidationContext } from './validation-context.js';
import type { PlanValidation } from './plan-validation.js';
const within = (v:unknown,keys:string[]):v is JsonObject => isObject(v) && Object.keys(v).every(k => keys.includes(k));
const exact = (v:unknown,keys:string[]):v is JsonObject => within(v,keys) && Object.keys(v).length === keys.length;
export function prose(ctx:ValidationContext,row:JsonObject,field:string,p:string):void {
  need(!(field in row && field+'_ref' in row),p,'内联正文与共享正文引用只能保留一种');
  if (field+'_ref' in row) ctx.ref(row[field+'_ref'],p+'/'+field+'_ref',new Set(['texts']),undefined,true);
  else {const value = get(row,field,''); need(typeof value === 'string' && [...value].length <= 8000,p+'/'+field,'正文须为 0–8000 字符'); ctx.text(value,p+'/'+field);}
}
export function validatePhaseAssociations(ctx:ValidationContext,c:Collection,r:JsonObject,p:string):void {
  if ('description_is_truth' in r) need(c==='entities' && r.kind==='location' && typeof r.description_is_truth==='boolean',p+'/description_is_truth','地点描述的真相标记须为布尔值');
  if ('phase_scope' in r) {
    need(PHASE_ASSOCIATIONS.has(c),p+'/phase_scope','此集合不支持创作阶段关联'); const scope = r.phase_scope;
    need(isObject(scope) && ['all','selected'].includes(String(scope.mode)),p+'/phase_scope','关联模式须为 all 或 selected');
    need(exact(scope,scope.mode === 'all' ? ['mode'] : ['mode','phase_ids']),p+'/phase_scope','阶段关联字段不合法');
    const ids = get(scope,'phase_ids',[]); need(Array.isArray(ids) && ids.every(x => typeof x === 'string' && UUID.test(x)) && new Set(ids).size === ids.length,p+'/phase_scope/phase_ids','阶段引用须为不重复的 UUID 数组');
    if (scope.mode === 'selected' && !ids.length) ctx.issue(p+'/phase_scope','待选择关联阶段'); for (const [i,phase] of ids.entries()) ctx.ref(phase,p+'/phase_scope/phase_ids/'+i,new Set(['phases']));
  }
  if ('phase_descriptions' in r) {
    need(c === 'entities' && r.kind === 'location',p+'/phase_descriptions','分幕描述仅适用于地点'); const overrides = r.phase_descriptions,seen = new Set();
    need(Array.isArray(overrides) && overrides.length <= 10000,p+'/phase_descriptions','分幕描述须为数组，最多 10000 条');
    for (const [i,override] of overrides.entries()) {
      const op = p+'/phase_descriptions/'+i; need(within(override,['phase','mode','description','description_ref','description_is_truth']),op,'分幕描述字段不合法'); const phase = override.phase;
      if ('description_is_truth' in override) need(typeof override.description_is_truth==='boolean',op+'/description_is_truth','分幕描述的真相标记须为布尔值');
      need(typeof phase === 'string' && UUID.test(phase) && !seen.has(phase),op+'/phase','阶段须为不重复的 UUID'); seen.add(phase); ctx.ref(phase,op+'/phase',new Set(['phases']));
      need(['inherit','override'].includes(String(override.mode)),op+'/mode','描述模式须为 inherit 或 override');
      if (override.mode === 'inherit') need(exact(override,['phase','mode']),op,'沿用基础描述不能另存正文');
      else {need('description' in override || 'description_ref' in override,op,'独立描述须明确提供内联正文或共享正文引用'); prose(ctx,override,'description',op);}
    }
  }
  for (const field of ['body','description','fallback','truth','public_body']) if (!['notes','annotations','assets'].includes(c) && typeof r[field] === 'string') ctx.text(r[field],p+'/'+field);
}
export function validatePhase(v:PlanValidation,r:JsonObject,p:string):void {
  const ctx = v.ctx;
  need(within(r,['id','type','name','summary','body','body_ref','outro','note','interlude','exit']),p,'阶段包含未知字段；顺序由集合排列决定');
  need(['prologue','act','interlude'].includes(String(r.type)),p+'/type','阶段类型须为 prologue、act 或 interlude');
  for (const field of ['name','summary','note']) need(typeof r[field] === 'string' && [...r[field]].length <= 8000,p+'/'+field,'文本须为 0–8000 字符');
  if (!(r.name as string).trim()) ctx.issue(p+'/name','阶段名称待填写'); if (!(r.summary as string).trim()) ctx.issue(p+'/summary','剧情概要待填写');
  prose(ctx,r,'body',p); if (!truth(r.body) && !truth(r.body_ref)) ctx.issue(p+'/body','玩家可见正文待填写');
  if ('outro' in r) prose(ctx,r,'outro',p);
  const exit = r.exit; if (exit == null) ctx.issue(p+'/exit','请设置离幕条件，或明确选择无条件继续；缺少设置不能发布','PHASE_EXIT_REQUIRED');
  else {need(within(exit,['condition','blocked']),p+'/exit','离幕设置只允许 condition 和 blocked'); ctx.condition(exit.condition,p+'/exit/condition'); const blocked = get(exit,'blocked',''); ctx.text(blocked,p+'/exit/blocked'); need(template(blocked).every(k => k === 'actor_name'),p+'/exit/blocked','离幕提示只允许 actor_name 变量，不能引用尚未获知的信息');}
  const interlude = r.interlude;
  if (interlude != null) {
    need(r.type === 'interlude' && within(interlude,['elapsed','development','effects']),p+'/interlude','幕间处理仅适用于幕间，且须使用已定义的配置字段');
    if ('elapsed' in interlude) {const elapsed = interlude.elapsed; need(exact(elapsed,['minutes']),p+'/interlude/elapsed','经过时间须明确为整数分钟'); need(integer(elapsed.minutes,0,525600),p+'/interlude/elapsed/minutes','经过时间须为 0–525600 的整数分钟'); v.arguments(elapsed,v.catalog.effects.time!,p+'/interlude/elapsed');}
    if ('development' in interlude) {const growth = interlude.development; need(exact(growth,['code','parameters']) && growth.code === 'character.development',p+'/interlude/development','技能成长须复用 character.development'); v.arguments(growth.parameters,v.catalog.mechanisms['character.development']!.parameters,p+'/interlude/development/parameters'); const args = object(growth.parameters); if ('actor' in args && args.actor !== 'self') ctx.ref(args.actor,p+'/interlude/development/parameters/actor',new Set(['entities']),new Set(['actor']),true);}
    if ('effects' in interlude) v.effects(interlude.effects,p+'/interlude/effects');
  }
}
