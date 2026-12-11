import {stringifyDraft} from './draft-json';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Trash,WarningCircle} from '@phosphor-icons/react';
import {Context,type UI} from './context';
import {api,ApiError,readModule,type ModuleSnapshot} from './api';
import {checkServerVersion,dismissVersionMismatch,getUiVersion,schedulePostOperationVersionCheck,useVersionMismatch} from './version-check';
import {VersionMismatchModal} from './version-mismatch-modal';
import {watchModuleChanges} from './module-changes';
import {frameParent} from './dsh-frame';
import {helpSuggestions} from './help-suggestions';
import {useDshWindow} from './dsh-window';
import type {BoardControls} from '../shared/panel-commands';
import {EditorHistory, editorURL, initialUI, readRoute} from './navigation';
import {rebaseDocument} from './rebase';
import {clearOmittedImages,copy,editDocument,editorDocument,references,type Catalog,type Collection,type Document,type Issue} from './model';
import {SaveQueue,type SaveState} from './save-queue';
import {Button,Field,Input,Modal,Textarea} from './controls';
import {Storyboard,type StoryboardSession} from './storyboard';
import {ImagePreview} from './image-preview';
import {ModuleExport} from './module-export';
import {ModuleImport} from './module-import';
import {TruthPanel} from './truth-panel';
import {preserveTruthFields} from '../shared/truth';
import {EditorChrome} from './editor-chrome';
import {ModuleHome,type ModuleListItem} from './module-home';
import {useEditorTheme} from './editor-theme';
import {useEditorPet} from './editor-pet';
import {cueDestination} from './storyboard-model';
const editSurfaces='form, dialog[open], .sb-inspector';
export default function App(){
 const [previewImages,setPreviewImages]=useState(false);
 const [exporting,setExporting]=useState(false);
 const [truthOpen,setTruthOpen]=useState(false),[truthSupported,setTruthSupported]=useState(false);
 const {theme,chooseTheme}=useEditorTheme();
 const {pet,choosePet}=useEditorPet();
 const [modules,setModules]=useState<ModuleListItem[]>([]);const [catalog,setCatalog]=useState<Catalog>();const [d,setDoc]=useState<Document>();const ref=useRef<Document|undefined>(undefined);const [ui,setUI]=useState<UI>(initialUI);const [issues,setIssues]=useState<Issue[]>([]);const [files,setFiles]=useState<any[]>([]);const [save,setSave]=useState<SaveState>('saved');const [error,setError]=useState('');const [loaded,setLoaded]=useState(false);const [creating,setCreating]=useState(false);const [importing,setImporting]=useState(false);const [title,setTitle]=useState('');const [summary,setSummary]=useState('');const [location,setLocation]=useState('');const [step,setStep]=useState(1);const [busy,setBusy]=useState(false);const [notice,setNotice]=useState('');const [deleting,setDeleting]=useState<{collection:Collection;id:string}>();const [deletingModule,setDeletingModule]=useState(false);const [deleteModuleInput,setDeleteModuleInput]=useState('');const [deleteModuleError,setDeleteModuleError]=useState('');const [deletingModuleBusy,setDeletingModuleBusy]=useState(false);const deletingModuleId=useRef<string|null>(null);const [buffersVersion,setBuffersVersion]=useState(0);
 const [encountersSupported,setEncountersSupported]=useState(false);
 const [storyboardSupported,setStoryboardSupported]=useState(false);
 const [waitingForInput,setWaitingForInput]=useState<string|null>(null);
 const versionCheck=useVersionMismatch();
 useEffect(()=>{
  const isModalTarget=(target:EventTarget|null)=>Boolean(target&&typeof (target as Element).closest==='function'&&(target as Element).closest('[data-version-mismatch-modal]'));
  const afterOperation=(event:Event)=>{
   if(!getUiVersion()||isModalTarget(event.target))return;
   schedulePostOperationVersionCheck();
  };
  const afterKey=(event:KeyboardEvent)=>{
   if(!getUiVersion()||isModalTarget(event.target))return;
   if(event.key==='Enter'||event.key==='Delete'||event.key==='Backspace'||((event.ctrlKey||event.metaKey)&&['z','y','s'].includes(event.key.toLowerCase()))){
    schedulePostOperationVersionCheck();
   }
  };
  const onFocus=()=>{if(getUiVersion())void checkServerVersion();};
  const onVisibility=()=>{if(getUiVersion()&&document.visibilityState==='visible')void checkServerVersion();};
  document.addEventListener('click',afterOperation,true);
  document.addEventListener('change',afterOperation,true);
  document.addEventListener('submit',afterOperation,true);
  document.addEventListener('pointerup',afterOperation,true);
  document.addEventListener('keydown',afterKey,true);
  window.addEventListener('focus',onFocus);
  document.addEventListener('visibilitychange',onVisibility);
  return()=>{
   document.removeEventListener('click',afterOperation,true);
   document.removeEventListener('change',afterOperation,true);
   document.removeEventListener('submit',afterOperation,true);
   document.removeEventListener('pointerup',afterOperation,true);
   document.removeEventListener('keydown',afterKey,true);
   window.removeEventListener('focus',onFocus);
   document.removeEventListener('visibilitychange',onVisibility);
  };
 },[]);
 const panelPage = loaded && catalog && !busy ? (d ? (storyboardSupported ? 'storyboard' : null) : 'home') : null;
 useEffect(()=>{
  const parent=frameParent();
  if (!parent) return;
  const suggestions = panelPage ? helpSuggestions(modules,d,ui) : [];
  window.parent.postMessage({channel:'solo-trpg-storyboard',type:'page',page:panelPage,theme,pet,suggestions},parent);
 },[panelPage,theme,pet,modules,d,ui]);
 const storyboardSessions=useRef(new Map<string,StoryboardSession>());
 const boardControls=useRef<BoardControls|null>(null);
 const savedBase=useRef<Document|undefined>(undefined);const conflict=useRef(false);
 const revision=useRef('');const buffers=useRef(new Set<string>());const [bufferCount,setBufferCount]=useState(0);const history=useRef<{past:Document[];future:Document[];group:string;time:number}>({past:[],future:[],group:'',time:0});const [tick,setTick]=useState(0);const queue=useRef<SaveQueue<Document,{issues:Issue[]}>>(null!);
 const editedForms=useRef(new WeakSet<Element>());
 const beforeInput=useRef<Document|undefined>(undefined);
 const captureInput=()=>{beforeInput.current=ref.current;};
 const trackInput=(event:React.SyntheticEvent)=>{
  const target=event.target as Element,surface=target.closest(editSurfaces);
  if(!surface)return;
  // Immediate edits go through the save queue. Staged form values live in the
  // mounted controls until the author submits or closes them.
  if(beforeInput.current!==ref.current)editedForms.current.delete(surface);
  else if(event.type==='change'||event.type==='click'&&target.closest('form button[type="button"]'))editedForms.current.add(surface);
 };
 const setBuffer=useCallback((id:string,dirty:boolean)=>{if(dirty)buffers.current.add(id);else buffers.current.delete(id);setBufferCount(buffers.current.size);},[]);
 const guard=useCallback((fn:()=>void,options?:{unmountsForm:boolean})=>{
  if(buffers.current.size&&!window.confirm('放弃尚未保存的输入？'))return false;
  if(buffers.current.size){buffers.current.clear();setBufferCount(0);if(!options?.unmountsForm)setBuffersVersion(v=>v+1);}
  fn();return true;
 },[]);
 const notify=useCallback((text:string)=>setNotice(text),[]);
 const loadList=useCallback(async()=>setModules(await api<ModuleListItem[]>('/modules')),[]);
 useEffect(()=>{const handler=(event:BeforeUnloadEvent)=>{if(queue.current?.dirty||buffers.current.size){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler);},[]);
 useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(''),4500);return()=>clearTimeout(t);}},[notice]);
 const [browserHistory]=useState(()=>new EditorHistory());
 const navigationRequest=useRef(0);
 const currentUI=useRef(ui);
 const showUI=useCallback((next:UI)=>{currentUI.current=next;setUI(next);},[]);
 const acceptSnapshot=useCallback((snapshot:ModuleSnapshot,mergeLocal=false)=>{
  const remote=editorDocument(snapshot.document);
  const next=mergeLocal?rebaseDocument(savedBase.current!,ref.current!,remote):remote;
  revision.current=snapshot.revision;savedBase.current=remote;conflict.current=false;
  ref.current=next;setDoc(next);
  if(snapshot.catalog)setCatalog(snapshot.catalog);
  setStoryboardSupported(snapshot.capabilities?.includes('storyboard')===true);
  setEncountersSupported(snapshot.capabilities?.includes('storyboard_encounters')===true);
  setTruthSupported(snapshot.capabilities?.includes('storyboard_truth')===true);
  setIssues(snapshot.issues);setFiles(snapshot.files);
  setWaitingForInput(null);
  // Old full-document undo entries could write over another author's changes.
  history.current={past:mergeLocal?[remote]:[],future:[],group:'',time:0};
  setTick(v=>v+1);setError('');setSave('saved');
  if(mergeLocal)queue.current.enqueue(next);
 },[]);
 const navigate=useCallback(async(id:string|undefined,next:UI,mode:'push'|'pop'|'initial')=>{
  const request=++navigationRequest.current;
  try {
   if(id!==ref.current?.id){
    setBusy(true);
    if(queue.current && !await queue.current.flush())throw Error('当前模组尚未保存，请重试。');
    if(request!==navigationRequest.current)return;
    if(id){
     const result=await readModule(id);
     if(request!==navigationRequest.current)return;
     acceptSnapshot(result);
     queue.current=new SaveQueue(async value=>{
      try{
       const saved=await api(`/modules/${value.id}`,{method:'PUT',headers:{'If-Match':'"'+revision.current+'"'},body:stringifyDraft(value)});
       revision.current=saved.revision;savedBase.current=value;conflict.current=false;
       return saved;
      }catch(error){
       if(error instanceof ApiError&&error.status===409)conflict.current=true;
       throw error;
      }
     },(state,error,result)=>{
      setSave(state);setError(error);
      if(result)setIssues(result.issues);
     });
    }else{
     const list=await api<ModuleListItem[]>('/modules');
     if(request!==navigationRequest.current)return;
     setModules(list);ref.current=undefined;setDoc(undefined);queue.current=null!;setError('');
    }
   }
   showUI(next);
   setDeleting(undefined);setDeletingModule(false);setDeleteModuleInput('');setDeleteModuleError('');setCreating(false);setImporting(false);
   browserHistory.commit(ref.current?editorURL(ref.current,next):'/',mode==='push'?'push':'replace',next);
   return true;
  }catch(error){
   if(request!==navigationRequest.current)return;
   setError(String(error));
   if(mode==='pop')browserHistory.restore();
   if(mode==='initial')browserHistory.commit('/','replace');
  }finally{
   if(request===navigationRequest.current)setBusy(false);
  }
 },[browserHistory,showUI,acceptSnapshot]);
 const scope=loaded&&!busy&&catalog?(d?.id??null):undefined;
 useEffect(()=>{
  if(scope===undefined||typeof window.EventSource!=='function')return;
  return watchModuleChanges(scope,async(announced,signal)=>{
   if(scope===null){
    const list=await api<ModuleListItem[]>('/modules',{signal});
    if(!signal.aborted&&!ref.current)setModules(list);
    return true;
   }
   const currentQueue=queue.current,base=revision.current;
   if(ref.current?.id!==scope)return true;
   if(announced==='deleted'){
    if(deletingModuleId.current===scope)return true;
    const targetTitle=ref.current.title||'未命名模组';
    await currentQueue?.discard();
    if(signal.aborted||ref.current?.id!==scope)return true;
    buffers.current.clear();setBufferCount(0);setWaitingForInput(null);
    setDeleting(undefined);setDeletingModule(false);setDeleteModuleInput('');setDeleteModuleError('');
    setPreviewImages(false);setExporting(false);setTruthOpen(false);
    storyboardSessions.current.forEach((_,k)=>{if(k.startsWith(scope+':'))storyboardSessions.current.delete(k);});
    ref.current=undefined;setDoc(undefined);queue.current=null!;savedBase.current=undefined;revision.current='';conflict.current=false;
    setError('');setSave('saved');showUI(initialUI);
    browserHistory.commit('/','replace',initialUI);
    setModules(list=>list.filter(item=>item.id!==scope));
    notify(`模组「${targetTitle}」已被删除`);
    try{const list=await api<ModuleListItem[]>('/modules',{signal});if(!signal.aborted&&!ref.current)setModules(list);}catch{}
    return true;
   }
   if(base===announced){setWaitingForInput(null);return true;}
   const hasPendingInput=()=>{
    const staged=buffers.current.size>0||Array.from(document.querySelectorAll(editSurfaces)).some(surface=>editedForms.current.has(surface));
    setWaitingForInput(staged?scope:null);
    return staged||currentQueue.state==='saving';
   };
   if(hasPendingInput())return false;
   const latest=await readModule(scope,signal);
   if(signal.aborted||queue.current!==currentQueue||ref.current?.id!==scope)return true;
   if(hasPendingInput()||revision.current!==base)return false;
   if(latest.revision!==base){
    try{acceptSnapshot(latest,currentQueue.dirty);}
    catch(error){conflict.current=true;setSave('failed');setError(String(error));}
   }
   return true;
  });
 },[scope,acceptSnapshot]);
 useEffect(()=>{
  const parent=frameParent();
  if(!parent)return;
  const receive=async(event:MessageEvent)=>{
   const channel='solo-trpg-storyboard';
   if(event.source!==window.parent||event.origin!==parent||event.data?.channel!==channel||event.data.type!=='open_created_module')return;
   const {id,args}=event.data.call;
   let opened=false;
   if(typeof args?.module_id==='string'&&catalog&&!ref.current&&!busy){
    if(!creating&&!importing)opened=await navigate(args.module_id,initialUI,'push')===true;
    // Keep the new card accessible if a form is open or the detail request failed.
    if(!opened&&!ref.current)try{await loadList();}catch(error){setError(String(error));}
   }
   window.parent.postMessage({channel,type:'reply',result:{id,value:{opened}}},parent);
  };
  window.addEventListener('message',receive);
  return()=>window.removeEventListener('message',receive);
 },[catalog,busy,creating,navigate,loadList]);
 useEffect(()=>{
  let ready=false,active=true;
  const follow=(initial=false)=>{
   if(!ready)return;
   ++navigationRequest.current;
   if(!initial && browserHistory.atCurrentEntry()){setBusy(false);return;}
   const route=readRoute(window.location,initial?undefined:window.history.state?.ui);
   const accepted=guard(()=>void navigate(route?.id,route?.ui??initialUI,initial?'initial':'pop'));
   if(!accepted){setBusy(false);browserHistory.restore();}
  };
  const pop=()=>follow();
  window.addEventListener('popstate',pop);
  Promise.all([api<Catalog>('/catalog'),api<ModuleListItem[]>('/modules')]).then(([c,m])=>{
   if(!active)return;
   setCatalog(c);setModules(m);setLoaded(true);ready=true;follow(true);
  }).catch(error=>{if(active){setError(String(error));setLoaded(true);}});
  return()=>{active=false;++navigationRequest.current;window.removeEventListener('popstate',pop);};
 },[browserHistory,guard,navigate]);
 // Edits can remove the active phase. Correct the current entry without adding an editor action to Back.
 const url=d?editorURL(d,ui):'/';
 useEffect(()=>{
  if(d && browserHistory.atCurrentEntry() && window.location.hash.slice(1)!==url)
   browserHistory.commit(url,'replace',ui);
 },[d,ui,url,browserHistory]);
 const openModule=(id:string)=>navigate(id,initialUI,'push');
 const change=useCallback((fn:(draft:Document)=>void,group='')=>{
  const current=ref.current;
  if(!current)return;
  const next=editDocument(current,fn);
  if(next===current)return;
  const h=history.current,now=Date.now();
  if(!group||h.group!==group||now-h.time>900){
   h.past.push(current);
   if(h.past.length>80)h.past.shift();
  }
  h.future=[];h.group=group;h.time=now;
  ref.current=next;setDoc(next);setTick(t=>t+1);queue.current.enqueue(next);
 },[]);
 const patch=useCallback((c:Collection,id:string,value:Record<string,any>)=>change(n=>{const row=n[c].find(x=>x.id===id);if(row)Object.assign(row,value);},c+id),[change]);
 const go=useCallback((patch:Partial<UI>)=>guard(()=>{
  const next={...currentUI.current,...patch};
  if(ref.current)browserHistory.commit(editorURL(ref.current,next),'push',next);
  showUI(next);
 }),[browserHistory,guard,showUI]);
 const remove=useCallback((collection:Collection,id:string)=>guard(()=>setDeleting({collection,id})),[guard]);
 const undo=useCallback((redo=false)=>guard(()=>{const h=history.current,from=redo?h.future:h.past,to=redo?h.past:h.future;if(!from.length||!ref.current)return;to.push(ref.current);const next=copy(from.pop()!);clearOmittedImages(next,ref.current);preserveTruthFields(next,ref.current,true);h.group='';ref.current=next;setDoc(next);setTick(t=>t+1);queue.current.enqueue(next);}),[guard]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!['INPUT','TEXTAREA'].includes((e.target as HTMLElement).tagName)){e.preventDefault();undo(e.shiftKey);}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[undo]);
 const refreshFiles=async()=>{const id=ref.current?.id;if(id){const result=await api(`/modules/${id}`);if(ref.current?.id===id)setFiles(result.files);}};
 const retrySave=async()=>{
  const currentQueue=queue.current;
  try{
   if(conflict.current&&ref.current&&savedBase.current){
    const id=ref.current.id,base=savedBase.current;
    const latest=await readModule(id);
    if(ref.current?.id!==id||currentQueue!==queue.current)throw Error('窗口已切换模组');
    if(conflict.current&&base===savedBase.current&&currentQueue.state!=='saving')acceptSnapshot(latest,true);
   }
   return await currentQueue.retry();
  }catch(error){setError(String(error));setSave('failed');return false;}
 };
 const epoch=useMemo(()=>crypto.randomUUID(),[d,ui,busy,creating,importing,deletingModule,bufferCount,buffersVersion,save,error]);
 useDshWindow({epoch,board:boardControls,
  status:()=>({module_id:ref.current?.id??null,revision:ref.current?revision.current:null,busy:busy||!catalog,
   editing_form:creating||importing||Boolean(deleting||deletingModule||exporting||truthOpen||previewImages||boardControls.current?.editing),
   save_state:ref.current?save:null,dirty:queue.current?.dirty??false,pending_buffers:buffers.current.size,
   error:error||null,conflict:Boolean(ref.current&&conflict.current),
   can_undo:Boolean(ref.current&&history.current.past.length),can_redo:Boolean(ref.current&&history.current.future.length)}),
  navigate:id=>navigate(id,initialUI,'push'),
  edit:async action=>{
   const q=queue.current;
   if(!q||!ref.current)throw Error('请先打开模组');
   if(action==='retry'){
    if(!await retrySave())throw Error(q.error||'重试保存失败，请重新读取窗口状态');
    return;
   }
   if(conflict.current||q.state==='failed')throw Error('请先重试保存并处理冲突');
   if(action==='undo'||action==='redo'){
    if(!(action==='undo'?history.current.past:history.current.future).length)throw Error('没有可'+(action==='undo'?'撤销':'重做')+'的窗口编辑');
    undo(action==='redo');
   }
   if(!await q.flush())throw Error(q.error||'未能保存窗口修改');
  }});
 const create=async()=>{setBusy(true);setError('');try{const n=await api<Document>('/modules',{method:'POST',body:stringifyDraft({title,summary,location})});setCreating(false);setStep(1);setTitle('');setSummary('');setLocation('');await loadList();await openModule(n.id);}catch(e){setError(String(e));}finally{setBusy(false);}};
 const openDeleteModule=()=>{setDeleteModuleInput('');setDeleteModuleError('');setDeletingModule(true);};
 const closeDeleteModule=()=>{if(deletingModuleBusy)return;setDeletingModule(false);setDeleteModuleInput('');setDeleteModuleError('');};
 const confirmDeleteModule=async()=>{
  const target=ref.current;
  if(!target||deletingModuleBusy)return;
  const targetTitle=target.title||'未命名模组';
  if(deleteModuleInput!==targetTitle)return;
  setDeletingModuleBusy(true);setDeleteModuleError('');deletingModuleId.current=target.id;
  try{
   await queue.current?.discard();
   await api('/modules/'+encodeURIComponent(target.id),{method:'DELETE'});
   buffers.current.clear();setBufferCount(0);setWaitingForInput(null);
   setDeleting(undefined);setDeletingModule(false);setDeleteModuleInput('');setDeleteModuleError('');
   setPreviewImages(false);setExporting(false);setTruthOpen(false);
   storyboardSessions.current.forEach((_,k)=>{if(k.startsWith(target.id+':'))storyboardSessions.current.delete(k);});
   ref.current=undefined;setDoc(undefined);queue.current=null!;savedBase.current=undefined;revision.current='';conflict.current=false;
   setError('');setSave('saved');showUI(initialUI);
   browserHistory.commit('/','replace',initialUI);
   setModules(list=>list.filter(item=>item.id!==target.id));
   notify(`已删除模组「${targetTitle}」`);
   try{await loadList();}catch{}
  }catch(e){
   setDeleteModuleError(e instanceof Error?e.message:String(e));
  }finally{
   deletingModuleId.current=null;setDeletingModuleBusy(false);
  }
 };
 const back=()=>guard(()=>void navigate(undefined,initialUI,'push'));
 const moduleTitle=d?.title||'未命名模组';
 const editorChrome=<EditorChrome theme={theme} onThemeChange={chooseTheme} pet={pet} onPetChange={choosePet}
  activeModule={d && catalog ? {
   title:moduleTitle, save, onBack:back, onExport:()=>setExporting(true), onPreviewImages:()=>setPreviewImages(true),
   onDeleteModule:openDeleteModule,
   onTruth:truthSupported ? ()=>setTruthOpen(true) : undefined,
   onUndo:history.current.past.length ? ()=>undo() : undefined, onRedo:history.current.future.length ? ()=>undo(true) : undefined,
  } : undefined}/>;
 const createModal=creating&&<Modal title="创建模组" close={()=>setCreating(false)}><ol className="creation-steps" aria-label="创建进度">{['模组','首个地点'].map((label,i)=><li key={label} aria-current={step===i+1?'step':undefined} className={step>=i+1?'active':''}><span>{i+1}</span>{label}</li>)}</ol>{step===1?<><Field label="模组名称"><Input key="module-name" autoFocus value={title} onChange={setTitle}/></Field><Field label="简介（可选）"><Textarea value={summary} onChange={setSummary}/></Field><Button variant="primary" disabled={!title.trim()} onClick={()=>setStep(2)}>下一步</Button></>:<><Field label="首个地点名称"><Input key="first-location" autoFocus value={location} onChange={setLocation}/></Field><div className="row"><Button onClick={()=>setStep(1)}>上一步</Button><Button variant="primary" disabled={!location.trim()||busy} onClick={()=>void create()}>{busy?'正在创建…':'创建'}</Button></div></>}{error&&<p className="error" role="alert">{error}</p>}</Modal>;
 const importModal=importing&&<ModuleImport modules={modules} close={()=>setImporting(false)} onImported={async result=>{
  setImporting(false);
  await loadList();
  await openModule(result.id);
  notify(result.issues.length?`已导入新模组「${result.title}」（含 ${result.issues.length} 项待完善提示）`:`已导入新模组「${result.title}」`);
 }}/>;
 const versionMismatchModal=versionCheck.open&&versionCheck.mismatch&&<VersionMismatchModal mismatch={versionCheck.mismatch} close={dismissVersionMismatch}/>;
 if(!d||!catalog)return <ModuleHome theme={theme} editorChrome={editorChrome} modules={modules}
  loaded={loaded} available={!!catalog} busy={busy} error={error}
  onOpen={openModule} onCreate={()=>setCreating(true)} onImport={()=>setImporting(true)}>{createModal}{importModal}{versionMismatchModal}{notice&&<div role="status" className="toast">{notice}</div>}</ModuleHome>;
 const deps=deleting?references(d,deleting.id):[];
 const ctx={storyboardSupported,encountersSupported,truthSupported,storyboardSessions:storyboardSessions.current,flushSave:()=>queue.current.flush(),d,catalog,ui,issues,files,change,patch,go,remove,guard,setBuffer,notify,refreshFiles};
 return <Context.Provider value={ctx}><div inert={busy} className="app app--compact app--storyboard"
  onChangeCapture={captureInput} onChange={trackInput} onSubmitCapture={captureInput} onSubmit={trackInput}
  onClickCapture={captureInput} onClick={trackInput}><main className="workspace">
 {error&&<div role="alert" className="save-error"><WarningCircle size={20}/><span>{error}</span><Button onClick={()=>void retrySave()}>{conflict.current?'读取最新并重试修改':'重试保存'}</Button></div>}
 {(bufferCount>0||waitingForInput===d.id)&&<div className="buffer-warning" role="status">
  {bufferCount>0&&<span>{bufferCount} 处输入尚未提交。 </span>}
  {waitingForInput===d.id&&'模组已有更新，提交或关闭当前编辑后会自动同步。'}
 </div>}
 <div className="page" key={d.id+buffersVersion}>{storyboardSupported?<Storyboard moduleHeader={editorChrome} controls={boardControls}/>:<><header className="sb-masthead">{editorChrome}</header><div className="sb-unavailable" role="alert"><p>当前编辑器服务不支持故事板，请更新服务后刷新。</p></div></>}</div></main>
 {previewImages&&<ImagePreview close={()=>setPreviewImages(false)}/>}
 {truthOpen&&truthSupported&&<TruthPanel key={d.id} close={()=>setTruthOpen(false)}/>}
 {exporting&&<ModuleExport key={d.id} id={d.id} close={()=>setExporting(false)} prepare={async(purpose)=>{
   const pending=Boolean(buffers.current.size)||!await queue.current.flush();
   if(pending && purpose!=='preview')throw Error('请先保存当前修改，再导出模组。');
   if(!savedBase.current)throw Error('当前模组尚未保存');
   return {revision:revision.current,document:copy(savedBase.current),useSavedRevision:pending};
 }}/> }
 {deleting&&<Modal title={deps.length?'仍有关联':'确认删除'} close={()=>setDeleting(undefined)}>{deps.length?<><p>请先解除或替换以下引用，再删除记录。关联内容会保留。</p><div className="dependency-list">{deps.map((r,i)=>{
 const row=r.collection==='settings'?undefined:d[r.collection].find(x=>x.id===r.id);
 const destination=row&&cueDestination(d,r.collection,row);
 return destination?<Button key={i} onClick={()=>{setDeleting(undefined);go(destination);}}>{r.name}</Button>:<span key={i}>{r.name}</span>;
})}</div></>:<><p className="delete-target">{d[deleting.collection].find(r=>r.id===deleting.id)?.name||d[deleting.collection].find(r=>r.id===deleting.id)?.title||'所选记录'}</p><Button variant="danger" onClick={()=>{change(n=>{n[deleting.collection]=n[deleting.collection].filter(x=>x.id!==deleting.id);});setDeleting(undefined);}}>确认删除</Button></>}</Modal>}
 {deletingModule&&<Modal title="删除模组" close={closeDeleteModule}><form onSubmit={e=>{e.preventDefault();if(deleteModuleInput===moduleTitle&&!deletingModuleBusy)void confirmDeleteModule();}}><p>此操作将永久删除整个模组及其全部记录、资料与导出文件，无法撤销。</p><p className="delete-target">请输入完整模组名称以确认删除：<strong>{moduleTitle}</strong></p><Field label="模组名称"><Input autoFocus autoComplete="off" value={deleteModuleInput} placeholder={moduleTitle} disabled={deletingModuleBusy} onChange={setDeleteModuleInput}/></Field>{deleteModuleError&&<p className="error" role="alert">{deleteModuleError}</p>}<div className="row end"><Button disabled={deletingModuleBusy} onClick={closeDeleteModule}>取消</Button><Button type="submit" icon={Trash} variant="danger" disabled={deleteModuleInput!==moduleTitle||deletingModuleBusy}>{deletingModuleBusy?'正在删除…':'确认删除模组'}</Button></div></form></Modal>}
 {versionMismatchModal}
 {notice&&<div role="status" className="toast">{notice}</div>}
 </div></Context.Provider>;
}
