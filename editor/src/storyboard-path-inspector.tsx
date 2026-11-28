import {useEffect,useMemo,useRef,useState} from 'react';
import {X} from '@phosphor-icons/react';
import {useEditor} from './context';
import {Field,IconButton,Markdown,Select} from './controls';
import {always,description,type Document,type Row} from './model';
import {pathDetails,valueText} from './storyboard-path-details';
import {PathConditionFields} from './path-condition-fields';
import {PathRuleEditor} from './path-rule-editor';
import {AddStateCheck,StateCheckEditor} from './path-state-check-editor';
import {PathOutcomeEditor} from './path-outcome-editor';
import type {Chase} from '../shared/encounters';

export function StoryboardPathInspector({path,phase,onSelect,close}:{
  path:Row;phase:string;onSelect:(id:string)=>void;close:()=>void;
}) {
  const {d,catalog} = useEditor();
  const [editing,setEditing]=useState<string|null>(null);
  const mode={active:editing,select:setEditing};
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  function dismiss() {
    const line = document.querySelector<SVGElement>('.sb-paths [aria-expanded="true"]');
    close();
    line?.focus({preventScroll:true});
  }
  const details = useMemo(()=>pathDetails(d,path,phase,catalog.skills ?? []),[d,path,phase,catalog.skills]);
  const currentPath=(doc:Document)=>{
    const current=doc.paths.find(edge=>edge.id===path.id);
    if(!current)throw Error('通道已移除。');
    return current;
  };
  const body = description(d,path);
  const peers = d.paths.filter(p=>p.from===path.from && p.to===path.to || p.from===path.to && p.to===path.from);
  const endpoints = (p:Row) => {
    const [from,to] = p.from===path.from ? [details.from,details.to] : [details.to,details.from];
    return from+(p.direction==='both'?' ↔ ':' → ')+to;
  };
  return <aside id="sb-path-inspector" className="sb-inspector" aria-label="地点通道信息"
    onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();dismiss();}}}>
    <header><h2 ref={heading} tabIndex={-1}>{path.name || '地点通道'}</h2><IconButton icon={X} label="关闭通道信息" onClick={dismiss}/></header>
    <div className="sb-inspector-body sb-path-info">
      {peers.length>1 && <Field label="两地间的通道"><Select empty={false} value={path.id}
        options={peers.map(p=>[p.id,[endpoints(p),p.name].filter(Boolean).join(' · ')])} onChange={onSelect}/></Field>}
      <p className="sb-path-direction">{endpoints(path)}<small>{path.direction==='both'?'双向通行':'单向通行'}</small></p>
      {path.distance_mm!=null && <p>距离 · {String(path.distance_mm)} 毫米</p>}
      {body && <Markdown text={body}/>}
      <h3>通行条件</h3><p>{details.condition}</p>
      <PathRuleEditor mode={mode} id="condition" label="编辑通行条件" saveLabel="保存通行条件"
        initial={path.conditions ?? always()} read={doc=>currentPath(doc).conditions}
        write={(doc,value)=>{currentPath(doc).conditions=value;}}>
        {(value,update)=><PathConditionFields rule={value} path={path} onChange={update}/>}
      </PathRuleEditor>
      {details.states.length>0 && <><h3>关联状态</h3><dl className="sb-path-states">{details.states.map((state,i)=>
        <div key={i}><dt>{state.name}</dt><dd>初始状态 · {state.initial}</dd>
          {state.transitions.length>0 && <dd>允许的变化 · {state.transitions.map(([a,b])=>valueText(a)+' → '+valueText(b)).join('、')}</dd>}</div>
      )}</dl></>}
      <h3>状态变更方式</h3>{details.sources.map(source=>
        <section className="sb-path-source" key={source.id}>
          <h4>{source.title}</h4>
          {source.context.map((line,index)=><p key={index}>{line}</p>)}
          {source.check && <p className="sb-path-check">检定 · {source.check}</p>}
          {source.owner && <StateCheckEditor mode={mode} id={source.id} owner={source.owner}/>}
          {source.check && source.owner && <PathOutcomeEditor mode={mode} path={path} source={source} owner={source.owner} gates={details.states}/>}
          {editing!=='outcomes:'+source.id && <dl>{source.branches.map(branch=><div key={branch.key}><dt>{branch.label}</dt><dd>
            {branch.changes.map((change,k)=><p key={k}>{change.summary}</p>)}
            {source.check && !branch.changes.length && <p>通道保持原状</p>}
            {branch.body && <Markdown text={branch.body}/>}
          </dd></div>)}</dl>}
        </section>
      )}
      <AddStateCheck mode={mode} path={path} phase={phase} gates={details.states}/>
      {details.obstacles.length>0 && <><h3>本幕追逐检定</h3>{details.obstacles.map(o=>{
        const id=o.encounter+':'+o.reverse;
        const segment=(doc:Document)=>{
          const enc=doc.encounters.find(e=>e.id===o.encounter && e.kind==='chase') as Chase|undefined;
          const s=enc?.route.find(s=>s.path===path.id && s.reverse===o.reverse && s.kind!=='clear');
          if(!s)throw Error('追逐路段已更新，请重新打开通道。');
          return s;
        };
        return <section key={id}><p>{o.label}</p><PathRuleEditor mode={mode} id={id} label="编辑追逐检定" saveLabel="保存追逐检定"
          initial={{skill:o.skill}} read={doc=>segment(doc).skill} write={(doc,v)=>{segment(doc).skill=v.skill;}}>
          {(v,update)=><Field label="通行检定技能"><Select empty="敏捷（默认）" value={v.skill}
            options={(catalog.skills ?? []).map((s:{code:string;name:string})=>[s.code,s.name||s.code])} onChange={skill=>update({skill})}/></Field>}
        </PathRuleEditor></section>;
      })}</>}
    </div>
  </aside>;
}
