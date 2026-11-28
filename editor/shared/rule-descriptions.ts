import {recordName,rows,type Collection} from './authoring-queries.js';
import {encode,type JsonValue} from '../../packages/contracts/json-wire.js';

type Fields=Record<string,any>;
const collections:Collection[]=['entities','phases','information','answers','checks','texts','events'];
export const ranks:Record<string,string> = {'-1':'大失败',0:'失败',1:'常规成功',2:'困难成功',3:'极难成功',4:'大成功'};
export const resources:Record<string,string> = {hp:'生命值',mp:'魔法值',san:'理智值',luck:'幸运值'};
export const statusFields:Record<string,string> = {consciousness:'意识状态',major_wound:'重伤',dying_state:'濒死状态',death_state:'生死状态',insanity_type:'疯狂类型',bout_state:'疯狂发作状态'};
export const statusValues:Record<string,string> = {conscious:'清醒',unconscious:'昏迷',alive:'存活',dead:'死亡',dying:'濒死',stable:'稳定',none:'无',temporary:'临时疯狂',indefinite:'不定性疯狂',permanent:'永久疯狂',active:'发作中',latent:'潜伏'};
export const valueText = (value:unknown):string => {
  if (value === undefined || value === '') return '待填写';
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? '是' : '否';
  return encode(value as JsonValue,false,0,true);
};

export function ruleDescriptions(doc:Record<string,unknown>) {
  const records = new Map(collections.flatMap(key=>rows(doc,key)).map(r=>[r.id,r]));
  function name(id?:string) {
    if (id === 'self') return '调查员';
    const row = id && records.get(id);
    return row ? recordName(row,'未命名') : '待选对象';
  }
  function stateDefinition(rule:Fields):Fields|undefined {
    return records.get(rule.entity)?.states?.find((state:Fields)=>state.key===rule.key);
  }
  function stateName(rule:Fields) {
    const field = stateDefinition(rule);
    return name(rule.entity)+'的'+(field?.name || field?.label || rule.key || '待选状态');
  }
  function range(label:string,r:Fields) {
    const limits = [r.minimum != null && '≥ '+r.minimum,r.maximum != null && '≤ '+r.maximum].filter(Boolean);
    return label+(limits.length ? ' '+limits.join(' 且 ') : '已设定');
  }
  function condition(r?:Fields):string {
    if (!r?.predicate) return '条件待填写';
    const actor = name(r.actor ?? 'self');
    switch (r.predicate) {
      case 'always': return '无条件';
      case 'never': return '始终不满足';
      case 'all': case 'any': return r.items?.length
        ? '（'+r.items.map(condition).join(r.predicate==='all'?' 且 ':' 或 ')+'）' : '条件组待填写';
      case 'not': return '不满足（'+condition(r.item)+'）';
      case 'state': return stateName(r)+' = '+valueText(r.value);
      case 'has': return name(r.holder ?? 'self')+'持有'+name(r.item)+' × '+(r.quantity ?? 1);
      case 'at': return actor+'位于'+name(r.location);
      case 'source_item': return '在'+name(r.location)+'可接触'+name(r.item);
      case 'knows': return '已获知「'+name(r.information)+'」';
      case 'exists': return name(r.entity)+(r.value===false?'不存在':'存在');
      case 'phase': return '「'+name(r.phase)+'」'+(r.status==='completed'?'已完成':'为当前幕');
      case 'time': return range('世界时间（分钟）',r);
      case 'resource': return range(actor+'的'+(resources[r.resource] || r.resource || '资源'),r)
        +(r.below_maximum===undefined?'':r.below_maximum?'，低于上限':'，已达上限');
      case 'check': {
        const low = r.minimum_rank ?? 1, high = r.maximum_rank ?? 4;
        return '检定结果'+(r.key?'「'+r.key+'」':'')+'为'+(ranks[low] ?? low)+(low===high?'':'至'+(ranks[high] ?? high));
      }
      case 'actor_status': return actor+'的'+(statusFields[r.key] || r.key || '状态')+' = '+(statusValues[r.value] || valueText(r.value));
      case 'combat_active': return r.value===false?'战斗未进行':'战斗进行中';
      case 'chase_active': return actor+(r.value===false?'未参与追逐':'处于追逐中');
      case 'combat_round': return range('战斗回合',r);
      case 'combat_turn': case 'chase_turn': return '轮到'+actor+(r.predicate==='combat_turn'?'在战斗中行动':'在追逐中行动');
      case 'chase_at': return actor+'在追逐中位于'+name(r.location);
      case 'effect_active': return actor+'的效果「'+(r.code || '待填写')+'」'+(r.value===false?'未生效':'生效');
      case 'weapon': return [name(r.item),range('装填量',r),r.status,
        r.ready!=null && (r.ready?'已就绪':'未就绪'),
        r.below_capacity!=null && (r.below_capacity?'未满载':'已满载')].filter(Boolean).join(' · ');
      default: return valueText(r);
    }
  }
  return {records,name,condition,stateName,stateDefinition};
}
