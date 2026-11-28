// These queries operate on the current authoring document, including incomplete drafts.
export type Row = {id:string;[key:string]:any};
export const collections = ['entities','placements','paths','texts','information','routes','actions','events','endings','keywords','answers','dialogue_links','checks','annotations','notes','sources','assets','investigators','actor_schedules','phases','storyboards','storyboard_nodes','storyboard_cues','storyboard_markers','encounters'] as const;
export type Collection = typeof collections[number];
export function isPhysicalObject(kind:unknown):kind is 'item'|'object'|'container' {
  return kind==='item' || kind==='object' || kind==='container';
}
export const phaseAssociations:Collection[] = ['entities','keywords','answers','checks','actions','events'];
export const relatedTypes = {location:'地点',actor:'NPC',object:'对象',dialogue:'对话',checks:'检定',actions:'行动',events:'事件'};
type Draft = Record<string,unknown>;
export function rows(doc:Draft,collection:Collection):Row[] {
  return (doc[collection] as Row[]|undefined) ?? [];
}
export function belongsToPhase(row:Row,phase:string) {
  const scope = row.phase_scope;
  return !scope || scope.mode==='all' || scope.mode==='selected' && scope.phase_ids?.includes(phase)===true;
}
export function phaseRelated(doc:Draft,phase:string,category?:string) {
  return phaseAssociations.flatMap(collection => rows(doc,collection)
    .filter(row => belongsToPhase(row,phase))
    .map(row => {
      let type:string = collection;
      if (collection==='entities') type=['location','actor'].includes(row.kind)?row.kind:'object';
      if (collection==='keywords' || collection==='answers') type='dialogue';
      return {collection,row,type};
    })).filter(entry=>category===undefined || entry.type===category);
}
export function plannedVisitors(doc:Draft,location:string) {
  const plans = new Map<string,Row[]>();
  for (const row of rows(doc,'actor_schedules')) {
    if (row.enabled===false || row.to!==location) continue;
    const schedules=plans.get(row.actor);
    if (schedules) schedules.push(row);
    else plans.set(row.actor,[row]);
  }
  return rows(doc,'entities').filter(actor=>actor.kind==='actor' && plans.has(actor.id))
    .map(actor=>({actor,schedules:plans.get(actor.id)!}));
}
export function recordName(row:Row, fallback:string) {
  return String(row.name || row.title || row.body?.slice(0,24) || row.key || fallback);
}
export function references(doc:Draft,id:string) {
  const result:{collection:Collection|'settings';id:string;path:string;name:string}[] = [];
  const targetCollection = collections.find(c=>rows(doc,c).some(r=>r.id===id));
  if (!targetCollection) return result;
  const target = rows(doc,targetCollection).find(r=>r.id===id)!;
  const tokens = targetCollection==='information' ? [target.key,id].filter(Boolean).map(k=>'{{content:'+k+'}}') : [];
  function matches(value:unknown,path:string,add:(path:string)=>void) {
    if (typeof value==='string') {
      if (value===id || target.file_id && value.includes('/files/'+target.file_id) || tokens.some(t=>value.includes(t))) add(path);
    } else if (value && typeof value==='object') {
      for (const [key,item] of Object.entries(value)) if (key!=='id') matches(item,path+'/'+key,add);
    }
  }
  for (const collection of collections) for (const row of rows(doc,collection)) {
    if (row.id!==id) matches(row,'',path=>result.push({collection,id:row.id,path,name:recordName(row,collection)}));
  }
  matches({start:doc.start,opening:doc.opening,summary:doc.summary,title:doc.title,rule_config:doc.rule_config},'',path=>
    result.push({collection:'settings',id:String(doc.id),path,name:'模组设置'}));
  if (targetCollection==='placements' && target.entity && !rows(doc,'entities').some(e=>e.id===target.entity && e.initial?.location===target.location)) {
    for (const check of rows(doc,'checks')) if (check.source?.type==='item' && check.source.location===target.location && check.source.item===target.entity)
      result.push({collection:'checks',id:check.id,path:'/source',name:recordName(check,'检定')});
  }
  // Cues reference the entity, but also require its node to exist on this particular board.
  if (targetCollection==='storyboard_nodes') {
    const peers = new Set(rows(doc,'storyboard_nodes').filter(n=>n.storyboard===target.storyboard && n.id!==id).map(n=>n.id));
    for (const cue of rows(doc,'storyboard_cues')) {
      if (!peers.has(cue.node)) continue;
      let path:string;
      if (cue.kind==='location' && cue.location===target.entity) path='/location';
      else if (cue.kind==='dialogue' && cue.listeners?.includes(target.entity)) path='/listeners/'+cue.listeners.indexOf(target.entity);
      else continue;
      result.push({collection:'storyboard_cues',id:cue.id,path,name:recordName(cue,cue.text||'角色位置')});
    }
  }
  return result;
}
