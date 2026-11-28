import {useEditor} from './context';
import {Field,Input,Select} from './controls';
import {equalDraft} from './draft-json';
import {always,blankBranch,record,type Document,type Row} from './model';
import {options} from './encounter-outcomes';
import {PathCheckFields,canGateAutomatic,setNodeCheck} from './path-check-fields';
import {conditionDepth} from './path-condition-fields';
import {PathRuleEditor,type PathEditMode} from './path-rule-editor';
import {ownedCheckNode,valueText,type CheckOwner,type Fields} from './storyboard-path-details';
import {sceneObjects} from '../shared/scene-objects';

const initialCheck=():Fields=>({kind:'skill',target:'self',difficulty:'regular',skill:''});

export function StateCheckEditor({mode,id,owner}:{mode:PathEditMode;id:string;owner:CheckOwner}) {
  const {d}=useEditor();
  const node=ownedCheckNode(d,owner);
  if(!node || !node.check&&!canGateAutomatic(node))return null;
  return <PathRuleEditor mode={mode} id={id} label={node.check?'编辑检定':'改为检定触发'} saveLabel="保存检定"
    initial={node.check ?? initialCheck()} read={doc=>{const n=ownedCheckNode(doc,owner);return n?.check ?? n?.branches;}}
    write={(doc,value)=>{
      const current=ownedCheckNode(doc,owner);
      if(!current)throw Error('检定来源已移除。');
      setNodeCheck(current,value);
    }}>{(value,update)=><>
      {owner.collection==='checks' && <p>此处编辑共享检定，所有引用它的步骤会一起更新。</p>}
      {!node.check && <p>原有的状态变化和正文将在检定成功时执行。</p>}
      <PathCheckFields spec={value} onChange={update}/>
    </>}</PathRuleEditor>;
}

type Transition={entity:string;key:string;before:unknown;after:unknown};
type StateGate={entity:string;key:string;name:string;value:unknown};
function transitions(doc:Document,gates:StateGate[]) {
  return gates.flatMap(gate=>{
    const def=doc.entities.find(e=>e.id===gate.entity)?.states?.find((s:Fields)=>s.key===gate.key);
    const allowed:[unknown,unknown][]=def?.transitions ?? [];
    const values:unknown[]=def?.values ?? [];
    const pairs:[unknown,unknown][]=allowed.length?allowed:values.some(v=>equalDraft(v,gate.value))
      ?values.filter(v=>!equalDraft(v,gate.value)).flatMap(v=>[[v,gate.value],[gate.value,v]] as [unknown,unknown][]):[];
    return pairs.filter(([a,b])=>!equalDraft(a,b)).map(([before,after])=>({
      value:{entity:gate.entity,key:gate.key,before,after},label:gate.name+' · '+valueText(before)+' → '+valueText(after),
      opens:equalDraft(after,gate.value),addTransition:!allowed.length,
    }));
  });
}

