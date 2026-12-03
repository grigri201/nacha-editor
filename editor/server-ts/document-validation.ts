import { object,list,type JsonObject } from '../../packages/contracts/json-data.js';
import { isObject } from '../../packages/contracts/contracts.js';
import { truth } from '../../packages/contracts/values.js';
import { DEFAULTS,validate as ruleConfig } from '../../packages/coc7/config.js';
import { MIN_ATTRIBUTE_BUDGET, MAX_ATTRIBUTE_BUDGET } from '../../packages/coc7/attribute-budget.js';
import { RuleError } from '../../packages/coc7/common.js';
import { walk,need } from './document.js';
import { UUID,integer,get } from './validation-context.js';
import type { PlanValidation } from './plan-validation.js';
export function* documentReferences(doc:JsonObject):Generator<[string,string]> {
  for (const [p,value] of walk(doc)) if (!p.startsWith('/rule_catalog/') && typeof value === 'string' && UUID.test(value) && !p.endsWith('/id') && !p.endsWith('/file_id')) yield [p,value];
}
/** Runs once before collection-specific validation; does not replace that validation. */
export function validateDocumentFields(v:PlanValidation):number|null {
  const ctx = v.ctx,doc = ctx.doc,start = object(doc.start);
  for (const [p,value] of documentReferences(doc)) ctx.ref(value,p);
  for (const k of ['actor','location']) if (truth(start[k])) ctx.ref(start[k],'/start/'+k,new Set(['entities']),new Set([k === 'location' ? 'location' : 'actor']));
  ctx.ref(start.phase,'/start/phase',new Set(['phases']),undefined,truth(doc.phases));
  const startMinute = ctx.moduleTime(start.time,'/start/time'),selection = start.characters;
  if (selection != null) {
    need(isObject(selection) && Object.keys(selection).every(k => ['presets','custom'].includes(k)),'/start/characters','选角配置结构不合法');
    const presets = get(selection as JsonObject,'presets',[]); need(Array.isArray(presets) && presets.length <= 20 && presets.every(x => typeof x === 'string') && new Set(presets).size === presets.length,'/start/characters/presets','预设须为最多 20 个不重复的调查员引用');
    if (!presets.length) ctx.issue('/start/characters/presets','请选择至少一张预设调查员'); for (const preset of presets) ctx.ref(preset,'/start/characters/presets',new Set(['investigators']));
    const custom = get(selection as JsonObject,'custom',{}); need(isObject(custom) && Object.keys(custom).every(k => ['items','states'].includes(k)),'/start/characters/custom','自定义选角字段不合法');
    for (const item of list(get(custom as JsonObject,'items',[]))) ctx.ref(item,'/start/characters/custom/items',new Set(['entities']),new Set(['item']));
    const config = object(doc.rule_config); if (config.creation !== 'point_buy' || config.skill_cap !== 99) ctx.issue('/rule_config','预设选角需要 creation=point_buy 与 skill_cap=99');
  }
  ctx.text(doc.opening,'/opening');
  const files = new Map(list(doc.assets).map(object).map(a => [a.file_id,a.id]));
  for (const [p,value] of walk(doc)) {
    if (p.startsWith('/rule_catalog/')) continue;
    if (typeof value === 'string') for (const match of value.matchAll(/\/api\/modules\/([a-f0-9-]+)\/files\/([a-f0-9-]+)/g)) {need(match[1] === doc.id && files.has(match[2]),p,'配图必须引用当前模组已关联的受管资料'); ctx.ref(files.get(match[2]),p,new Set(['assets']));}
    if (isObject(value)) {if (value.predicate != null) ctx.condition(value,p); for (const field of ['effects','backlash','on_success']) if (field in value) v.effects(value[field],p+'/'+field);}
  }
  const config = object(doc.rule_config);
  try {ruleConfig(config);} catch(error) {if (!(error instanceof RuleError || error instanceof TypeError)) throw error; ctx.issue('/rule_config','规则选项组合待完善或不合法');}
  need(Object.keys(config).every(k => Object.hasOwn(DEFAULTS,k)),'/rule_config','存在未知规则选项');
  for (const [k,value] of Object.entries(config)) {
    const fallback = DEFAULTS[k as keyof typeof DEFAULTS];
    if (typeof fallback === 'boolean') need(typeof value === 'boolean','/rule_config/'+k,'规则开关须为布尔值');
    else if (k === 'attribute_budget') need(value === null || integer(value,MIN_ATTRIBUTE_BUDGET,MAX_ATTRIBUTE_BUDGET),'/rule_config/'+k,`调查员属性点数须为 ${MIN_ATTRIBUTE_BUDGET}–${MAX_ATTRIBUTE_BUDGET} 的整数`);
    else if (k === 'skill_cap') need(value === null || integer(value,1,10000),'/rule_config/'+k,'技能上限须为 1–10000');
    else need(typeof value === 'string','/rule_config/'+k,'规则枚举须为文本');
  }
  return startMinute;
}
