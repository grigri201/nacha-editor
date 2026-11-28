import {useLayoutEffect,useReducer,useRef} from 'react';
import {CARD_WIDTH,type Point} from './storyboard-model';

export type MotionTarget=Point&{actor:boolean;linked:boolean;height:number};
type Body=Point&{vx:number;vy:number};
type Driver={entity:string;position:Point};
type Status='playing'|'paused'|'complete'|undefined;
const rest=(point:Point):Body=>({x:point.x,y:point.y,vx:0,vy:0});

/** Integrate in short world-space steps so cards and their SVG links share a single pose. */
function advance(bodies:Map<string,Body>,targets:Map<string,MotionTarget>,driver:Driver|null,dt:number,contact:number){
 const actors:Array<{id:string;body:Body;height:number}>=[];
 let moving=false;
 const damping=Math.exp(-17*dt);
 for(const [id,goal] of targets){
  const body=bodies.get(id)!;
  if(id===driver?.entity)Object.assign(body,rest(driver.position));
  else{
   body.vx=(body.vx+(goal.x-body.x)*120*dt)*damping;
   body.vy=(body.vy+(goal.y-body.y)*120*dt)*damping;
  }
  if(goal.actor)actors.push({id,body,height:goal.height});
 }
 for(let i=0;i<actors.length;i++){
  const a=actors[i];
  for(let j=0;j<i;j++){
   const b=actors[j],dx=a.body.x-b.body.x,dy=a.body.y-b.body.y+(a.height-b.height)/2;
   const overlapX=CARD_WIDTH+22-Math.abs(dx),overlapY=(a.height+b.height)/2+22-Math.abs(dy);
   if(overlapX<=0||overlapY<=0)continue;
   const horizontal=overlapX<overlapY;
   const impulse=(horizontal?Math.sign(dx)||1:Math.sign(dy)||1)*Math.min(overlapX,overlapY)*800*dt*contact;
   const axis=horizontal?'vx':'vy';
   if(a.id!==driver?.entity)a.body[axis]+=impulse*(b.id===driver?.entity?1:.5);
   if(b.id!==driver?.entity)b.body[axis]-=impulse*(a.id===driver?.entity?1:.5);
  }
 }
 for(const body of bodies.values()){
  body.x+=body.vx*dt;body.y+=body.vy*dt;
  if(Math.hypot(body.vx,body.vy)>1)moving=true;
 }
 return moving;
}

export function useStoryboardMotion(targets:Map<string,MotionTarget>,driver:Driver|null,status:Status,minute:number,reset:number){
 const bodies=useRef(new Map<string,Body>());
 const previous=useRef({driver,status,minute,reset,targets});
 const clock=useRef({frame:0,time:undefined as number|undefined,elapsed:0});
 const [,draw]=useReducer((frame:number)=>frame+1,0);
 useLayoutEffect(()=>()=>window.cancelAnimationFrame(clock.current.frame),[]);
 useLayoutEffect(()=>{
  const last=previous.current;
  previous.current={driver,status,minute,reset,targets};
  const state=bodies.current,timer=clock.current;
  const playing=status==='playing',seek=last.minute!==minute&&!playing;
  const interactive=driver!==null||last.driver!==null;
  const stopped=last.status!==undefined&&status===undefined;
  const animate=!seek&&!stopped&&last.reset===reset&&(playing||interactive||status==='paused');
  for(const id of state.keys())if(!targets.has(id))state.delete(id);
  for(const [id,goal] of targets){
   if(!animate||!state.has(id))state.set(id,rest(goal));
  }
  if(driver&&state.has(driver.entity))Object.assign(state.get(driver.entity)!,rest(driver.position));
  // The free card's grid-snap animation supplies its own last frame.
  if(last.driver&&!driver){
   const goal=targets.get(last.driver.entity);
   if(goal&&!goal.linked)state.set(last.driver.entity,rest(goal));
  }
  draw();
  if(!animate||status==='paused'&&!interactive||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
   window.cancelAnimationFrame(timer.frame);timer.frame=0;timer.time=undefined;
   if(animate&&(interactive||status!=='paused')){
    for(const [id,goal] of targets)state.set(id,rest(id===driver?.entity?driver.position:goal));
    if(driver)for(let i=0;i<90;i++)advance(state,targets,driver,1/90,1);
   }
   return;
  }
  timer.elapsed=0;
  // Pointer events update the driver without cancelling the pending display frame.
  if(timer.frame)return;
  const tick=(time:number)=>{
   const {targets,driver}=previous.current;
   const delta=Math.max(1,Math.min(48,timer.time===undefined?16:time-timer.time));
   timer.time=time;timer.elapsed+=delta;
   const steps=Math.ceil(delta/8);
   // Once travel is almost over, ease out contact so even actors trading places reach their targets.
   const contact=driver?1:Math.max(0,Math.min(1,(1000-timer.elapsed)/400));
   let moving=false;
   for(let i=0;i<steps;i++)moving=advance(state,targets,driver,delta/1000/steps,contact)||moving;
   const arriving=!driver&&[...targets].some(([id,goal])=>{
    const body=state.get(id)!;
    return Math.hypot(body.x-goal.x,body.y-goal.y)>.5;
   });
   if((moving||arriving||timer.elapsed<64)&&timer.elapsed<1800)timer.frame=window.requestAnimationFrame(tick);
   else{
    timer.frame=0;timer.time=undefined;
    if(!driver)for(const [id,goal] of targets)state.set(id,rest(goal));
   }
   draw();
  };
  timer.frame=window.requestAnimationFrame(tick);
 },[targets,driver,status,minute,reset]);
 return bodies.current;
}