export function AddStateCheck({mode,path,phase,gates}:{mode:PathEditMode;path:Row;phase:string;gates:StateGate[]}) {
  const {d}=useEditor();
  const choices=transitions(d,gates);
  if(gates.length&&!choices.length) return <p>关联状态没有可切换的值。</p>;
  const places=options(d.entities.filter(e=>e.id===path.from||e.id===path.to));
  const name=path.name || places.map(([,label])=>label).join(' ↔ ');
  const first=choices.find(c=>c.opens) ?? choices[0];
  const objectsAt=(doc:Document,phaseId:string,location:string)=>sceneObjects(doc,phaseId||phase)
    .filter(o=>o.kind!=='information'&&o.links.some(link=>link.location===location));
  return <PathRuleEditor mode={mode} id="new-check" label="添加状态变更检定" saveLabel="保存新检定"
    initial={{name:'',location:path.from,subject:'',phase,transition:first?.value ?? null,check:initialCheck()}}
    read={doc=>doc.paths.find(p=>p.id===path.id)?.conditions} write={(doc,v)=>{
      const edge=doc.paths.find(p=>p.id===path.id);
      if(!edge) throw Error('通道已移除。');
      if(!v.name.trim()) throw Error('请填写触发检定的行动名称。');
      if(v.subject&&!objectsAt(doc,v.phase,v.location).some(o=>o.id===v.subject))throw Error('请选择该地点的操作对象。');
      const action=record('actions',{name:v.name.trim(),subject:v.subject||v.location,phase_scope:v.phase?{mode:'selected',phase_ids:[v.phase]}:{mode:'all'}});
      let transition:Transition=v.transition;
      if(transition) {
        const selected=transitions(doc,gates).find(t=>equalDraft(t.value,transition));
        if(!selected)throw Error('此状态变化已更新，请重新选择。');
        if(selected.addTransition) {
          const def=doc.entities.find(e=>e.id===transition.entity)!.states.find((s:Fields)=>s.key===transition.key);
          (def.transitions??=[]).push([transition.before,transition.after]);
        }
      } else {
        const entity=doc.entities.find(e=>e.id===edge.from);
        if(!entity)throw Error('通道起点已移除。');
        const key='path_'+action.id.replaceAll('-','');
        transition={entity:entity.id,key,before:'关闭',after:'开启'};
        entity.states??=[];
        entity.states.push({key,name:name+'通行状态',values:['关闭','开启'],transitions:[['关闭','开启'],['开启','关闭']]});
        entity.initial??={};entity.initial.states??={};entity.initial.states[key]='关闭';
        const gate={predicate:'state',entity:entity.id,key,value:'开启'},condition=edge.conditions ?? always();
        if(condition.predicate==='always') edge.conditions=gate;
        else if(condition.predicate==='all' && condition.items.length<32) condition.items.push(gate);
        else if(conditionDepth(condition)<8) edge.conditions={predicate:'all',items:[condition,gate]};
        else throw Error('通行条件已达到嵌套上限，请先整理条件组。');
      }
      const {entity,key,before,after}=transition;
      const required={predicate:'all',items:[{predicate:'at',location:v.location},{predicate:'state',entity,key,value:before},
        ...(v.phase?[{predicate:'phase',phase:v.phase,status:'current'}]:[])]};
      action.conditions=required;action.visibility=required;
      const step=action.plan.steps[0];
      step.label=action.name;
      step.branches.automatic={...blankBranch(),effects:[{op:'state',args:{entity,key,value:after}}]};
      setNodeCheck(step,v.check);
      doc.actions.push(action);
    }}>{(v,update)=><>
      <Field label="行动名称"><Input required maxLength={200} value={v.name} onChange={name=>update({...v,name})}/></Field>
      <Field label="行动地点"><Select required empty={false} value={v.location} options={places} onChange={location=>update({...v,location,subject:''})}/></Field>
      <Field label="适用幕"><Select value={v.phase} empty="所有幕" options={options(d.phases)} onChange={phase=>update({...v,phase,subject:''})}/></Field>
      <Field label="操作对象"><Select value={v.subject} empty="地点本身" options={objectsAt(d,v.phase,v.location).map(o=>[o.id,o.name])} onChange={subject=>update({...v,subject})}/></Field>
      {choices.length?<Field label="检定成功后的状态变化"><Select required empty={false} value={String(choices.findIndex(c=>equalDraft(c.value,v.transition)))}
        options={choices.map((c,i)=>[String(i),c.label])} onChange={i=>update({...v,transition:choices[Number(i)].value})}/></Field>
        :<p>保存后会为此通道新增「开启」条件。通道初始关闭，行动检定成功后开启。</p>}
      {choices.some(c=>equalDraft(c.value,v.transition)&&c.addTransition) && <p>保存时会把所选变化加入该对象的允许变化。</p>}
      <PathCheckFields spec={v.check} onChange={check=>update({...v,check})}/>
    </>}</PathRuleEditor>;
}
