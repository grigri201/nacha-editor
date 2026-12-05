import {useEffect,useRef,useState} from 'react';
import {BookOpen,ImageSquare,Export,ArrowClockwise,ArrowLeft,ArrowUUpLeft,ArrowUUpRight,Gear,Trash} from '@phosphor-icons/react';
import {Button,IconButton} from './controls';
import type {SaveState} from './save-queue';
import {editorThemes,type EditorTheme} from './editor-theme';
import type {EditorPet} from './editor-pet';

type ModuleControls={
 title:string;save:SaveState;onExport:()=>void;onPreviewImages:()=>void;onBack:()=>void;
 onDeleteModule?:()=>void;onTruth?:()=>void;onUndo?:()=>void;onRedo?:()=>void;
};
type Props={
 theme:EditorTheme;onThemeChange:(theme:EditorTheme)=>void;
 pet:EditorPet;onPetChange:(pet:EditorPet)=>void;
 activeModule?:ModuleControls;
};

export function EditorChrome({theme,onThemeChange,pet,onPetChange,activeModule}:Props){
 const [open,setOpen]=useState(false);
 const group=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  if(!open)return;
  const outside=(event:PointerEvent)=>{if(!group.current?.contains(event.target as Node))setOpen(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);trigger.current?.focus();}};
  document.addEventListener('pointerdown',outside);
  window.addEventListener('keydown',escape);
  return ()=>{document.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',escape);};
 },[open]);
 const status=activeModule && {saved:'已保存',saving:'保存中',failed:'保存失败'}[activeModule.save];
 return <div className="editor-chrome">
  {activeModule && <h1 title={activeModule.title}>{activeModule.title}</h1>}
  <div className="editor-commands" ref={group}>
   <button type="button" ref={trigger} className="icon-btn" aria-label="Config" title="Config" aria-expanded={open} aria-controls="editor-commands" onClick={()=>setOpen(v=>!v)}><Gear size={19}/></button>
   <div id="editor-commands" hidden={!open}>
    <label className="editor-theme-picker">Theme<select value={theme} onChange={e=>onThemeChange(e.target.value==='dsh'?'dsh':'coc')}>
     {editorThemes.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
    </select></label>
    <label className="editor-theme-picker">宠物<select name="pet" value={pet} onChange={e=>onPetChange(e.target.value==='quill'?'quill':'blue-whale')}>
     <option value="quill">魔法笔</option><option value="blue-whale">蓝色大肥鱼</option>
    </select></label>
    <div className="row">
     <IconButton icon={ImageSquare} label="模组配图预览" disabled={!activeModule} onClick={()=>{setOpen(false);activeModule?.onPreviewImages();}}/>
     <IconButton icon={ArrowClockwise} label="刷新模组" onClick={()=>window.location.reload()}/>
     <IconButton icon={ArrowUUpLeft} label="撤销（⌘/Ctrl+Z）" disabled={!activeModule?.onUndo} onClick={activeModule?.onUndo}/>
     <IconButton icon={ArrowUUpRight} label="重做（⌘/Ctrl+Shift+Z）" disabled={!activeModule?.onRedo} onClick={activeModule?.onRedo}/>
    </div>
    {activeModule?.onDeleteModule && <div className="editor-commands-danger">
     <Button icon={Trash} variant="danger" onClick={()=>{setOpen(false);activeModule.onDeleteModule!();}}>删除模组</Button>
    </div>}
   </div>
  </div>
  {activeModule && <>
   <IconButton icon={ArrowLeft} className="icon-btn editor-back" label="返回模组列表" onClick={activeModule.onBack}/>
   {activeModule.onTruth&&<button type="button" className="btn editor-truth" onClick={activeModule.onTruth} aria-haspopup="dialog"><BookOpen size={17} aria-hidden/>真相</button>}
   <IconButton icon={Export} label="导出模组" onClick={activeModule.onExport}/>
   <span className={'editor-save '+activeModule.save} role="status" aria-label={status} title={status}/>
  </>}
 </div>;
}
