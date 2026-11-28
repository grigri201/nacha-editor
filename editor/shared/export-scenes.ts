import {belongsToPhase,rows,type Row} from './authoring-queries.js';
import {firstTriggerMinute,sceneLinkRules,type SceneLinkRule} from './scene-link-rules.js';
import {conditionAtLocation,sceneObjects,type SceneObject} from './scene-objects.js';
import {storyboardRoute} from './storyboard-route.js';
import {moduleMinute} from '../src/time.js';

type Passage = {to:string;distance:bigint|null};

/** At each stop, find the nearest unread scene. Already read scenes can be crossed on the way. */
function readingOrder(locations:Row[],paths:Row[],phase:string,start:string|undefined):Row[] {
  const remaining=new Map(locations.map(row=>[row.id,row]));
  const rank=new Map(locations.map((row,index)=>[row.id,index]));
  const exits=new Map(locations.map(row=>[row.id,[] as Passage[]]));
  function connect(path:Row,from:string,to:string) {
    if(!exits.has(from)||!exits.has(to)||conditionAtLocation(path.conditions??{},phase,from).value===false)return;
    exits.get(from)!.push({to,distance:path.distance_mm==null?null:BigInt(path.distance_mm)});
  }
  for(const path of paths){
    connect(path,path.from,path.to);
    if(path.direction==='both')connect(path,path.to,path.from);
  }
  function nearest(from:string,measured:boolean):Row|undefined {
    const pending=new Map([[from,0n]]),visited=new Set<string>();
    let closest:Row|undefined,shortest:bigint|undefined;
    while(pending.size){
      let [id,distance]=pending.entries().next().value!;
      for(const [candidate,cost] of pending){
        if(cost<distance){id=candidate;distance=cost;}
      }
      if(shortest!==undefined&&distance>shortest)break;
      pending.delete(id);
      visited.add(id);
      for(const edge of exits.get(id)!){
        const weight=measured?edge.distance:1n;
        if(weight===null||visited.has(edge.to))continue;
        const next=distance+weight,old=pending.get(edge.to);
        const unread=remaining.get(edge.to);
        if(unread){
          if(shortest===undefined||next<shortest||next===shortest&&rank.get(unread.id)!<rank.get(closest!.id)!){
            shortest=next;closest=unread;
          }
        }else if(old===undefined||next<old)pending.set(edge.to,next);
      }
    }
    return closest;
  }
  const ordered:Row[]=[],forks:string[]=[];
  let next:Row|undefined=(start&&remaining.get(start))||locations[0];
  while(next){
    const current:string=next.id;
    ordered.push(next);
    remaining.delete(current);
    if(!remaining.size)break;
    forks.push(current);
    next=nearest(current,true)??nearest(current,false);
    // A one-way dead end can leave branches of the same route still unread.
    while(!next&&forks.length){
      const fork=forks.pop()!;
      if(exits.get(fork)!.some(edge=>remaining.has(edge.to))){
        forks.push(fork);
        next=nearest(fork,true)??nearest(fork,false);
      }
    }
    next??=remaining.values().next().value;
  }
  return ordered;
}

export type ManuscriptScene = {
  location:Row|undefined;objects:SceneObject[];actors:Set<Row>;openingActors:Set<string>;cues:Row[];actions:Row[];events:Row[];
};
const scene = (location?:Row):ManuscriptScene=>({location,objects:[],actors:new Set(),openingActors:new Set(),cues:[],actions:[],events:[]});
export const conversationKey=(c:Row)=>JSON.stringify([c.track??'',c.at_minute,c.scene,c.branch??'']);

