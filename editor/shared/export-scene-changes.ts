import type {Row} from './authoring-queries.js';
import {conversationKey,type manuscriptScenes,type ManuscriptScene} from './export-scenes.js';
import type {SceneLinkRule} from './scene-link-rules.js';
import type {SceneObject} from './scene-objects.js';

type Context=ReturnType<typeof manuscriptScenes>;
export type SceneStage={
  minute?:number;track?:string;event?:Row;cause?:SceneLinkRule;
  cues:Row[];actors:Set<string>;objects:SceneObject[];rules:Map<string,SceneLinkRule[]>;actions:Row[];
};
const stage=():SceneStage=>({cues:[],actors:new Set(),objects:[],rules:new Map(),actions:[]});

function note(target:SceneStage,id:string,rule:SceneLinkRule) {
  const entries=target.rules.get(id)??[];
  entries.push(rule);
  target.rules.set(id,entries);
}

export function cuePassages(cue:Row,speaker?:string):string[] {
  const text=String(cue.text??'').trim();
  if(!text)return [];
  if(cue.kind==='scene')return text.split(/\n\s*\n/).map(p=>p.trim());
  if(cue.kind!=='dialogue')return [];
  return [text,speaker+'：'+text,speaker+'：“'+text+'”',speaker+': '+text];
}

/** Keep opening material, changes caused by specific rules, and authored timeline cues distinct. */
export function sceneStages(where:ManuscriptScene,{rules,nodes,trackAt,investigator,arrivalMinute,triggerMinute}:Context,
  entities:Map<string,Row>,texts:Map<string,string>) {
  const opening=stage(),changes=new Map<string,SceneStage>(),location=where.location?.id;
  function change(key:string):SceneStage {
    let result=changes.get(key);
    if(!result){result=stage();changes.set(key,result);}
    return result;
  }
  function timed(minute:number,track:string) {
    const result=change(JSON.stringify(['timeline',minute,track]));
    result.minute=minute;result.track=track;
    return result;
  }
  function source(rule:SceneLinkRule) {
    const {collection,id,index}=rule.source;
    if(rule.trigger?.kind==='event_completed'){
      const completed=changes.get(JSON.stringify(['events',rule.trigger.event]));
      if(completed)return completed;
    }
    const result=change(JSON.stringify(index===undefined?[collection,id]:[collection,id,index]));
    result.cause??=rule;
    const minute=arrivalMinute(rule);
    if(minute!==undefined)result.minute=minute;
    return result;
  }
  const localRules=(id:string)=>(rules.get(id)??[]).filter(r=>r.effect&&r.location===location);
  const eventText=new Map<SceneStage,Set<string>>();
  for(const event of where.events){
    const result=change(JSON.stringify(['events',event.id]));
    result.event=event;
    const minute=triggerMinute(event.trigger);
    if(minute!==undefined)result.minute=minute;
    const passages=new Set<string>();
    for(const node of event.plan?.steps??[]){
      const b=node.branches?.automatic;
      for(const part of String(b?.text_ref?texts.get(b.text_ref)??'':b?.text??'').split(/\n\s*\n/))if(part.trim())passages.add(part.trim());
    }
    eventText.set(result,passages);
  }
  for(const actor of where.actors){
    if(where.openingActors.has(actor.id))opening.actors.add(actor.id);
    for(const rule of localRules(actor.id)){
      const result=source(rule);
      result.actors.add(actor.id);
      note(result,actor.id,rule);
    }
  }
  for(const obj of where.objects){
    const appearances=localRules(obj.id);
    const later=appearances.filter(r=>r.source.collection==='events'||r.source.collection==='actor_schedules');
    const discoveries=appearances.filter(r=>!later.includes(r));
    const initial=entities.get(obj.id)?.initial;
    const present=initial?.spawn!==false&&!!initial?.location&&initial.location===location;
    if(initial?.spawn===false&&location&&!appearances.length){
      change('appearance').objects.push(obj);
    }else if(present||!later.length||discoveries.length){
      opening.objects.push(obj);
      if(!present)for(const rule of discoveries)note(opening,obj.id,rule);
      if(obj.kind==='information')for(const rule of rules.get(obj.id)??[]){
        if(rule.source.collection==='routes'&&(!rule.location||rule.location===location))note(opening,obj.id,rule);
      }
    }
    for(const rule of later){
      const result=source(rule);
      if(!result.objects.includes(obj))result.objects.push(obj);
      note(result,obj.id,rule);
    }
  }
  const moments=new Map<string,Row[]>();
  for(const cue of where.cues){
    const key=JSON.stringify([cue.at_minute,cue.track??'']);
    const group=moments.get(key)??[];
    group.push(cue);moments.set(key,group);
  }
  for(const cues of moments.values()){
    const minute=Number(cues[0]!.at_minute),track=cues[0]!.track??'';
    const primary=track===trackAt(minute);
    const candidates=primary?[...changes.values()].filter(s=>s.minute===minute&&(s.event||s.cause)):[];
    const arrivals=cues.filter(c=>c.kind==='location'&&c.location===location).map(c=>nodes.get(c.node)!);
    const arriving=candidates.filter(s=>arrivals.some(id=>s.actors.has(id)));
    // Every round of one conversation goes under the same trigger, including replies by the investigator.
    const groups=new Map<string,Row[]>();
    for(const cue of cues){
      const key=cue.kind==='dialogue'?conversationKey(cue):cue.id;
      const group=groups.get(key)??[];
      group.push(cue);groups.set(key,group);
    }
    for(const group of groups.values()){
      const participants=group.flatMap(c=>[nodes.get(c.node)!,...c.listeners??[]]);
      const passages=group.flatMap(c=>cuePassages(c,entities.get(nodes.get(c.node)!)?.name));
      const exact=candidates.filter(s=>passages.some(p=>eventText.get(s)?.has(p)));
      const matches=exact.length?exact:group[0]!.kind==='scene'?arriving:candidates.filter(s=>participants.some(p=>s.actors.has(p)));
      const target=matches.length===1?matches[0]!:minute===0&&primary?opening:timed(minute,track);
      target.track=track;
      target.cues.push(...group);
      for(const cue of group){
        if(cue.kind==='scene'||cue.kind==='location'&&cue.location!==location)continue;
        for(const person of [nodes.get(cue.node)!,...cue.listeners??[]])target.actors.add(person);
      }
    }
  }
  for(const actor of where.actors){
    if(opening.actors.has(actor.id)||[...changes.values()].some(s=>s.actors.has(actor.id)))continue;
    (location?change('appearance'):opening).actors.add(actor.id);
  }
  // A check on an object stays with the object. Independent timed scene actions become available at their own minute.
  for(const action of where.actions){
    if(action.subject&&action.subject!==location&&action.subject!==investigator?.id&&action.subject!=='self')continue;
    const minute=triggerMinute({predicate:'all',items:[action.visibility,action.conditions].filter(Boolean)});
    const target=minute!==undefined&&minute>0?timed(minute,trackAt(minute)):opening;
    target.actions.push(action);
  }
  return {opening,changes:[...changes.values()].sort((a,b)=>(a.minute??Number.MAX_VALUE)-(b.minute??Number.MAX_VALUE))};
}
