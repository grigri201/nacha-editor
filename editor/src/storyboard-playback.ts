import {useCallback,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {activeAt,speechAt,type Schedule,type Stop} from './storyboard-speech';

const MINUTE_MS=2000;
type Run={schedule:Schedule;minute:number;choices:Map<number,string>;status:'playing'|'paused'|'choosing'|'complete';
 remaining:number;prompt?:Stop};

// Resolve gaps immediately and pause before playing any mutually exclusive dialogue.
function enter(run:Run,minute:number,skipPoint=false):Run{
 const {schedule,choices}=run;
 const prompt=schedule.stops.find(s=>s.branches.size&&s.choiceMinute===minute&&!choices.has(s.minute));
 if(prompt)return {...run,minute,prompt,status:'choosing'};
 if(activeAt(schedule,minute,choices).length)return {...run,minute,prompt:undefined,status:'playing',remaining:MINUTE_MS};
 if(!skipPoint&&schedule.stops.some(s=>s.minute===minute))return {...run,minute,prompt:undefined,status:'playing',remaining:1000};
 const next=schedule.stops.find(s=>s.minute>minute);
 return next?enter(run,next.minute):{...run,minute,prompt:undefined,status:'complete'};
}
function step(run:Run){
 if(activeAt(run.schedule,run.minute,run.choices).length)return enter(run,run.minute+1);
 return enter(run,run.minute,true);
}
export function useStoryboardPlayback(schedule:Schedule){
 const [run,setRun]=useState<Run|null>(null);
 const state=run?.schedule===schedule?run:null;
 const deadline=useRef(0);
 const stop=useCallback(()=>setRun(null),[]);
 useLayoutEffect(()=>{stop();},[schedule,stop]);
 useLayoutEffect(()=>{
  if(state?.status!=='playing')return;
  deadline.current=Date.now()+state.remaining;
  const timer=setTimeout(()=>{
   let late=Math.max(0,Date.now()-deadline.current);
   let next=step(state);
   while(next.status==='playing'&&late>=next.remaining){late-=next.remaining;next=step(next);}
   if(next.status==='playing')next={...next,remaining:next.remaining-late};
   setRun(current=>current===state?next:current);
  },state.remaining);
  return ()=>clearTimeout(timer);
 },[state]);
 const minute=state?.minute;
 const active=useMemo(()=>minute===undefined||state?.status==='complete'?[]:activeAt(schedule,minute,state?.choices),
  [schedule,minute,state?.choices,state?.status==='complete']);
 const frame=useMemo(()=>minute===undefined?undefined:speechAt(active,minute),[active,minute]);
 const marker=state?.prompt??(minute===undefined?undefined:schedule.stops.filter(s=>s.minute<=minute).at(-1));
 return {
  minute,status:state?.status,marker,frame,active,
  play:(start?:number)=>{
   const first=schedule.stops[0];
   if(first)setRun(enter({schedule,choices:new Map(),minute:first.minute,status:'playing',remaining:0},start??first.minute));
  },
  choose:(branch:string)=>setRun(s=>{
   if(!s?.prompt||(branch&&!s.prompt.branches.has(branch)))return s;
   const choices=new Map(s.choices).set(s.prompt.minute,branch);
   return enter({...s,choices},s.minute,true);
  }),
  pause:()=>{const remaining=Math.max(0,deadline.current-Date.now());setRun(s=>s?.status==='playing'?{...s,status:'paused',remaining}:s);},
  resume:()=>setRun(s=>s?.status==='paused'?{...s,status:'playing'}:s),stop,
 };
}
