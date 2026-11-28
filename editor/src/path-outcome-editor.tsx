import {Field,Select,Textarea} from './controls';
import {useEditor} from './context';
import {equalDraft} from './draft-json';
import {equal as equalState} from '../../packages/contracts/json-data';
import type {JsonValue} from '../../packages/contracts/json-wire';
import {blankBranch,outcomes,type Document,type Row} from './model';
import {PathRuleEditor,type PathEditMode} from './path-rule-editor';
import {ownedCheckNode,pathCheckLink,pathDetails,pathOutcomes,valueText,type CheckOwner,type Fields,
  type PathOutcome,type PathState,type RuleBranch,type RuleSource} from './storyboard-path-details';

type Slot = {gate:PathState;effect?:RuleBranch['changes'][number];values:JsonValue[];initial:string};
type BranchForm = {key:PathOutcome;body:string;textRef?:string;slots:Slot[]};
type Transition = {gate:PathState;from:JsonValue;to:JsonValue;edited:boolean};

function branchForm(key:PathOutcome,source:RuleSource,gates:PathState[]):BranchForm {
  const branch=source.branches.find(b=>b.key===key)!;
  const slots:Slot[]=branch.changes.map(effect=>{
    const gate=gates.find(g=>g.entity===effect.entity && g.key===effect.key)!;
    const index=gate.values.findIndex(v=>equalDraft(v,effect.value));
    // Legacy drafts may use a value that has since been removed from the definition.
    const values=index<0?[...gate.values,effect.value]:gate.values;
    return {gate,effect,values,initial:String(index<0?values.length-1:index)};
  });
  for(const gate of gates) if(!slots.some(s=>s.gate===gate)) slots.push({gate,values:gate.values,initial:''});
  return {key,body:branch.body,textRef:branch.textRef,slots};
}

function entryConditions(doc:Document,owner:CheckOwner):Fields[] {
  const conditions:Fields[]=[];
  const row=doc[owner.collection].find(r=>r.id===owner.id);
  if(owner.collection==='checks' && row?.source?.type==='answer')
    conditions.push(doc.answers.find(a=>a.id===row.source.answer)?.conditions);
  if(owner.collection==='entities') conditions.push(row?.properties?.capabilities?.[owner.index]?.conditions);
  if((owner.collection==='actions'||owner.collection==='events') && row?.plan?.steps?.[0]?.key===owner.step)
    conditions.push(owner.collection==='actions'?row.conditions:row.trigger);
  conditions.push(ownedCheckNode(doc,owner)?.conditions);
  return conditions.filter(Boolean);
}

// A condition on another object or game fact can be either true or false here.
function matchesState(rule:Fields|undefined,gate:PathState,value:JsonValue):boolean|undefined {
  switch(rule?.predicate) {
    case undefined: case 'always': return true;
    case 'never': return false;
    case 'state': return rule.entity===gate.entity&&rule.key===gate.key?equalState(rule.value,value):undefined;
    case 'not': {
      const match=matchesState(rule.item,gate,value);
      return match===undefined?undefined:!match;
    }
    case 'all': case 'any': {
      const all=rule.predicate==='all';
      const items=(rule.items ?? []).map((item:Fields)=>matchesState(item,gate,value));
      if(items.includes(!all))return !all;
      return items.includes(undefined)?undefined:all;
    }
    default: return undefined;
  }
}

function requiredTransitions({slots}:BranchForm,choices:string[],conditions:Fields[]):Transition[] {
  const possible=new Map<PathState,JsonValue[]>(),modified=new Set<PathState>(),needed:Transition[]=[];
  for(const [i,slot] of slots.entries()) {
    const {gate,effect}=slot,choice=choices[i];
    if(choice!==slot.initial)modified.add(gate);
    if(choice==='')continue;
    const target=slot.values[Number(choice)];
    const before=possible.get(gate) ?? gate.values.filter(v=>conditions.every(rule=>matchesState(rule,gate,v)!==false));
    const next:JsonValue[]=[];
    for(const value of before) {
      const match=matchesState(effect?.when,gate,value);
      if(match!==true || (effect?.address.length ?? 0)>1)next.push(value);
      if(match===false)continue;
      if(!next.some(v=>equalState(v,target)))next.push(target);
      if(equalState(value,target) || gate.transitions.some(pair=>equalState(pair,[value,target]))
          || ![value,target].every(end=>gate.values.some(v=>equalState(v,end))))continue;
      const known=needed.find(t=>t.gate===gate && equalState(t.from,value) && equalState(t.to,target));
      if(known)known.edited ||= modified.has(gate);
      else needed.push({gate,from:value,to:target,edited:modified.has(gate)});
    }
    possible.set(gate,next);
  }
  return needed;
}

function writeStates(branch:Fields,slots:Slot[],choices:string[]) {
  // Reverse document order keeps all saved indexes valid when multiple effects are removed.
  for(let i=slots.length-1;i>=0;i--) {
    const {effect,initial,values}=slots[i],choice=choices[i];
    if(!effect || choice===initial)continue;
    let list:Fields[]=branch.effects;
    for(const parent of effect.address.slice(0,-1))list=list[parent].args.parameters.on_success;
    const index=effect.address[effect.address.length-1];
    if(choice==='')list.splice(index,1);
    else list[index].args.value=values[Number(choice)];
  }
  for(const [i,{effect,gate,values}] of slots.entries()) if(!effect && choices[i]!=='') {
    const list:Fields[]=branch.effects ??= [];
    if(list.length>=32)throw Error('这个结果已有 32 条效果，请先移除一条再添加通道状态。');
    list.push({op:'state',args:{entity:gate.entity,key:gate.key,value:values[Number(choices[i])]}});
  }
}

