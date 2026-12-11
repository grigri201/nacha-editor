import { object,list,text,type JsonObject } from '../../packages/contracts/json-data.js';
import { isObject } from '../../packages/contracts/contracts.js';
import { truth } from '../../packages/contracts/values.js';
import { COLLECTIONS,Invalid,need,type Collection } from './document.js';
import { get,integer,UUID,ATTRIBUTES } from './validation-context.js';
import type { PlanValidation } from './plan-validation.js';
import {validActionTiming} from '../shared/action-timing.js';
import {isMovementAction,isValidHotspotValue,singleVisibilityLocation} from '../shared/action-hotspots.js';
/** Remaining business collections; structural indexing is performed before this pass. */
export function validateRecord(v:PlanValidation,c:Collection,r:JsonObject,p:string,dialoguePairs:Set<string>):void {
  const ctx = v.ctx,doc = ctx.doc;
  if (c === 'keywords' || c === 'answers') {
    ctx.ref(r.actor,p+'/actor',new Set(['entities']),new Set(['actor','item','object','container']),true); need(truth(r.actor),p,'对话必须归属本地对象'); ctx.condition(get(r,'conditions',{predicate:'always'}),p+'/conditions'); if (c === 'answers') v.effects(get(r,'effects',[]),p+'/effects');
  } else if (c === 'dialogue_links') {
    ctx.ref(r.keyword,p+'/keyword',new Set(['keywords']),undefined,true); ctx.ref(r.answer,p+'/answer',new Set(['answers']),undefined,true);
    const keyword = ctx.index.get(String(r.keyword)),answer = ctx.index.get(String(r.answer)); need(keyword && answer,p,'关联两端必填'); need(keyword.row.actor === answer.row.actor,p,'对话不能跨对象共享');
    const pair = JSON.stringify([r.keyword,r.answer]); need(!dialoguePairs.has(pair),p,'关键字—回答关联重复'); dialoguePairs.add(pair);
  } else if (c === 'checks') {
    const src = get(r,'source',{}); need(isObject(src) && ['item','answer'].includes(String(src.type)),p+'/source','检定来源不合法');
    if (src.type === 'answer') {ctx.ref(src.answer,p+'/source/answer',new Set(['answers']),undefined,true); need(truth(src.answer),p,'回答来源必填');}
    else {
      ctx.ref(src.location,p+'/source/location',new Set(['entities']),new Set(['location']),true); ctx.ref(src.item,p+'/source/item',new Set(['entities']),new Set(['item']),true);
      const placed = list(doc.placements).map(object).some(x => x.location === src.location && x.entity === src.item) || list(doc.entities).map(object).some(x => object(get(x,'initial',{})).location === src.location && x.id === src.item);
      need(placed,p+'/source','检定须绑定已有的具体地点—物品关联');
    }
    need(['observe','interact','acquire','answer'].includes(String(r.trigger)),p+'/trigger','触发动作不合法'); need((r.trigger === 'answer') === (src.type === 'answer'),p+'/trigger','触发动作不符合来源');
    const retry = get(r,'retry',{enabled:false,extra:0}); need(isObject(retry) && typeof retry.enabled === 'boolean' && (retry.extra == null || integer(retry.extra,0)),p+'/retry','重试次数须为非负整数或 null（不限）');
    const node = get(r,'node',{}); v.node(node,p+'/node'); need('check' in object(node),p+'/node','检定记录必须包含检定配置');
  } else if (c === 'actions' || c === 'events') {
    if (c === 'actions') {
      need(validActionTiming(r),p,'行动及孤注一掷耗时须为非负整数分钟');
      if (truth(r.subject)) ctx.ref(r.subject,p+'/subject',new Set(['entities']));
      ctx.condition(get(r,'visibility',{predicate:'always'}),p+'/visibility');
      ctx.condition(get(r,'conditions',{predicate:'always'}),p+'/conditions');
      if ('hotspot' in r && r.hotspot !== null) {
        if (!isValidHotspotValue(r.hotspot)) {
          throw new Invalid(p+'/hotspot','行动热区 hotspot 须为仅包含 x、y（0–100 有限数字）的对象或 null',422,'ACTION_HOTSPOT');
        }
        const checks = new Map(list(doc.checks).map(object).map(row => [text(row.id),row]));
        if (isMovementAction(r,checks)) {
          ctx.issue(p+'/hotspot','移动类行动（含 move 或 world.relocate）不能设置背景图热区 hotspot','ACTION_HOTSPOT');
        }
        if (!singleVisibilityLocation(get(r,'visibility',{predicate:'always'}))) {
          ctx.issue(p+'/hotspot','设置背景图热区 hotspot 的行动，其可见条件 visibility 须限定在唯一对应地点','ACTION_HOTSPOT');
        }
      }
    }
    else {ctx.condition(get(r,'trigger',{predicate:'always'}),p+'/trigger'); need(['once','repeat'].includes(String(get(r,'repeat','once'))),p+'/repeat','事件重复策略不合法');}
    v.plan(get(r,'plan',{format_version:1,steps:[]}),p+'/plan');
  } else if (c === 'information') {
    const fields = 'truth_fields' in r ? r.truth_fields : ['truth'];
    need(Array.isArray(fields) && fields.every(f=>f==='text'||f==='truth') && new Set(fields).size===fields.length,p+'/truth_fields','真相字段可选 text、truth，各限一次');
    if (!truth(r.text)) ctx.issue(p+'/text','公开正文待关联'); else ctx.ref(r.text,p+'/text',new Set(['texts']));
  }
  else if (c === 'routes') {need(isObject(get(r,'method',{})),p+'/method','发现方式须使用结构化对象'); ctx.ref(r.information,p+'/information',new Set(['information']),undefined,true); ctx.condition(get(r,'conditions',{predicate:'always'}),p+'/conditions');}
  else if (c === 'endings') {for (const k of ['description_ref','epilogue_ref']) ctx.ref(r[k],p+'/'+k,new Set(['texts']),undefined,true); for (const [i,cond] of list(get(r,'conditions',[])).map(object).entries()) ctx.condition(cond.condition,p+'/conditions/'+i+'/condition'); if (!truth(r.conditions)) ctx.issue(p+'/conditions','结局条件待完善');}
  else if (c === 'annotations') {
    ctx.ref(r.location,p+'/location',new Set(['entities']),new Set(['location']),true); need(['note','group','line'].includes(String(r.type)),p,'批注类型不合法'); if (r.type === 'line' && (!truth(r.from) || !truth(r.to))) ctx.issue(p,'说明线端点待完善');
    for (const k of ['from','to']) if (truth(r[k])) ctx.ref(r[k],p+'/'+k,new Set(['entities','annotations'])); for (const item of list(get(r,'members',[]))) {ctx.ref(item,p+'/members',new Set(['entities','annotations'])); need(item !== r.id,p,'分组不能包含自身');}
  } else if (c === 'sources') {
    ctx.ref(r.target,p+'/target',new Set(COLLECTIONS.filter(c => c !== 'sources' && c !== 'assets')),undefined,true); ctx.ref(r.asset,p+'/asset',new Set(['assets']),undefined,true); need(truth(r.target) && truth(r.asset),p,'来源两端必填'); if (r.page != null) need(integer(r.page,1),p+'/page','页码从 1 开始');
  } else if (c === 'assets') need(typeof r.file_id === 'string' && UUID.test(r.file_id),p,'受管文件 ID 不合法');
  else if (c === 'investigators') {
    const card = object(get(r,'card',{})),attrs = object(get(card,'attributes',{})); if ('age' in card) need(integer(card.age,15,89),p+'/card/age','年龄须为 15–89');
    for (const [k,value] of Object.entries(attrs)) need(ATTRIBUTES.has(k) && integer(value,1,99),p+'/card/attributes','调查员属性须为 1–99 整数');
    const budget = object(doc.rule_config ?? {}).attribute_budget;
    if (typeof budget === 'number') {
      const total = Object.values(attrs).reduce<number>((sum, value) => sum + Number(value), 0);
      need(total <= budget,p+'/card/attributes',`预设调查员八项属性合计 ${total} 点，上限为 ${budget} 点`);
    }
    for (const [k,value] of Object.entries(object(get(card,'skills',{})))) need(v.skills.has(k) && integer(value,0,99),p+'/card/skills','调查员技能须为 0–99');
    need([...text(get(card,'background',''))].length <= 4000,p+'/card/background','背景最多 4000 字'); if (!('age' in card)) ctx.issue(p+'/card/age','年龄待填写');
    if (integer(attrs.con,1,99) && integer(attrs.siz,1,99) && attrs.con+attrs.siz < 10) ctx.issue(p+'/card/attributes','体质与体型合计至少 10'); if (Number(get(attrs,'pow',5)) < 5) ctx.issue(p+'/card/attributes/pow','调查员意志至少 5');
    if (Object.keys(attrs).length !== ATTRIBUTES.size || !Object.keys(attrs).every(k => ATTRIBUTES.has(k))) ctx.issue(p+'/card/attributes','八项属性待完善');
    for (const item of list(get(r,'items',[]))) ctx.ref(item,p+'/items',new Set(['entities']),new Set(['item'])); if (truth(r.location)) ctx.ref(r.location,p+'/location',new Set(['entities']),new Set(['location']));
  }
}
