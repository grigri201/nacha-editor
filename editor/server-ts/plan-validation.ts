import { object,type JsonObject } from '../../packages/contracts/json-data.js';
import { encode,type JsonValue } from '../../packages/contracts/codec.js';
import { isObject } from '../../packages/contracts/contracts.js';
import { truth } from '../../packages/contracts/values.js';
import { need } from './document.js';
import { get } from './validation-context.js';
import { EffectValidation } from './effect-validation.js';
import { validateCheck } from './check-validation.js';
/** Python json.dumps default uses ASCII escapes and a space after each structural separator. */
export function draftPlanBytes(value:JsonValue):number {
  const json = encode(value,false).replace(/[\u007f-\uffff]/g,c => '\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  let quoted = false,escaped = false,size = json.length;
  for (const c of json) {if (escaped) {escaped = false; continue;} if (quoted && c === '\\') {escaped = true; continue;} if (c === '"') quoted = !quoted; else if (!quoted && (c === ',' || c === ':')) size++;}
  return size;
}
export class PlanValidation extends EffectValidation {
  node(value:unknown,p:string):void {
    need(isObject(value),p,'步骤须为对象'); const n = value as JsonObject,ctx = this.ctx;
    if ('check_ref' in n) {need(Object.keys(n).every(k => ['key','label','check_ref'].includes(k)),p,'引用检定的步骤不能另存检定或正文副本'); ctx.ref(n.check_ref,p+'/check_ref',new Set(['checks']),undefined,true); return;}
    need(Object.keys(n).every(k => ['key','label','conditions','check','decision','branches','mechanism'].includes(k)),p,'步骤字段不合法'); need(!('check' in n && 'decision' in n),p,'检定与玩家选择互斥');
    if ('label' in n) need(typeof n.label === 'string' && [...n.label].length <= 200,p+'/label','步骤标题最多 200 字');
    if ('conditions' in n) ctx.condition(n.conditions,p+'/conditions');
    let required = new Set(['automatic']);
    if ('check' in n) {validateCheck(ctx,n.check,p+'/check',this.skills); required = new Set(['success','failure','fumble']); if (truth(object(n.check).push)) required.add('push_failure');}
    if ('decision' in n) {
      const d = n.decision; need(isObject(d) && Object.keys(d).every(k => ['prompt','choices'].includes(k)),p+'/decision','选择结构不合法'); ctx.text(get(d as JsonObject,'prompt',''),p+'/decision/prompt');
      const choices = get(d as JsonObject,'choices',[]); need(Array.isArray(choices) && choices.length <= 12,p+'/decision','最多 12 项选择'); if (!choices.length) ctx.issue(p+'/decision','待添加选择');
      const keys = choices.map(c => isObject(c) ? c.key : undefined); need(keys.every(k => typeof k === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(k)) && new Set(keys).size === keys.length,p+'/decision','选择 key 不合法或重复'); required = new Set(keys as string[]);
    }
    const branches = get(n,'branches',{}); need(isObject(branches) && Object.keys(branches).length <= 16,p+'/branches','分支最多 16 个');
    for (const k of required) if (!(k in branches)) ctx.issue(p+'/branches/'+k,'待补充分支');
    for (const [k,value] of Object.entries(branches)) {
      const bp = p+'/branches/'+k; need(isObject(value) && Object.keys(value).every(k => ['text','text_ref','effects'].includes(k)),bp,'分支字段不合法'); const b = value as JsonObject;
      ctx.text(get(b,'text',''),bp+'/text'); if (truth(b.text_ref)) ctx.ref(b.text_ref,bp+'/text_ref',new Set(['texts'])); this.effects(get(b,'effects',[]),bp+'/effects');
    }
  }
  plan(value:unknown,p:string):void {
    need(isObject(value) && Object.keys(value).every(k => ['format_version','steps','display'].includes(k)) && value.format_version === 1,p,'计划格式不合法');
    const plan = value as JsonObject,steps = get(plan,'steps',[]); need(Array.isArray(steps) && steps.length <= 16 && draftPlanBytes(plan) <= 128*1024,p,'计划最多 16 步 / 128 KiB');
    if (!steps.length) this.ctx.issue(p,'待添加步骤'); const seen = new Set();
    for (const [i,n] of steps.entries()) {const key = isObject(n) ? n.key : undefined; need(typeof key === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(key) && !seen.has(key),p,'步骤 key 不合法或重复'); seen.add(key); this.node(n,p+'/steps/'+i);}
  }
}
