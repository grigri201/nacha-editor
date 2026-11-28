/** Typed parameter metadata replaces runtime AST inspection. */
import { list,text,type JsonObject } from '../../packages/contracts/json-data.js';
import type { Parameter } from '../../packages/contracts/contracts.js';
export type { Parameter } from '../../packages/contracts/contracts.js';
import { isObject } from '../../packages/contracts/contracts.js';
import { truth } from '../../packages/contracts/values.js';
import { need } from './document.js';
import { get,integer,type ValidationContext } from './validation-context.js';
export interface MechanismMetadata {parameters:readonly Parameter[];source:string;line:number}
export interface ContractMetadata {skills:readonly {code:string}[];effects:Readonly<Record<string,readonly Parameter[]>>;mechanisms:Readonly<Record<string,MechanismMetadata>>}
const entityArgs = new Set(['actor','target','destination','source','entity','item','weapon','ammunition','patient','healer','holder','owner','vehicle','book','collision_target','from_node','to_node','group_actor','template','location']);
export class EffectValidation {
  readonly skills:ReadonlySet<string>;
  constructor(readonly ctx:ValidationContext,readonly catalog:ContractMetadata) {this.skills = new Set(catalog.skills.map(s => s.code));}
  arguments(value:unknown,spec:readonly Parameter[],p:string):void {
    need(isObject(value),p,'参数须为对象'); const args = value as JsonObject,allowed = new Set(spec.map(s => s.name)),extra = Object.keys(args).filter(k => !allowed.has(k)); need(!extra.length,p,'存在契约未允许的参数：'+extra.join(', '));
    for (const s of spec) {
      if (s.name in args && args[s.name] !== null && typeof s.default === 'boolean') need(typeof args[s.name] === 'boolean',p+'/'+s.name,'参数须为布尔值');
      if (s.required && (!(s.name in args) || args[s.name] == null || args[s.name] === '')) this.ctx.issue(p+'/'+s.name,'必需参数待填写');
    }
    for (const [k,v] of Object.entries(args)) {
      if (entityArgs.has(k) && typeof v === 'string' && v && v !== 'self') this.ctx.ref(v,p+'/'+k,new Set(['entities']));
      if (['actors','targets','path'].includes(k) && Array.isArray(v)) for (const [i,target] of v.entries()) if (typeof target === 'string' && target !== 'self') this.ctx.ref(target,p+'/'+k+'/'+i,new Set(['entities']));
      if (['eligibility','conditions'].includes(k) && isObject(v)) this.ctx.condition(v,p+'/'+k);
      if (['on_success','effects','backlash'].includes(k) && Array.isArray(v)) this.effects(v,p+'/'+k);
      if (k === 'route' && typeof v === 'string' && v) this.ctx.ref(v,p+'/'+k,new Set(['routes']));
      if (['skill','target_skill','perception'].includes(k) && typeof v === 'string' && v) need(this.skills.has(v),p+'/'+k,'未收录的技能');
      if (['quantity','minutes','hours','days','bonus','penalty','distance_mm'].includes(k) && v !== null) {need(integer(v,0),p+'/'+k,'须为非负整数'); if (['bonus','penalty'].includes(k)) need(v <= 2,p+'/'+k,'修正须为 0–2');}
    }
  }
  effects(value:unknown,p:string):void {
    need(Array.isArray(value) && value.length <= 32,p,'效果最多 32 条');
    for (const [i,raw] of value.entries()) {
      const ep = p+'/'+i; need(isObject(raw) && Object.keys(raw).every(k => ['op','args','when'].includes(k)) && typeof raw.op === 'string' && Object.hasOwn(this.catalog.effects,raw.op),ep,'未知效果操作或字段'); const e = raw as JsonObject;
      this.arguments(get(e,'args',{}),this.catalog.effects[text(e.op)]!,ep+'/args');
      if ('when' in e) this.ctx.condition(e.when,ep+'/when');
      if (e.op === 'mechanism') {
        const args = get(e,'args',{}) as JsonObject,code = args.code;
        if (!truth(code)) this.ctx.issue(ep+'/args/code','待选择机制');
        else {need(typeof code === 'string' && Object.hasOwn(this.catalog.mechanisms,code),ep,'未注册的通用机制'); this.arguments(get(args,'parameters',{}),this.catalog.mechanisms[code]!.parameters,ep+'/args/parameters');}
      }
    }
  }
}
