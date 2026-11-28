import {useMemo,useRef,useState} from 'react';
import {Plus} from '@phosphor-icons/react';
import {setTruth,truthEntries,type TruthEntry,type TruthSource} from '../shared/truth';
import {useEditor} from './context';
import {Button,Field,Input,Markdown,Modal,Textarea} from './controls';
import {saveClue} from '../shared/clues';

type ClueSource = Extract<TruthSource,{kind:'information'}>;
type ClueDraft = {name:string;body:string;isTruth:boolean;source?:ClueSource;original:string};

export function TruthPanel({close}:{close:()=>void}) {
  const {d,change}=useEditor();
  const [actual,setActual]=useState(true);
  const [form,setForm]=useState<ClueDraft|null>(null);
  const [message,setMessage]=useState(''),[error,setError]=useState('');
  const entries=useMemo(()=>truthEntries(d),[d]);
  const clueFields=useMemo(()=>new Set(entries.flatMap(({source})=>
    source.kind==='information'?[source.id+':'+source.field]:[])),[entries]);
  const list=entries.filter(entry=>entry.isTruth===actual);
  const filters=useRef<HTMLDivElement>(null);

  function openForm(name:string,isTruth:boolean,source?:ClueSource,original='') {
    setForm({name,isTruth,source,original,body:original});
    setMessage('');setError('');
  }

  function save() {
    if (!form) return;
    const {source,isTruth,original}=form;
    const name=form.name.trim(),body=form.body.trim();
    if (!name || !body) return;
    try {
      change(doc=>saveClue(doc,{name,body,isTruth,original,...(source?{source}:{})}));
      setActual(isTruth);
      setMessage(source?'已保存修改':isTruth?'已创建真相':'已创建线索');
      setForm(null);
    } catch (cause) {
      setError(cause instanceof Error?cause.message:String(cause));
    }
  }

  function toggle(entry:TruthEntry) {
    const enabled=!entry.isTruth;
    change(doc=>setTruth(doc,entry.source,enabled));
    setActual(enabled);
    setMessage('「'+entry.title+'」'+(enabled?'已设为真相':'已移至调查员可能获知的内容'));
    filters.current?.querySelector<HTMLButtonElement>('[data-actual="'+String(enabled)+'"]')?.focus();
  }

  if (form) {
    const kind=form.isTruth?'真相':'线索';
    const heading=form.source?(form.original?'编辑线索内容':'补充'+kind):'新增'+kind;
    return <Modal title="真相" close={close}>
      <form onSubmit={event=>{event.preventDefault();save();}}>
        <h3>{heading}</h3>
        <Field label="标题"><Input autoFocus maxLength={8000} value={form.name} onChange={name=>setForm({...form,name})}/></Field>
        <Field label={form.isTruth?'实际发生的事':'调查员可能获知的事'}>
          <Textarea rows={6} maxLength={8000} value={form.body} onChange={body=>setForm({...form,body})}/>
        </Field>
        {error&&<p role="alert" className="error">{error}</p>}
        <div className="row">
          <Button type="submit" variant="primary" disabled={!form.name.trim()||!form.body.trim()}>{form.source?'保存修改':'创建'+kind}</Button>
          <Button onClick={()=>setForm(null)}>取消</Button>
        </div>
      </form>
    </Modal>;
  }

  return <Modal title="真相" close={close}>
    <div className="truth-toolbar">
      <div className="truth-filters" ref={filters} role="group" aria-label="按内容性质查看">
        {[true,false].map(value=><button key={String(value)} type="button" data-actual={value} aria-pressed={actual===value}
          onClick={()=>{setActual(value);setMessage('');}}>
          {value?'真相':'调查员可能获知'} <span>{entries.filter(e=>e.isTruth===value).length}</span>
        </button>)}
      </div>
      <Button variant="primary" icon={Plus} onClick={()=>openForm('',actual)}>{actual?'新增真相':'新增线索'}</Button>
    </div>
    <p className="truth-caption">{actual?'实际发生的事，供守密人参阅。':'调查员通过观察、询问或其他途径可能获知的内容。'}</p>
    {message&&<p className="truth-feedback" role="status">{message}</p>}
    {list.length?<ul className="truth-list">{list.map(entry=>{
      const {source,title,context,body}=entry;
      const otherField=source.kind==='information'&&source.field==='text'?'truth':'text';
      return <li key={JSON.stringify(source)}>
        <small>{context}</small><h3>{title}</h3><Markdown text={body}/>
        <div className="row wrap">
          <Button onClick={()=>toggle(entry)}>{actual?'取消真相':'设为真相'}</Button>
          {source.kind==='information'&&<>
            <Button onClick={()=>openForm(title,actual,source,body)}>编辑</Button>
            {!clueFields.has(source.id+':'+otherField)&&
              <Button onClick={()=>openForm(title,!actual,{...source,field:otherField})}>{actual?'补充线索':'补充真相'}</Button>}
          </>}
        </div>
      </li>;
    })}</ul>:<p className="truth-empty">{actual?'还没有真相':'暂无调查员可能获知的内容'}</p>}
  </Modal>;
}
