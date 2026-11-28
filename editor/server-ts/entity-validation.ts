import { object,list,text,equal,type JsonObject } from '../../packages/contracts/json-data.js';
import { isObject } from '../../packages/contracts/contracts.js';
import { truth } from '../../packages/contracts/values.js';
import { parseDice } from '../../packages/coc7/common.js';
import { ACTOR_FIELDS,ITEM_FIELDS,VEHICLE_FIELDS } from '../../packages/contracts/profiles.js';
import { need,Invalid } from './document.js';
import { get,integer,ATTRIBUTES,HEALTH_FIELDS } from './validation-context.js';
import type { PlanValidation } from './plan-validation.js';
export interface EntityCatalog {spells:readonly {key:string}[];equipment:readonly {key:string}[];vehicles:readonly {key:string}[]}
export function validateEntity(v:PlanValidation,r:JsonObject,p:string,holderEdges:Map<string,string>,catalog:EntityCatalog):void {
  const ctx = v.ctx;
  if (!truth(r.name)) ctx.issue(p+'/name','名称待填写');
  const initial = get(r,'initial',{}),props = get(r,'properties',{}); need(isObject(initial) && isObject(props),p,'初始值和属性须为对象');
  if (truth(r.description_ref)) ctx.ref(r.description_ref,p+'/description_ref',new Set(['texts']));
  for (const [field,values] of Object.entries(HEALTH_FIELDS)) if (field in initial) need(r.kind === 'actor' && values.includes(String(initial[field])),p+'/initial/'+field,'健康字段仅适用于角色，且须使用合法状态值');
  for (const k of ['location','holder','owner']) if (truth(initial[k])) ctx.ref(initial[k],p+'/initial/'+k,new Set(['entities']),k === 'location' ? new Set(['location']) : k === 'holder' ? new Set(['actor','container']) : undefined);
  if (truth(initial.holder)) {holderEdges.set(text(r.id),text(initial.holder)); need(r.kind !== 'location',p,'地点不能放入容器');}
  for (const [k,value] of Object.entries(object(initial.attributes ?? {}))) {
    need(ATTRIBUTES.has(k),p+'/initial/attributes','未知属性');
    if (typeof value === 'string') {try {parseDice(value);} catch {throw new Invalid(p+'/initial/attributes/'+k,'属性骰式不合法');}}
    else need(value === null && ['app','edu'].includes(k) && initial.human === false || integer(value,0,10000),p+'/initial/attributes/'+k,'NPC 属性范围或类型不合法');
  }
  for (const [k,value] of Object.entries(object(initial.skills ?? {}))) need(v.skills.has(k) && integer(value,0,10000),p+'/initial/skills','技能或数值不合法');
  const states = get(r,'states',[]); need(Array.isArray(states) && new Set(states.map(s => object(s).key)).size === states.length,p+'/states','状态 key 须唯一');
  for (const raw of states) {const s = object(raw); need(Array.isArray(s.values),p+'/states','状态值须为数组'); for (const t of list(get(s,'transitions',[]))) need(Array.isArray(t) && t.length === 2 && t.every(value => list(s.values).some(x => equal(x,value))),p+'/states','状态转换两端须在值集合内');}
  for (const [k,value] of Object.entries(object(initial.vitals ?? {}))) need(['hp','mp','san','luck'].includes(k) && (value === null || integer(value,0,10000)),p+'/initial/vitals','初始资源不合法');
  if (truth(initial.owner)) ctx.ref(initial.owner,p+'/initial/owner',new Set(['entities']),new Set(['actor']));
  if ('quantity' in initial) need(integer(initial.quantity,1),p+'/initial/quantity','初始数量须为正整数');
  for (const [k,value] of Object.entries(object(initial.states ?? {}))) {const state = states.map(object).find(s => s.key === k); need(state && list(state.values).some(x => equal(x,value)),p+'/initial/states','初始状态须属于已声明状态值');}
  const bindings = list(get(r,'mechanisms',[])).map(object);
  for (const binding of bindings) {
    const code = binding.code; if (!truth(code)) {ctx.issue(p+'/mechanisms','待选择机制'); continue;}
    need(typeof code === 'string' && Object.hasOwn(v.catalog.mechanisms,code),p+'/mechanisms','未注册机制'); v.arguments(get(binding,'parameters',{}),v.catalog.mechanisms[code]!.parameters,p+'/mechanisms/parameters');
  }
  const codes = new Set(bindings.map(b => b.code));
  for (const [code,fields] of [['core.actor',ACTOR_FIELDS],['core.item',ITEM_FIELDS],['core.vehicle',VEHICLE_FIELDS]] as const) if (Object.keys(props).some(k => fields.has(k))) {
    if (!codes.has(code)) ctx.issue(p+'/mechanisms','静态参数需要绑定 '+code); if (code === 'core.actor') need(r.kind === 'actor',p+'/properties','角色参数仅适用于 actor'); if (code === 'core.item') need(r.kind === 'item',p+'/properties','物品参数仅适用于 item');
  }
  for (const [key,allowed] of Object.entries({health_policy:['human','creature'],death_policy:['death','banish','transform','reconstruct'],default_reaction:['fight_back','dodge','none'],attachment:['scope','mount']})) if (truth(props[key])) need(allowed.includes(String(props[key])),p+'/properties/'+key,'参数枚举不合法');
  for (const key of ['attacks','armor']) if (key in props && props[key] !== null) need(integer(props[key],key === 'attacks' ? 1 : 0,1000),p+'/properties/'+key,'参数超出范围');
  if (truth(props.damage)) {try {parseDice(text(props.damage));} catch {throw new Invalid(p+'/properties/damage','伤害骰式不合法');}}
  if (truth(props.combat_skill)) need(v.skills.has(text(props.combat_skill)),p+'/properties/combat_skill','技能未收录');
  if (truth(r.equipment) && truth(r.vehicle)) throw new Invalid(p,'装备与载具绑定只能二选一');
  const spellKeys = new Set(catalog.spells.map(s => s.key));
  for (const raw of list(initial.known_spells ?? [])) {
    need(isObject(raw) && Object.keys(raw).every(k => ['spell_id','mastery_state'].includes(k)),p+'/initial/known_spells','法术初始配置不合法'); const spell = raw as JsonObject;
    if (!truth(spell.spell_id)) ctx.issue(p+'/initial/known_spells','待选择法术'); else need(spellKeys.has(text(spell.spell_id)),p+'/initial/known_spells','法术未收录');
    need(['learned','first_failed','mastered'].includes(String(get(spell,'mastery_state','learned'))),p+'/initial/known_spells','法术掌握状态不合法');
  }
  for (const spell of list(get(r,'tome_spells',[])).map(object)) {if (!truth(spell.key)) ctx.issue(p+'/tome_spells','典籍法术待选择'); else need(spellKeys.has(text(spell.key)),p+'/tome_spells','法术未收录'); ctx.condition(spell.access,p+'/tome_spells/access');}
  for (const raw of list(props.capabilities ?? [])) {
    need(isObject(raw),p+'/properties/capabilities','行动能力须为对象'); const capability = raw as JsonObject;
    if (!truth(capability.label)) ctx.issue(p+'/properties/capabilities','能力名称待填写'); ctx.condition(capability.conditions,p+'/properties/capabilities/conditions');
    if (truth(capability.node)) v.node(capability.node,p+'/properties/capabilities/node'); else ctx.issue(p+'/properties/capabilities/node','能力步骤待完善');
  }
  const reading = props.reading; if (truth(reading)) {
    need(r.kind === 'item' && isObject(reading),p+'/properties/reading','典籍阅读参数仅适用于物品');
    if (truth(reading.language_skill_id)) need(v.skills.has(text(reading.language_skill_id)),p+'/properties/reading','典籍语言技能未收录'); if (!truth(reading.content_key)) ctx.issue(p+'/properties/reading/content_key','典籍内容标识待填写');
    for (const reward of list(reading.rewards ?? []).map(object)) {const code = reward.mechanism_code; if (!truth(code)) {ctx.issue(p+'/properties/reading/rewards','阅读奖励机制待选择'); continue;} need(typeof code === 'string' && ['magic.book_reward','magic.learn','character.attribute','character.growth_mark'].includes(code),p+'/properties/reading/rewards','阅读奖励机制不支持'); v.arguments(get(reward,'parameters',{}),v.catalog.mechanisms[code]!.parameters,p+'/properties/reading/rewards/parameters');}
  }
  for (const [field,rows] of [['equipment',catalog.equipment],['vehicle',catalog.vehicles]] as const) if (truth(r[field])) need(rows.some(x => x.key === r[field]),p+'/'+field,'目录绑定未收录');
}
