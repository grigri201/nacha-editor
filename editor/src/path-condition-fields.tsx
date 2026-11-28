import {Plus,Trash} from '@phosphor-icons/react';
import {Button,Field,IconButton,Input,Select} from './controls';
import {useEditor} from './context';
import {equalDraft} from './draft-json';
import {always,type Row} from './model';
import {options} from './encounter-outcomes';
import {ranks,resources,statusFields,statusValues,valueText,type Fields} from './storyboard-path-details';

const predicates:Record<string,string> = {
  always:'无条件',state:'对象状态',has:'持有物品',knows:'已知线索',at:'角色所在地点',time:'世界时间',phase:'故事幕',
  all:'全部满足',any:'任一满足',not:'取反',exists:'对象存在',source_item:'地点可接触物品',resource:'角色资源',
  check:'检定结果',actor_status:'角色健康状态',effect_active:'规则效果',combat_active:'战斗进行中',
  combat_turn:'战斗行动者',combat_round:'战斗回合',chase_active:'参与追逐',chase_turn:'追逐行动者',chase_at:'追逐位置',weapon:'武器状态',
};
const healthValues:Record<string,(number|string)[]> = {
  consciousness:['conscious','unconscious'],major_wound:[0,1],dying_state:['none','dying','stable'],death_state:['alive','dead'],
  insanity_type:['none','temporary','indefinite','permanent'],bout_state:['none','active','latent'],
};
type Choices = [string,string][];

export function conditionDepth(rule:Fields):number {
  if(rule.predicate==='not') return 1+conditionDepth(rule.item ?? always());
  if(rule.predicate==='all'||rule.predicate==='any') return 1+Math.max(0,...(rule.items ?? []).map(conditionDepth));
  return 0;
}

export function StateValueField({label,values,value,onChange}:{label:string;values:unknown[];value:unknown;onChange:(v:unknown)=>void}) {
  const index = values.findIndex(v=>equalDraft(v,value));
  return <Field label={label}><Select required value={index<0?'':String(index)} options={values.map((v,i)=>[String(i),valueText(v)])}
    empty={index<0?'请选择':false} onChange={i=>onChange(values[Number(i)])}/></Field>;
}