function writeAnswer(doc:Document,id:string,body:string) {
  const answer=doc.answers.find(r=>r.id===id)!;
  // Older answer checks may contain an explicit copy of the original answer.
  for(const check of doc.checks) if(check.source?.type==='answer' && check.source.answer===id) {
    const success=check.node?.branches?.success;
    if(success?.text && success.text===answer.body)success.text='';
  }
  delete answer.body_ref;
  answer.body=body;
}

export function PathOutcomeEditor({mode,path,source,owner,gates}:{mode:PathEditMode;path:Row;source:RuleSource;owner:CheckOwner;gates:PathState[]}) {
  const {d}=useEditor();
  const forms=pathOutcomes.map(key=>branchForm(key,source,gates));
  const initial=Object.fromEntries(forms.map(({key,body,slots})=>[key,{body,states:slots.map(s=>s.initial),allowExisting:false}]));
  const conditions=entryConditions(d,owner);
  function read(doc:Document) {
    const edge=doc.paths.find(row=>row.id===path.id);
    if(!edge)throw Error('通道已移除。');
    const details=pathDetails(doc,edge,'',[]);
    const current=details.sources.find(s=>s.id===source.id && equalDraft(s.owner,owner));
    if(!current?.check)throw Error('检定来源已更新，请重新打开通道。');
    return {node:ownedCheckNode(doc,owner),answer:current.answer,branches:current.branches,states:details.states,conditions:entryConditions(doc,owner)};
  }
  return <PathRuleEditor mode={mode} id={'outcomes:'+source.id} label="编辑检定结果" saveLabel="保存检定结果" initial={initial} read={read}
    write={(doc,value)=>{
      const node=ownedCheckNode(doc,owner)!;
      for(const form of forms) {
        const {key,body,slots}=form,edit=value[key];
        const branch=(node.branches ??= {})[key] ??= blankBranch();
        if(edit.body!==body) {
          if(key==='success' && source.answer) {
            writeAnswer(doc,source.answer,edit.body);
            delete branch.text_ref;branch.text='';
          }
          else {delete branch.text_ref;branch.text=edit.body;}
        }
        writeStates(branch,slots,edit.states);
        for(const {gate,from,to,edited} of requiredTransitions(form,edit.states,conditions)) {
          if(!edited && !edit.allowExisting)continue;
          const def=doc.entities.find(r=>r.id===gate.entity)!.states.find((s:Fields)=>s.key===gate.key);
          const pairs:[JsonValue,JsonValue][]=def.transitions ??= [];
          if(!pairs.some(pair=>equalState(pair,[from,to])))pairs.push([from,to]);
        }
      }
      const hasState=forms.some(({key})=>value[key].states.some((s:string)=>s!==''))
        || source.branches.some(b=>!pathOutcomes.some(key=>key===b.key) && b.changes.length);
      const edge=doc.paths.find(row=>row.id===path.id)!,link=pathCheckLink(owner);
      const linked=edge.outcome_checks?.findIndex((existing:Fields)=>equalDraft(existing,link)) ?? -1;
      if(!hasState && linked<0)(edge.outcome_checks ??= []).push(link);
      if(hasState && linked>=0) {
        edge.outcome_checks.splice(linked,1);
        if(!edge.outcome_checks.length)delete edge.outcome_checks;
      }
    }}>{(value,update)=><>
      {owner.collection==='checks' && <p>此处编辑共享检定，所有引用它的步骤会一起更新。</p>}
      {forms.map(form=>{
        const {key,slots}=form,label=outcomes[key],edit=value[key];
        const patch=(fields:Fields)=>update({...value,[key]:{...edit,...fields}});
        const transitions=requiredTransitions(form,edit.states,conditions);
        const existing=transitions.filter(t=>!t.edited),additions=transitions.filter(t=>t.edited);
        const describe=(items:Transition[])=>items.map(({gate,from,to})=>gate.name+'从「'+valueText(from)+'」变为「'+valueText(to)+'」').join('、');
        return <fieldset key={key} className="sb-outcome-fields"><legend>{label}</legend>
          {slots.map(({gate,effect,values},i)=>{
            const sameGate=slots.filter(s=>s.gate===gate);
            const fieldLabel=label+'后的通道状态'+(slots.length>1?' · '+gate.name:'')
              +(sameGate.length>1?'（变化 '+(sameGate.indexOf(slots[i])+1)+'）':'');
            return <div className="sb-outcome-state" key={i}><Field label={fieldLabel}><Select value={edit.states[i]} empty="保持原状"
              options={values.map((v,index)=>[String(index),valueText(v)])}
              onChange={choice=>patch({states:edit.states.map((v:string,j:number)=>j===i?choice:v)})}/></Field>
              {effect?.guard && <small>{effect.guard}</small>}
            </div>;
          })}
          {additions.length>0 && <p className="muted">保存时将允许{describe(additions)}。</p>}
          {existing.length>0 && <label className="sb-rule-toggle"><input type="checkbox" checked={edit.allowExisting}
            onChange={e=>patch({allowExisting:e.target.checked})}/>允许{describe(existing)}</label>}
          <Field label={label+'描述'}><Textarea rows={3} maxLength={8000} value={edit.body} onChange={body=>patch({body})}/></Field>
          {key==='success' && source.answer && <small>成功描述使用该对话回答的正文。</small>}
          {form.textRef && <small>当前使用共享文本。修改描述后会保存为独立正文。</small>}
        </fieldset>;
      })}
    </>}</PathRuleEditor>;
}
