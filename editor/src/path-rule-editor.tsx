import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {Button} from './controls';
import {useEditor} from './context';
import {equalDraft} from './draft-json';
import {copy,type Document} from './model';
import type {Fields} from './storyboard-path-details';

type FormProps = {
  initial:Fields;read:(doc:Document)=>unknown;write:(doc:Document,value:Fields)=>void;
  saveLabel:string;children:(value:Fields,update:(value:Fields)=>void)=>ReactNode;
};
export type PathEditMode={active:string|null;select:(id:string|null)=>void};

function RuleForm({initial,read,write,saveLabel,children,done}:FormProps & {done:()=>void}) {
  const {d,change,setBuffer}=useEditor();
  const [original]=useState(()=>copy(initial)),[baseline]=useState(()=>copy(read(d)));
  const [value,setValue]=useState(original),[error,setError]=useState('');
  const form=useRef<HTMLFormElement>(null),id=useId(),dirty=!equalDraft(original,value);
  useEffect(()=>{form.current?.querySelector<HTMLElement>('input,select,textarea')?.focus({preventScroll:true});},[]);
  useEffect(()=>{setBuffer(id,dirty);return ()=>setBuffer(id,false);},[id,dirty,setBuffer]);
  return <form ref={form} className="sb-rule-form" aria-label={saveLabel}
    onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();done();}}}
    onSubmit={e=>{
      e.preventDefault();
      if(!dirty){done();return;}
      try {
        change(doc=>{
          if(!equalDraft(read(doc),baseline))throw Error('这条规则已更新，请取消本次编辑并重新打开。');
          write(doc,value);
        });
        setBuffer(id,false);done();
      } catch (err) {setError(err instanceof Error?err.message:String(err));}
    }}>
    {children(value,v=>{setValue(v);setError('');})}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="row"><Button type="submit" variant="primary">{saveLabel}</Button><Button onClick={done}>取消</Button></div>
  </form>;
}

export function PathRuleEditor({mode,id,label,...form}:FormProps & {mode:PathEditMode;id:string;label:string}) {
  const active=mode.active===id,button=useRef<HTMLButtonElement>(null),wasOpen=useRef(false);
  useEffect(()=>{
    if(wasOpen.current&&!active)button.current?.focus({preventScroll:true});
    wasOpen.current=active;
  },[active]);
  return <><button type="button" ref={button} hidden={active} className="btn sb-rule-edit" aria-expanded={active}
    disabled={mode.active!==null&&!active} onClick={()=>mode.select(id)}>{label}</button>
    {active && <RuleForm {...form} done={()=>mode.select(null)}/>}</>;
}