export function PathConditionFields({rule,path,onChange,depth=0}:{
  rule:Fields;path:Row;onChange:(rule:Fields)=>void;depth?:number;
}) {
  const {d} = useEditor(), kind=rule.predicate;
  const actors:Choices=[['self','调查员'],...options(d.entities.filter(e=>e.kind==='actor'))];
  const locations=options(d.entities.filter(e=>e.kind==='location')), items=options(d.entities.filter(e=>e.kind==='item'));
  const stateful=d.entities.filter(e=>e.states?.some((s:Fields)=>s.key && s.values?.length));
  const defaultEntity=[path.from,path.to].map(id=>stateful.find(e=>e.id===id)).find(Boolean) ?? stateful[0];
  const stateEntity=stateful.find(e=>e.id===rule.entity);
  const stateKeys=(entity?:Row):Fields[]=>entity?.states?.filter((s:Fields)=>s.key && s.values?.length) ?? [];
  const currentState=stateKeys(stateEntity).find(s=>s.key===rule.key);
  function stateRule(entity?:Row,state=stateKeys(entity)[0]) {
    return {predicate:'state',entity:entity?.id ?? '',key:state?.key ?? '',value:state?.values[0]};
  }
  function changeKind(predicate:string) {
    const firstItem=items[0]?.[0] ?? '';
    switch (predicate) {
      case 'all': case 'any':
        return onChange({predicate,items:['all','any'].includes(kind)?rule.items:[rule]});
      case 'not': return onChange({predicate,item:rule});
      case 'state': return onChange(stateRule(defaultEntity));
      case 'at': case 'chase_at': return onChange({predicate,location:path.from});
      case 'exists': return onChange({predicate,entity:path.from});
      case 'has': case 'weapon': return onChange({predicate,item:firstItem});
      case 'source_item': return onChange({predicate,item:firstItem,location:path.from});
      case 'knows': return onChange({predicate,information:d.information[0]?.id ?? ''});
      case 'phase': return onChange({predicate,phase:d.phases[0]?.id ?? '',status:'current'});
      case 'resource': return onChange({predicate,resource:'hp'});
      case 'actor_status': return onChange({predicate,key:'consciousness',value:'conscious'});
      case 'effect_active': return onChange({predicate,code:''});
      default: return onChange({predicate});
    }
  }
  function set(key:string,value:unknown) {
    const next={...rule,[key]:value};
    if (value===undefined) delete next[key];
    onChange(next);
  }
  function choose(label:string,key:string,choices:Choices,fallback='',empty:string|false='请选择') {
    const selected=rule[key] ?? fallback;
    const available=selected&&!choices.some(([id])=>id===selected)
      ? [...choices,[selected,selected==='self'?'调查员':d.entities.find(e=>e.id===selected)?.name || selected] as [string,string]] : choices;
    return <Field label={label}><Select required value={selected} options={available} empty={empty}
      onChange={v=>set(key,v)}/></Field>;
  }
  function number(label:string,key:string,fallback?:number,min=-1) {
    return <Field label={label}><Input type="number" step={1} min={min} max={10**12} value={rule[key] ?? fallback ?? ''}
      onChange={v=>set(key,v===''?undefined:Number(v))}/></Field>;
  }
  function flag(label:string,key:string,optional=false) {
    const absent=rule[key]===undefined;
    return <Field label={label}><Select value={absent?(optional?'':'true'):String(rule[key])}
      empty={optional?'不限':false} options={[[ 'true','是'],['false','否']]} onChange={v=>set(key,v===''?undefined:v==='true')}/></Field>;
  }
  const grouped=kind==='all'||kind==='any';
  const children:Fields[]=rule.items ?? [];
  const replaceChild=(index:number,v:Fields)=>set('items',children.map((existing,i)=>i===index?v:existing));
  const canWrap=depth+conditionDepth(rule)<8;
  // Movement evaluates a world condition without a roll result. Keep older result predicates editable.
  const choices=Object.entries(predicates).filter(([p])=>(p!=='check'||kind==='check')
    && (canWrap||!['all','any','not'].includes(p)||grouped&&p!=='not'));
  if(kind && !choices.some(([p])=>p===kind))choices.push([kind,kind==='never'?'始终不满足':kind]);
  return <div className="sb-condition-fields">
    <Field label="条件类型"><Select required value={kind} options={choices} empty={kind?false:'请选择'} onChange={changeKind}/></Field>
    {grouped && <>{children.map((item,i)=><fieldset className="sb-condition-child" key={i}>
      <legend>条件 {i+1}</legend>
      <PathConditionFields rule={item} path={path} depth={depth+1} onChange={v=>replaceChild(i,v)}/>
      <IconButton icon={Trash} label={'移除条件 '+(i+1)} disabled={children.length<=1} onClick={()=>set('items',children.filter((_,k)=>k!==i))}/>
    </fieldset>)}<Button icon={Plus} disabled={children.length>=32} onClick={()=>set('items',[...children,always()])}>添加条件</Button></>}
    {kind==='not' && <fieldset className="sb-condition-child"><legend>取反的条件</legend>
      <PathConditionFields rule={rule.item ?? always()} path={path} depth={depth+1} onChange={v=>set('item',v)}/></fieldset>}
    {kind==='state' && <>
      <Field label="状态对象"><Select required value={rule.entity} options={options(stateful)} onChange={id=>onChange(stateRule(stateful.find(e=>e.id===id)))}/></Field>
      <Field label="状态字段"><Select required value={rule.key} options={stateKeys(stateEntity).map(s=>[s.key,s.name || s.label || s.key])}
        onChange={key=>onChange(stateRule(stateEntity,stateKeys(stateEntity).find(s=>s.key===key)))}/></Field>
      <StateValueField label="要求的状态值" value={rule.value} values={currentState?.values ?? []} onChange={v=>set('value',v)}/>
      {!stateful.length && <small>当前模组还没有定义对象状态。</small>}
    </>}
    {['at','resource','actor_status','effect_active','combat_turn','chase_active','chase_at','chase_turn'].includes(kind) && choose('条件角色','actor',actors,'self',false)}
    {['at','source_item','chase_at'].includes(kind) && choose('地点','location',locations)}
    {['has','source_item','weapon'].includes(kind) && choose('物品','item',items)}
    {kind==='has' && <>{choose('持有人','holder',[['self','调查员'],...options(d.entities)],'self',false)}{number('所需数量','quantity',1,1)}</>}
    {kind==='exists' && <>{choose('对象','entity',[['self','调查员'],...options(d.entities)])}{flag('需要存在','value')}</>}
    {kind==='knows' && choose('线索','information',options(d.information))}
    {kind==='phase' && <>{choose('故事幕','phase',options(d.phases))}{choose('幕状态','status',[['current','当前幕'],['completed','已完成']],'current',false)}</>}
    {kind==='resource' && <>{choose('资源','resource',Object.entries(resources))}{flag('低于上限','below_maximum',true)}</>}
    {['time','resource','combat_round','weapon'].includes(kind) && <div className="sb-rule-pair">{number(kind==='time'?'最早分钟':'最小值','minimum')}{number(kind==='time'?'最晚分钟':'最大值','maximum')}</div>}
    {kind==='check' && <><p>通行时没有可读取的掷骰结果。要通过检定开启通道，可在「状态变更方式」添加检定。</p>
      <Field label="联合检定分项标识"><Input value={rule.key} placeholder="留空使用整体结果" onChange={v=>set('key',v||undefined)}/></Field>
      <div className="sb-rule-pair">{(['minimum_rank','maximum_rank'] as const).map((k,i)=><Field label={i?'最高结果':'最低结果'} key={k}>
        <Select value={String(rule[k] ?? (i?4:1))} options={Object.entries(ranks).sort(([a],[b])=>Number(a)-Number(b))}
          empty={false} onChange={v=>set(k,Number(v))}/></Field>)}</div></>}
    {kind==='actor_status' && <><Field label="健康字段"><Select required value={rule.key} options={Object.entries(statusFields)}
      onChange={key=>onChange({...rule,key,value:healthValues[key][0]})}/></Field>
      <Field label="健康状态"><Select required value={String(rule.value ?? '')} options={(healthValues[rule.key] ?? []).map(v=>[String(v),statusValues[v] ?? (v===1?'是':'否')])}
        onChange={v=>set('value',rule.key==='major_wound'?Number(v):v)}/></Field></>}
    {kind==='effect_active' && <Field label="效果标识"><Input required value={rule.code} onChange={v=>set('code',v)}/></Field>}
    {['combat_active','chase_active','effect_active'].includes(kind) && flag('要求生效','value')}
    {kind==='weapon' && <><Field label="武器状态标识"><Input value={rule.status} placeholder="不限" onChange={v=>set('status',v||undefined)}/></Field>
      {flag('已就绪','ready',true)}{flag('未满载','below_capacity',true)}</>}
  </div>;
}
