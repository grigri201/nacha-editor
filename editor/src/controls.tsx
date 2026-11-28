import {isDraftNumber,parseDraft,stringifyDraft} from './draft-json';
import {editorResource} from './api';
import React,{useEffect,useId,useRef,useState} from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {X,Plus,ArrowUp,ArrowDown,Trash} from '@phosphor-icons/react';
import {useEditor} from './context';
import {type Collection} from './model';
export function Button({children,icon:Icon,variant='',...p}:React.ButtonHTMLAttributes<HTMLButtonElement>&{icon?:React.ElementType;variant?:string}){return <button className={'btn '+variant} type="button" {...p}>{Icon&&<Icon size={17} aria-hidden/>}{children}</button>;}
export function IconButton({icon:Icon,label,...p}:React.ButtonHTMLAttributes<HTMLButtonElement>&{icon:React.ElementType;label:string}){return <button className="icon-btn" type="button" aria-label={label} title={label} {...p}><Icon size={18}/></button>;}
export function Field({label,children}:React.PropsWithChildren<{label:string}>){return <label className="field" data-field={label}><span>{label}</span>{children}</label>;}
export function Input({value,onChange,...p}:Omit<React.InputHTMLAttributes<HTMLInputElement>,'value'|'onChange'>&{value?:string|number;onChange:(v:string)=>void}){return <input {...p} value={value??''} onChange={e=>onChange(e.target.value)}/>;}
export function Textarea({value,onChange,...p}:Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>,'value'|'onChange'>&{value?:string;onChange:(v:string)=>void}){return <textarea {...p} value={value??''} onChange={e=>onChange(e.target.value)}/>;}
export function Select({value,onChange,options,empty='请选择',...p}:Omit<React.SelectHTMLAttributes<HTMLSelectElement>,'value'|'onChange'>&{value?:string;onChange:(v:string)=>void;options:[string,string][];empty?:string|false}){return <select {...p} value={value??''} onChange={e=>onChange(e.target.value)}>{empty!==false&&<option value="">{empty}</option>}{options.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>;}
export function NumberField({label,value,onChange,min,max,placeholder}: {label:string;value?:number|null;onChange:(v:number|undefined)=>void;min?:number;max?:number;placeholder?:string}){return <Field label={label}><Input type="number" placeholder={placeholder} min={min} max={max} value={value??''} onChange={v=>onChange(v===''?undefined:Number(v))}/></Field>;}
export function Section({title,children,open=true}:React.PropsWithChildren<{title:string;open?:boolean}>){return <details className="section" open={open}><summary>{title}</summary><div className="section-body">{children}</div></details>;}
export function Empty({title,children}:React.PropsWithChildren<{title:string}>){return <div className="empty"><h3>{title}</h3>{children}</div>;}
export function Modal({title,close,children}:React.PropsWithChildren<{title:string;close:()=>void}>){const ref=useRef<HTMLDialogElement>(null);const id=useId();useEffect(()=>{const previous=document.activeElement as HTMLElement;ref.current?.showModal();ref.current?.querySelector<HTMLElement>('input:not([disabled]),textarea:not([disabled]),select:not([disabled])')?.focus();return()=>{ref.current?.close();previous?.focus();};},[]);return <dialog ref={ref} aria-labelledby={id} onCancel={e=>{e.preventDefault();e.stopPropagation();close();}}><div className="modal-head"><h2 id={id}>{title}</h2><IconButton icon={X} label="关闭对话框" onClick={close}/></div><div className="modal-body">{children}</div></dialog>;}
export function Ordered({index,total,onMove,onRemove,removeLabel='移除这一项'}: {index:number;total:number;onMove:(d:number)=>void;onRemove:()=>void;removeLabel?:string}){return <div className="ordered"><IconButton icon={ArrowUp} label="上移" disabled={index===0} onClick={()=>onMove(-1)}/><IconButton icon={ArrowDown} label="下移" disabled={index===total-1} onClick={()=>onMove(1)}/><IconButton icon={Trash} label={removeLabel} onClick={onRemove}/></div>;}
export function Markdown({text}: {text:string}){const {d}=useEditor();return <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{img:({src,alt})=>typeof src==='string'&&src.startsWith('/api/modules/'+d.id+'/files/')?<img src={editorResource(src)} alt={alt||'配图'} loading="lazy"/>:<span className="muted">[图片不可用：{alt}]</span>,a:({href,children})=><a href={href} target="_blank" rel="noreferrer noopener">{children}</a>}}>{text||'暂无正文'}</ReactMarkdown></div>;}
export function JsonEditor({value,onChange,label='高级 JSON'}: {value:any;onChange:(v:any)=>void;label?:string}){
 const {setBuffer}=useEditor();const id=useId();const [buffer,setLocal]=useState(stringifyDraft(value,2));const [error,setError]=useState('');const last=useRef(stringifyDraft(value));
 useEffect(()=>{const encoded=stringifyDraft(value);if(encoded!==last.current&&!error){setLocal(stringifyDraft(value,2));last.current=encoded;}},[value,error]);
 useEffect(()=>()=>setBuffer(id,false),[id,setBuffer]);
 const edit=(v:string)=>{setLocal(v);try{const parsed=parseDraft(v);if(parsed===null||typeof parsed!=='object'||isDraftNumber(parsed)||Array.isArray(parsed)!==Array.isArray(value))throw Error('须保持 JSON 对象或数组的结构类型');validateFormShape(value,parsed);last.current=stringifyDraft(parsed);setError('');setBuffer(id,false);onChange(parsed);}catch(exc){setError(String(exc));setBuffer(id,true);}};
 return <div><Field label={label}><Textarea className="code" rows={16} value={buffer} onChange={edit} aria-invalid={!!error}/></Field>{error&&<p role="alert" className="error">{error}</p>}</div>;
}
export function RefSelect({value,onChange,collections=['entities'],kinds,empty='未关联',self=false,label='引用'}: {value?:string;onChange:(v:string)=>void;collections?:Collection[];kinds?:string[];empty?:string;self?:boolean;label?:string}){const {d}=useEditor();const options=collections.flatMap(c=>d[c]).filter(r=>!kinds||kinds.includes(r.kind)).map(r=>[r.id,r.name||r.title||r.body?.slice(0,30)||r.key||r.id] as [string,string]);if(self)options.unshift(['self','执行角色']);return <Select aria-label={label} value={value} onChange={onChange} options={options} empty={empty}/>;}
export function SourceLinks({target}: {target:string}){const {d,change}=useEditor();const [asset,setAsset]=useState('');const [page,setPage]=useState<number|undefined>();const [paragraph,setParagraph]=useState('');return <Section title="资料来源" open={false}>{d.sources.filter(s=>s.target===target).map(s=><div className="row" key={s.id}><span>{d.assets.find(a=>a.id===s.asset)?.name} {s.page?`第 ${s.page} 页`:''} {s.paragraph}</span><IconButton icon={X} label="解除资料来源" onClick={()=>change(n=>{n.sources=n.sources.filter(x=>x.id!==s.id);})}/></div>)}<Field label="资料"><RefSelect collections={['assets']} value={asset} onChange={setAsset}/></Field><NumberField label="页码" value={page} min={1} onChange={setPage}/><Field label="段落 / 位置说明"><Input value={paragraph} onChange={setParagraph}/></Field><Button icon={Plus} disabled={!asset} onClick={()=>{change(n=>n.sources.push({id:crypto.randomUUID(),target,asset,page,paragraph}));setAsset('');}}>关联来源</Button></Section>;}

function validateFormShape(old:any,next:any){
 if(old&&typeof old==='object'&&!Array.isArray(old)){
  if(old.id&&next.id!==old.id)throw Error('稳定 ID 不可修改或删除');
  if(old.id&&old.key&&next.key!==old.key)throw Error('稳定 key 不可修改或删除');
  if(old.id&&old.kind&&Object.hasOwn(old,'initial')&&next.kind!==old.kind)throw Error('对象类型不可修改');
  if(old.source&&(!next.source||typeof next.source!=='object'))throw Error('来源结构不可删除');
  if(old.node?.check&&(!next.node?.check||!next.node.check.kind))throw Error('检定记录须保留 node.check 结构');
  for(const [k,v] of Object.entries(old)){const n=next[k];if(n===undefined||v===null||n===null)continue;if(isDraftNumber(v)&&isDraftNumber(n))continue;if(isDraftNumber(v)!==isDraftNumber(n)||Array.isArray(v)!==Array.isArray(n)||typeof v!==typeof n)throw Error('字段 '+k+' 的类型不正确');if(v&&typeof v==='object')validateFormShape(v,n);}
 }
}