/** Assign the phase's material before rendering, so record insertion order cannot separate an interaction from its owner. */
export function manuscriptScenes(doc:Record<string,unknown>,phase:string) {
  const visible=rows(doc,'entities').filter(r=>belongsToPhase(r,phase));
  const locations=visible.filter(r=>r.kind==='location');
  const actors=new Map(visible.filter(r=>r.kind==='actor').map(r=>[r.id,r]));
  const start=doc.start as {actor?:string;location?:string;phase?:string;time?:{day:number;minute_of_day:number}}|undefined;
  const placements=rows(doc,'placements');
  const board=rows(doc,'storyboards').find(b=>b.phase===phase);
  const nodes=new Map(rows(doc,'storyboard_nodes').filter(n=>board&&n.storyboard===board.id).map(n=>[n.id,n.entity as string]));
  const actorNodes=new Map([...nodes].map(([node,entity])=>[entity,node]));
  const cues=rows(doc,'storyboard_cues').filter(c=>nodes.has(c.node)&&!(c.kind==='scene'&&c.is_truth)).sort((a,b)=>a.at_minute-b.at_minute);
  const moves=cues.filter(c=>c.kind==='location').reverse();
  const markers=rows(doc,'storyboard_markers').filter(m=>board&&m.storyboard===board.id);
  const route=storyboardRoute(markers.map(m=>({at_minute:Number(m.at_minute),track:m.track,selected_track:m.selected_track})));
  const openingMove=moves.find(m=>m.at_minute===0&&(m.track??'')===route.trackAt(0)&&nodes.get(m.node)===start?.actor);
  const investigator=start?.actor?actors.get(start.actor):undefined;
  const first=[openingMove?.location,start?.location,investigator?.initial?.location,
    placements.find(p=>investigator&&p.entity===investigator.id)?.location].find(id=>locations.some(l=>l.id===id));
  const scenes=readingOrder(locations,rows(doc,'paths'),phase,first).map(scene);
  const byLocation=new Map(scenes.map(s=>[s.location!.id,s]));
  const other=scene();
  const rules=sceneLinkRules(doc,phase);
  const events=rows(doc,'events').filter(r=>belongsToPhase(r,phase));
  const startMinute=moduleMinute(start?.time);
  const firstPhase=start?.phase??rows(doc,'phases')[0]?.id??'';
  const origin=moduleMinute(board?.origin)??(phase===firstPhase?startMinute:undefined);
  const elapsed=origin!==undefined&&startMinute!==undefined?origin-startMinute:phase===firstPhase?0:undefined;
  function triggerMinute(condition?:Record<string,any>) {
    const tick=firstTriggerMinute(condition);
    if(tick!==undefined&&elapsed!==undefined)return Math.max(0,tick-elapsed);
    return undefined;
  }
  const eventMinutes=new Map(events.map(e=>[e.id,triggerMinute(e.trigger)]));
  function arrivalMinute(rule:SceneLinkRule) {
    if(rule.source.collection==='events')return eventMinutes.get(rule.source.id);
    if(rule.trigger?.kind==='event_completed')return eventMinutes.get(rule.trigger.event);
    if(rule.trigger?.kind==='time'&&origin!==undefined){
      const absolute=moduleMinute(rule.trigger.at);
      if(absolute!==undefined&&absolute>=origin)return absolute-origin;
    }
    return undefined;
  }
  for(const obj of sceneObjects(doc,phase,rules)){
    for(const link of obj.links)byLocation.get(link.location)?.objects.push(obj);
    if(!obj.links.length&&obj.kind!=='information')other.objects.push(obj);
  }

  function placeActor(id:string|undefined,where:ManuscriptScene) {
    const actor=id&&actors.get(id);
    if(actor)where.actors.add(actor);
  }
  for(const actor of actors.values()){
    const opening=moves.find(m=>nodes.get(m.node)===actor.id&&m.at_minute===0&&(m.track??'')===route.trackAt(0));
    const initial=opening?opening.location:actor===investigator?first:actor.initial?.spawn!==false&&actor.initial?.location;
    // The opening position cue itself is assigned below. It can belong to a conditional event at minute zero.
    if(initial&&!opening)byLocation.get(initial)?.openingActors.add(actor.id);
    const places=placements.filter(p=>p.entity===actor.id).map(p=>p.location);
    if(initial)places.push(initial);
    for(const rule of rules.get(actor.id)??[])if(rule.effect&&rule.location)places.push(rule.location);
    for(const id of places)if(byLocation.has(id))placeActor(actor.id,byLocation.get(id)!);
  }
  function cueLocation(node:string,cue:Row,before=false) {
    const track=cue.track??'',inRoute=track===route.trackAt(cue.at_minute);
    const move=moves.find(m=>m.node===node&&(before?m.at_minute<cue.at_minute:m.at_minute<=cue.at_minute)&&
      (m.track??'')===(inRoute?route.trackAt(m.at_minute):track));
    const id=nodes.get(node);
    if(!before&&inRoute&&id&&move?.at_minute!==cue.at_minute){
      const destinations=new Set((rules.get(id)??[]).filter(r=>r.effect&&r.location&&arrivalMinute(r)===cue.at_minute).map(r=>r.location!));
      if(destinations.size===1)return [...destinations][0];
    }
    if(move)return move.location;
    if(investigator&&id===investigator.id)return first;
    const initial=id&&actors.get(id)?.initial;
    if(before)return initial?.spawn!==false?initial?.location:undefined;
    return initial?.location??placements.find(p=>id&&p.entity===id)?.location;
  }
  // A conversation is shared by its speakers and listeners, including ones without a separate position cue.
  const talkPlaces=new Map<string,Set<string>>();
  const cuePlaces=new Map<string,string>();
  for(const cue of cues){
    const id=cue.kind==='scene'?nodes.get(cue.node):cue.kind==='location'?cue.location:cueLocation(cue.node,cue);
    if(id&&byLocation.has(id))cuePlaces.set(cue.id,id);
    if(cue.kind!=='dialogue')continue;
    const key=conversationKey(cue),places=talkPlaces.get(key)??new Set();
    if(id&&byLocation.has(id))places.add(id);
    for(const listener of cue.listeners??[]){
      const node=actorNodes.get(listener),place=node&&cueLocation(node,cue);
      if(place&&byLocation.has(place))places.add(place);
    }
    talkPlaces.set(key,places);
  }
  for(const cue of cues){
    if(cue.kind==='location'&&cue.at_minute>0){
      const previous=byLocation.get(cueLocation(cue.node,cue,true));
      if(previous&&previous.location!.id!==cue.location)previous.cues.push(cue);
    }
    if(cue.kind==='location'&&!cue.location)continue;
    const places=cue.kind==='dialogue'?talkPlaces.get(conversationKey(cue)):undefined;
    const location=cuePlaces.get(cue.id)??(places?.size===1?places.values().next().value:undefined);
    const where=location?byLocation.get(location)!:other;
    where.cues.push(cue);
    if(cue.kind!=='scene')placeActor(nodes.get(cue.node),where);
    for(const id of cue.listeners??[])placeActor(id,where);
  }
  for(const actor of actors.values())if(!scenes.some(s=>s.actors.has(actor)))other.actors.add(actor);

  for(const action of rows(doc,'actions').filter(r=>belongsToPhase(r,phase))){
    const linked=placements.filter(p=>p.action===action.id);
    let assigned=false;
    for(const where of scenes){
      const id=where.location!.id;
      const matches=[action.visibility,action.conditions].filter(Boolean).map(c=>conditionAtLocation(c,phase,id));
      if(matches.some(match=>match.value===false))continue;
      const actor=actors.get(action.subject);
      const hasOwner=actor&&where.actors.has(actor)||where.objects.some(o=>o.id===action.subject);
      const playerAction=!action.subject||action.subject===start?.actor||action.subject==='self';
      const local=linked.length?linked.some(p=>p.location===id):
        id===action.subject||hasOwner||playerAction&&matches.some(match=>match.here);
      if(local){where.actions.push(action);assigned=true;}
    }
    if(!assigned)other.actions.push(action);
  }
  const destinations=new Map<string,Set<string>>();
  for(const entries of rules.values())for(const rule of entries){
    if(!rule.effect||!rule.location)continue;
    const event=rule.source.collection==='events'?rule.source.id:rule.trigger?.kind==='event_completed'?rule.trigger.event:undefined;
    if(event){
      const places=destinations.get(event)??new Set<string>();
      places.add(rule.location);destinations.set(event,places);
    }
  }
  for(const event of events){
    const places=scenes.filter(s=>event.trigger&&conditionAtLocation(event.trigger,phase,s.location!.id).here);
    if(!places.length){
      places.push(...scenes.filter(s=>destinations.get(event.id)?.has(s.location!.id)));
    }
    for(const where of places.length?places:[other])where.events.push(event);
  }
  return {scenes,other,nodes,investigator,rules,trackAt:route.trackAt,arrivalMinute,triggerMinute};
}
