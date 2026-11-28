import {useLayoutEffect,useRef,useState,type KeyboardEvent} from 'react';
import {CaretLeft,CaretRight,Plus} from '@phosphor-icons/react';
import type {Row} from './model';

type PhaseListProps={
 phases:Row[];
 currentId?:string;
 onSelect:(phase:Row)=>void;
 onSettings:()=>void;
 onAdd:()=>void;
};

export function StoryboardPhaseList({phases,currentId,onSelect,onSettings,onAdd}:PhaseListProps){
 const area=useRef<HTMLDivElement>(null);
 const viewport=useRef<HTMLDivElement>(null);
 const track=useRef<HTMLDivElement>(null);
 const [overflow,setOverflow]=useState(false);
 const [edges,setEdges]=useState({left:false,right:false});

 // Compare the content with the space available before reserving the arrow buttons.
 useLayoutEffect(()=>{
  const available=area.current!,content=track.current!;
  const measure=()=>setOverflow(content.offsetWidth>available.clientWidth);
  const observer=new ResizeObserver(measure);
  observer.observe(available);
  observer.observe(content);
  measure();
  return ()=>observer.disconnect();
 },[]);

 useLayoutEffect(()=>{
  const list=viewport.current!;
  const measure=()=>{
   const left=list.scrollLeft>1;
   const right=list.scrollWidth-list.clientWidth-list.scrollLeft>1;
   setEdges(old=>old.left===left&&old.right===right?old:{left,right});
  };
  const observer=new ResizeObserver(measure);
  observer.observe(list);
  observer.observe(track.current!);
  list.addEventListener('scroll',measure,{passive:true});
  measure();
  return ()=>{observer.disconnect();list.removeEventListener('scroll',measure);};
 },[overflow]);

 useLayoutEffect(()=>{
  track.current?.querySelector('.active')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
 },[currentId,overflow]);

 function page(direction:number){
  const list=viewport.current!;
  list.scrollBy({left:direction*list.clientWidth*0.8});
 }
 function navigate(event:KeyboardEvent<HTMLButtonElement>,index:number){
  const last=phases.length-1;
  let next:number;
  switch(event.key){
   case 'ArrowLeft':next=Math.max(0,index-1);break;
   case 'ArrowRight':next=Math.min(last,index+1);break;
   case 'Home':next=0;break;
   case 'End':next=last;break;
   default:return;
  }
  event.preventDefault();
  onSelect(phases[next]);
  track.current?.querySelectorAll('button')[next]?.focus();
 }

 return <nav className="sb-phases" aria-label="故事幕">
  <div ref={area} className="sb-phase-area" data-overflow={overflow}>
   <button className="sb-phase-arrow" aria-label="向左滚动幕列表" title="向左滚动幕列表" hidden={!overflow||!edges.left} onClick={()=>page(-1)}><CaretLeft aria-hidden size={15}/></button>
   <div className="sb-phase-viewport" ref={viewport}>
    <div className="sb-phase-track" ref={track}>{phases.map((row,i)=>{
     const active=row.id===currentId;
     return <div className={'sb-phase'+(active?' active':'')} key={row.id}>
      <button aria-current={active?'step':undefined} aria-label={`第 ${i+1} 幕：${row.name}`} title={active?'本幕设置':row.name}
       aria-haspopup={active?'dialog':undefined} onClick={()=>active?onSettings():onSelect(row)} onKeyDown={event=>navigate(event,i)}>
       <span>{row.type==='act'?i+1:row.type==='prologue'?'序':'间'}</span><b>{row.name}</b>
      </button>
     </div>;
    })}</div>
   </div>
   <button className="sb-phase-arrow" aria-label="向右滚动幕列表" title="向右滚动幕列表" hidden={!overflow||!edges.right} onClick={()=>page(1)}><CaretRight aria-hidden size={15}/></button>
  </div>
  <div className="sb-phase add"><button aria-label="新建一幕" title="新建一幕" onClick={onAdd}><span><Plus size={22} aria-hidden/></span></button></div>
 </nav>;
}
