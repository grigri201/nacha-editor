import { object,text,type JsonObject } from '../../packages/contracts/json-data.js';
import { isObject } from '../../packages/contracts/contracts.js';
import { truth } from '../../packages/contracts/values.js';
import { parseDice } from '../../packages/coc7/common.js';
import { Invalid,need } from './document.js';
import { ATTRIBUTES,integer,get,type ValidationContext } from './validation-context.js';
export function validateCheck(ctx:ValidationContext,value:unknown,p:string,skills:ReadonlySet<string>):void {
  need(isObject(value),p,'检定参数须为对象'); const spec = value as JsonObject;
  const allowed = new Set(['kind','target','skill','attribute','difficulty','bonus','penalty','values','requirement','push','luck','success_loss','failure_loss','fear_key']);
  need(Object.keys(spec).every(k => allowed.has(k)) && ['skill','attribute','san','luck','combined'].includes(String(spec.kind)),p,'检定类型或字段不合法');
  const kind = spec.kind;
  if ('target' in spec) ctx.actor(spec.target,p+'/target');
  for (const k of ['bonus','penalty']) need(integer(get(spec,k,0),0,2),p+'/'+k,'奖励骰/惩罚骰须为 0–2');
  need(['regular','hard','extreme','critical'].includes(String(get(spec,'difficulty','regular'))),p+'/difficulty','难度不合法');
  if (kind === 'san' || kind === 'luck') need(get(spec,'difficulty','regular') === 'regular' && !truth(spec.push) && !truth(spec.luck),p,'SAN/幸运检定不适用该难度、孤注一掷或幸运消耗');
  if (kind === 'skill' || kind === 'attribute') {const v = spec[kind]; if (!truth(v)) ctx.issue(p+'/'+kind,'待选择'+(kind === 'skill' ? '技能' : '属性')); else need(typeof v === 'string' && (kind === 'skill' ? skills : ATTRIBUTES).has(v),p+'/'+kind,'未收录的技能/属性');}
  if (kind === 'combined') {
    const values = get(spec,'values',{}); need(isObject(values) && Object.keys(values).length <= 8,p+'/values','联合检定最多 8 个值');
    if (!Object.keys(values).length) ctx.issue(p+'/values','联合检定需要 1–8 个值');
    for (const [key,v] of Object.entries(values)) {
      need(/^[a-zA-Z0-9_-]{1,64}$/.test(key) && isObject(v) && Object.keys(v).length === 1 && Object.keys(v).every(k => ['skill','attribute'].includes(k)),p+'/values','联合检定须使用命名的技能或属性引用');
      const field = Object.keys(v)[0]!,target = v[field]; if (!truth(target)) ctx.issue(p+'/values/'+key,'待选择技能或属性'); else need(typeof target === 'string' && (field === 'skill' ? skills : ATTRIBUTES).has(target),p+'/values/'+key,'联合检定引用未收录');
    }
    need(['all','any','individual'].includes(String(get(spec,'requirement','all'))),p+'/requirement','联合要求不合法');
  }
  if (kind === 'san') for (const k of ['success_loss','failure_loss']) {
    if (!truth(spec[k])) ctx.issue(p+'/'+k,'SAN 损失表达式待填写');
    else try {parseDice(text(spec[k]));} catch {throw new Invalid(p+'/'+k,'不合法的骰式');}
  }
  if (truth(spec.push)) {
    const push = spec.push; need(isObject(push) && Object.keys(push).every(k => ['risk','goal','situation','minutes'].includes(k)),p+'/push','孤注一掷字段不合法');
    for (const k of ['risk','goal','situation']) if (!truth(push[k])) ctx.issue(p+'/push/'+k,'孤注一掷说明待完善');
    if ('minutes' in push) need(integer(push.minutes,1),p+'/push/minutes','耗时须为正整数分钟'); else ctx.issue(p+'/push/minutes','耗时待填写');
  }
}
