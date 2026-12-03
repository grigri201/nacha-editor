/** Shared draft-validation state. Incomplete values produce issues; invalid identities/references throw. */
import { object,list,text,equal,type JsonObject } from '../../packages/contracts/json-data.js';
import { JsonFloat,type JsonValue } from '../../packages/contracts/codec.js';
import * as contracts from '../../packages/contracts/contracts.js';
import { truth } from '../../packages/contracts/values.js';
import { COLLECTIONS,Invalid,need,compatibleDocument,copy,walk,type Collection } from './document.js';
import type { Reference,Issue } from './store.js';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const HEALTH_FIELDS:Record<string,readonly string[]> = {death_state:['alive','dead'],consciousness:['conscious','unconscious'],dying_state:['none','dying','stable']};
export const ATTRIBUTES = new Set(['str','con','siz','dex','app','int','pow','edu']);
export const integer = (v:unknown,min:number,max = Number.MAX_SAFE_INTEGER):v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
export const get = (r:JsonObject,k:string,f:JsonValue):JsonValue => k in r ? r[k]! : f;
interface Entry {collection:Collection;row:JsonObject;path:string}
const keyId = (collection:Collection,key:string) => collection+'/'+key;
const validText = (v:unknown,limit:number) => typeof v === 'string' && [...v].length <= limit;
export class ValidationContext {
  readonly doc:JsonObject;
  readonly index = new Map<string,Entry>();
  readonly keys = new Map<string,string>();
  readonly refs:Reference[] = [];
  readonly issues:Issue[] = [];
  constructor(input:unknown,readonly previous?:JsonObject) {
    need(contracts.isObject(input),'/','文档必须是对象');
    const doc = this.doc = compatibleDocument(input as JsonObject,previous);
    need(doc.format_version === 1 && doc.rule_id === 'rule-coc7','/','格式版本或规则标识不正确'); need(typeof doc.id === 'string' && UUID.test(doc.id),'/id','模组 ID 不合法');
    const allowed = new Set<string>([...COLLECTIONS,'id','format_version','rule_id','title','summary','opening','start','rule_config','rule_catalog']); need(Object.keys(doc).every(k => allowed.has(k)),'/','未知模组字段');
    for (const field of ['title','summary','opening']) need(validText(doc[field],8000),'/'+field,'文本须为 0–8000 字符');
    need(contracts.isObject(doc.start) && contracts.isObject(doc.rule_config),'/','起始配置与规则设置须为对象');
    for (const collection of COLLECTIONS) {
      const rows = doc[collection]; need(Array.isArray(rows) && rows.length <= 10000,'/'+collection,'记录集合须为数组，最多 10000 条'); const local = new Set();
      for (const [i,value] of rows.entries()) {
        const p = '/'+collection+'/'+i; need(contracts.isObject(value) && typeof value.id === 'string' && UUID.test(value.id),p,'记录 ID 不合法');
        const row = value as JsonObject,id = text(row.id); need(!this.index.has(id),p,'记录 ID 重复'); this.index.set(id,{collection,row,path:p});
        if ('key' in row) {const k = row.key; need(typeof k === 'string' && /^[a-zA-Z0-9_:-]{1,100}$/.test(k) && k !== '__module' && !local.has(k),p+'/key','稳定 key 重复、保留或不合法'); local.add(k); this.keys.set(keyId(collection,k),id);}
      }
    }
    const old = new Map(COLLECTIONS.flatMap(c => list(previous?.[c] ?? []).map(object).map(r => [text(r.id),{collection:c,row:r}] as const)));
    for (const [id,{collection,row,path:p}] of this.index) {
      const prior = old.get(id); if (prior) {need(prior.collection === collection,p,'既有记录不可变更业务集合'); for (const k of collection === 'entities' ? ['key','kind'] : ['key']) if (k in prior.row) need(equal(row[k] ?? null,prior.row[k]),p+'/'+k,'既有身份/类型不可变；名称可编辑');}
      if (collection === 'entities') need(['location','actor','item','object','container'].includes(String(row.kind)),p+'/kind','只支持五类实体');
      if ('nickname' in row) {need(collection === 'entities' && row.kind === 'actor',p+'/nickname','绰号仅适用于角色'); need(validText(row.nickname,8000),p+'/nickname','绰号须为 0–8000 字符');}
      if ('editor_positions' in row) {
        const positions = row.editor_positions; need(['entities','annotations'].includes(collection) && contracts.isObject(positions) && Object.keys(positions).length <= 10000,p+'/editor_positions','画布坐标须为实体或批注的布局对象');
        for (const [scope,point] of Object.entries(positions)) {need(scope === 'overview' || UUID.test(scope),p+'/editor_positions','画布须为 overview 或地点 UUID'); need(contracts.isObject(point) && Object.keys(point).length === 2 && 'x' in point && 'y' in point && Object.values(point).every(v => (typeof v === 'number' || v instanceof JsonFloat) && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= 1000000),p+'/editor_positions/'+scope,'坐标须为有限数值且绝对值不超过 1000000');}
      }
      for (const field of ['name','title','body','description','fallback','truth','public_body','note','match_note']) if (field in row) {const limit = ['notes','annotations','assets'].includes(collection) && ['body','note'].includes(field) ? 128000 : 8000; need(validText(row[field],limit),p+'/'+field,'文本字段须为 0–'+limit+' 字符');}
    }
  }
  issue(path:string,message:string,code?:string):void {this.issues.push(code ? {path,message,code} : {path,message});}
  moduleTime(value:unknown,p:string):number|null {
    if (value == null) {this.issue(p,'模组时间待设置'); return null;}
    need(contracts.isObject(value) && Object.keys(value).every(k => ['day','minute_of_day'].includes(k)),p,'时间须为 day 与 minute_of_day 对象');
    for (const k of ['day','minute_of_day']) {if (!(k in value)) {this.issue(p+'/'+k,'时间待填写'); continue;} need(integer(value[k],k === 'day' ? 1 : 0,k === 'day' ? Math.floor(Number.MAX_SAFE_INTEGER/1440) : 1439),p+'/'+k,'天数须为正整数，时分须为一天内的整数分钟，且可精确表示');}
    return 'day' in value && 'minute_of_day' in value ? (Number(value.day)-1)*1440+Number(value.minute_of_day) : null;
  }
  ref(value:unknown,p:string,collections?:ReadonlySet<Collection>,kinds?:ReadonlySet<string>,required = false):void {
    if (value == null || value === '') {if (required) this.issue(p,'待选择引用'); return;}
    need(typeof value === 'string' && this.index.has(value),p,'引用不存在或不属于当前模组'); const entry = this.index.get(value)!;
    need(!collections || collections.has(entry.collection),p,'引用类型错误'); need(!kinds || kinds.has(text(entry.row.kind)),p,'对象类型不符合要求'); this.refs.push({target:value,path:p});
  }
  actor(value:unknown,p:string):void {if (value !== 'self') this.ref(value,p,new Set(['entities']),new Set(['actor']));}
  condition(value:unknown,p:string):void {
    if (value == null) {this.issue(p,'条件待完善'); return;}
    const required:Record<string,string[]> = {always:[],all:['items'],any:['items'],not:['item'],at:['location'],state:['entity','key','value'],knows:['information'],has:['item'],resource:['resource'],check:[],actor_status:['key','value'],combat_active:[],combat_turn:[],combat_round:[],weapon:['item'],effect_active:['code'],chase_active:[],chase_at:['location'],chase_turn:[],time:[],source_item:['location','item'],exists:['entity'],phase:['phase','status']};
    const shape = (v:unknown,path:string,depth = 0):JsonObject => {
      need(contracts.isObject(v) && typeof v.predicate === 'string' && Object.hasOwn(required,v.predicate) && depth <= 8,path,'条件类型或嵌套深度不合法'); const n = copy(v as JsonObject);
      for (const field of required[v.predicate]!) if (!(field in n)) {this.issue(path+'/'+field,'条件参数待完善'); n[field] = field === 'status' && v.predicate === 'phase' ? 'current' : field === 'items' ? [{predicate:'always'}] : field === 'item' && v.predicate === 'not' ? {predicate:'always'} : '';}
      if (['all','any'].includes(v.predicate) && Array.isArray(n.items)) n.items = n.items.map((child,i) => shape(child,path+'/items/'+i,depth+1));
      if (v.predicate === 'not') n.item = shape(n.item,path+'/item',depth+1); return n;
    };
    try {contracts.condition(shape(value,p));} catch(error) {if (error instanceof Invalid) throw error; throw new Invalid(p,'条件不合法：'+String(error instanceof Error ? error.message : error));}
    for (const [pp,raw] of walk(value as JsonValue,p)) {
      if (!contracts.isObject(raw) || !('predicate' in raw)) continue; const v = raw as JsonObject;
      for (const k of ['entity','holder','item','location','actor']) {const x = v[k]; if (typeof x === 'string' && x !== 'self') this.ref(x,pp+'/'+k,new Set(['entities']),k === 'location' ? new Set(['location']) : k === 'actor' ? new Set(['actor']) : undefined);}
      if (!['always','all','any','not'].includes(text(v.predicate)) && ['entity','location','information','resource','key','code'].some(k => k in v && v[k] === '')) this.issue(pp,'条件参数待完善');
      if (v.predicate === 'knows') this.ref(v.information,pp+'/information',new Set(['information']),undefined,true);
      if (v.predicate === 'phase') this.ref(v.phase,pp+'/phase',new Set(['phases']),undefined,true);
      if (v.predicate === 'actor_status' && typeof v.key === 'string' && Object.hasOwn(HEALTH_FIELDS,v.key)) {if (v.value == null || v.value === '') this.issue(pp+'/value','健康状态待选择'); else need(HEALTH_FIELDS[v.key]!.includes(text(v.value)),pp+'/value','健康状态值不合法'); if ('actor' in v && v.actor !== 'self') this.ref(v.actor,pp+'/actor',new Set(['entities']),new Set(['actor']),true);}
      if (v.predicate === 'state' && typeof v.entity === 'string' && this.index.has(v.entity)) {const states = list(this.index.get(v.entity)!.row.states ?? []).map(object),state = states.find(s => s.key === v.key); if (!truth(v.key) || v.value == null || v.value === '') this.issue(pp,'状态条件待选择键与值'); else need(state && list(state.values ?? []).some(x => equal(x,v.value)),pp,'状态键或值未在对象中定义');}
    }
  }
  text(value:unknown,p:string):void {
    let variables:string[]; try {variables = contracts.template(value);} catch(error) {throw new Invalid(p,'正文不合法：'+String(error instanceof Error ? error.message : error));}
    for (const variable of variables) if (variable.startsWith('content:')) {const key = variable.slice(8),target = this.keys.get(keyId('information',key)) ?? (this.index.has(key) ? key : undefined); need(target,p,'正文 content 变量引用不存在'); this.ref(target,p,new Set(['information']));}
  }
}
