import {Plus,Trash} from '@phosphor-icons/react';
import {Button,Field,IconButton,Input,Select} from './controls';
import {useEditor} from './context';
import {attrs,blankBranch} from './model';
import {options} from './encounter-outcomes';
import {difficulties,type Fields} from './storyboard-path-details';
import {parseDice} from '../../packages/coc7/common';

const kinds={skill:'技能检定',attribute:'属性检定',combined:'联合检定',san:'理智检定',luck:'幸运检定'};
const requirements={all:'全部成功',any:'任一成功',individual:'分别判定'};
const dice:[string,string][]=[['0','0'],['1','1'],['2','2']];

export function canGateAutomatic(node?:Fields) {
  return !!node && !node.check && !node.check_ref && !node.decision && !node.mechanism
    && Object.keys(node.branches ?? {}).length===1 && Object.hasOwn(node.branches,'automatic');
}

export function setNodeCheck(node:Fields,spec:Fields) {
  if (spec.kind==='san') {
    try { parseDice(spec.success_loss); parseDice(spec.failure_loss); }
    catch { throw Error('理智损失须填写点数或有效的骰式，例如 0 或 1D6。'); }
  }
  if (!node.check && !canGateAutomatic(node)) throw Error('这个步骤已变更，请重新打开检定。');
  if (!node.check) {
    node.branches={success:node.branches.automatic,failure:blankBranch(),fumble:blankBranch()};
  }
  node.check=spec;
  if (spec.push) (node.branches ??= {}).push_failure ??= blankBranch();
}

export function PathCheckFields({spec,onChange}:{spec:Fields;onChange:(value:Fields)=>void}) {
  const {d,catalog}=useEditor();
  const skills:[string,string][]=(catalog.skills ?? []).map((s:{code:string;name:string})=>[s.code,s.name || s.code]);
  const ratings=[{kind:'skill',label:'技能',choices:skills},{kind:'attribute',label:'属性',choices:Object.entries(attrs)}];
  const actors:[string,string][]=[['self','调查员'],...options(d.entities.filter(e=>e.kind==='actor'))];
  const special=spec.kind==='san'||spec.kind==='luck';
  const addRating=()=>skills.length?{skill:skills[0][0]}:{attribute:'dex'};
  function set(key:string,value:unknown) {
    const next={...spec,[key]:value};
    if (value===undefined) delete next[key];
    onChange(next);
  }
  function changeKind(kind:string) {
    const {skill,attribute,values,requirement,success_loss,failure_loss,fear_key,...next}=spec;
    next.kind=kind;
    if (kind==='san'||kind==='luck') {
      next.difficulty='regular';delete next.push;delete next.luck;
      if (kind==='san') Object.assign(next,{success_loss:'0',failure_loss:'1'});
    }
    if (kind==='skill') next.skill=skills[0]?.[0] ?? '';
    if (kind==='attribute') next.attribute='dex';
    if (kind==='combined') {
      next.values={value_1:skill?{skill}:attribute?{attribute}:addRating()};next.requirement='all';delete next.luck;
    }
    onChange(next);
  }
  function modifyPart(key:string,rating?:Fields) {
    const values={...spec.values};
    if(rating) values[key]=rating;else delete values[key];
    set('values',values);
  }
  const parts=Object.entries<Fields>(spec.values ?? {});
  return <div className="sb-check-fields">
    <Field label="检定类型"><Select value={spec.kind} options={Object.entries(kinds)} empty={false} onChange={changeKind}/></Field>
    <Field label="检定角色"><Select required value={spec.target ?? 'self'} options={actors} empty={false} onChange={v=>set('target',v)}/></Field>
    {spec.kind==='skill' && <Field label="检定技能"><Select required value={spec.skill} options={skills} onChange={v=>set('skill',v)}/></Field>}
    {spec.kind==='attribute' && <Field label="检定属性"><Select required value={spec.attribute} options={Object.entries(attrs)} onChange={v=>set('attribute',v)}/></Field>}
    {spec.kind==='combined' && <>
      <Field label="联合要求"><Select value={spec.requirement ?? 'all'} empty={false} options={Object.entries(requirements)} onChange={v=>set('requirement',v)}/></Field>
      {parts.map(([key,rating])=><div className="sb-check-part" key={key}><Field label={'检定分项 '+key}>
        <select required value={Object.hasOwn(rating,'skill')?'skill:'+rating.skill:'attribute:'+rating.attribute} onChange={e=>{
          const choice=e.target.value,split=choice.indexOf(':');
          if(split>=0)modifyPart(key,{[choice.slice(0,split)]:choice.slice(split+1)});
        }}><option value="">请选择</option>{ratings.map(({label,kind,choices})=>
          <optgroup key={kind} label={label}>{choices.map(([value,name])=><option key={value} value={kind+':'+value}>{name}</option>)}</optgroup>)}</select>
      </Field><IconButton icon={Trash} label={'移除分项 '+key} disabled={parts.length<=1} onClick={()=>modifyPart(key)}/></div>)}
      <Button icon={Plus} disabled={parts.length>=8} onClick={()=>{
        let i=1;while(Object.hasOwn(spec.values ?? {},'value_'+i))i++;
        modifyPart('value_'+i,addRating());
      }}>添加检定分项</Button>
    </>}
    {spec.kind==='san' && <><div className="sb-rule-pair">{(['success_loss','failure_loss'] as const).map((k,i)=>
      <Field key={k} label={i?'失败理智损失':'成功理智损失'}><Input required maxLength={128} value={spec[k]} onChange={v=>set(k,v)}/></Field>)}</div>
      <Field label="恐惧来源标识"><Input value={spec.fear_key} onChange={v=>set('fear_key',v||undefined)}/></Field></>}
    <Field label="检定难度"><Select value={spec.difficulty ?? 'regular'} disabled={special} empty={false} options={Object.entries(difficulties)} onChange={v=>set('difficulty',v)}/></Field>
    <div className="sb-rule-pair">{(['bonus','penalty'] as const).map((k,i)=>
      <Field key={k} label={i?'惩罚骰':'奖励骰'}><Select value={String(spec[k] ?? 0)} empty={false} options={dice} onChange={v=>set(k,Number(v))}/></Field>)}</div>
    {!special && <><label className="sb-rule-toggle"><input type="checkbox" checked={!!spec.push} onChange={e=>set('push',e.target.checked?{risk:'',goal:'',situation:'',minutes:1}:undefined)}/>允许孤注一掷</label>
      {spec.push && <fieldset className="sb-condition-child"><legend>孤注一掷</legend>
        {Object.entries({risk:'失败风险',goal:'目标标识',situation:'情境标识'}).map(([key,label])=>
          <Field key={key} label={label}><Input required value={spec.push[key]} onChange={v=>set('push',{...spec.push,[key]:v})}/></Field>)}
        <Field label="额外耗时（分钟）"><Input type="number" min={1} step={1} required value={spec.push.minutes ?? ''} onChange={v=>set('push',{...spec.push,minutes:v===''?undefined:Number(v)})}/></Field>
      </fieldset>}
      {spec.kind!=='combined' && (spec.target ?? 'self')==='self' && <label className="sb-rule-toggle"><input type="checkbox" checked={!!spec.luck} onChange={e=>set('luck',e.target.checked)}/>允许消耗幸运</label>}
    </>}
  </div>;
}
