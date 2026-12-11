import {belongsToPhase,isPhysicalObject,rows,type Row} from './authoring-queries.js';
import {managedImageFiles} from './markdown-images.js';
import {informationPassages} from './truth.js';
import {sceneLinkRules} from './scene-link-rules.js';
import {readActionHotspot,type ActionHotspot} from './action-hotspots.js';

export const objectLabels = {item:'物品',object:'物件',container:'容器',information:'信息'} as const;
export type ObjectKind = keyof typeof objectLabels;
export type ObjectLink = {location:string;placement?:string;initial?:true;discovery?:true;fromAction?:true;fromEffect?:true};
type ActionStep = {label:string;check?:Record<string,any>};
export type SceneOperation = {id:string;name:string;body:string;steps:ActionStep[];file?:string;location?:string;hotspot?:ActionHotspot};
export type SceneObject = {
  id:string;name:string;kind:ObjectKind;body:string;imageAsset:string|null;file:string|null;links:ObjectLink[];operations:SceneOperation[];
};

// A discovery condition may mention several places in different branches. Only a
// positive location for the investigator in a viable branch describes a scene.
export function conditionAtLocation(condition:Record<string,any>,phase:string,location:string):{value:boolean|undefined;here:boolean} {
  switch (condition.predicate) {
    case 'all': case 'any': {
      const all=condition.predicate==='all';
      const children:Record<string,any>[]=condition.items??[];
      const parts=children.map(part=>conditionAtLocation(part,phase,location));
      const values=parts.map(p=>p.value);
      const value=values.includes(!all)?!all:values.includes(undefined)?undefined:all;
      return {value,here:value!==false && parts.some(p=>p.here)};
    }
    case 'not': {
      const {value}=conditionAtLocation(condition.item??{},phase,location);
      return {value:value===undefined?undefined:!value,here:false};
    }
    case 'phase':
      if (condition.status==='current') return {value:condition.phase===phase,here:false};
      break;
    case 'at':
      if (!condition.actor || condition.actor==='self') return {value:condition.location===location,here:condition.location===location};
      break;
    case 'source_item':
      return {value:condition.location===location?undefined:false,here:condition.location===location};
    case 'always': return {value:true,here:false};
    case 'never': return {value:false,here:false};
  }
  return {value:undefined,here:false};
}

/** Older drafts may keep an operation on a location until its object is assigned. */
export function unassignedSceneActions(doc:Record<string,unknown>,phase:string,locations:ReadonlySet<string>,includeGlobal=false):Row[] {
  const places=new Set(rows(doc,'entities').filter(r=>r.kind==='location').map(r=>r.id));
  const placements=rows(doc,'placements').filter(p=>p.action);
  return rows(doc,'actions').filter(action=>{
    if (!belongsToPhase(action,phase) || (action.subject && !places.has(action.subject))) return false;
    if (locations.has(action.subject)) return true;
    const linked=placements.filter(p=>p.action===action.id);
    return linked.some(p=>locations.has(p.location)) || (includeGlobal && !action.subject && !linked.length);
  });
}

/** Authoring relationships for one phase, including available objects awaiting a placement. */
export function sceneObjects(doc:Record<string,unknown>,phase:string,rules=sceneLinkRules(doc,phase)):SceneObject[] {
  const entities=rows(doc,'entities').filter(row=>belongsToPhase(row,phase));
  const locations=new Set(entities.filter(row=>row.kind==='location').map(row=>row.id));
  const texts=new Map(rows(doc,'texts').map(row=>[row.id,row.body]));
  const checks=new Map(rows(doc,'checks').map(row=>[row.id,row]));
  const placements=rows(doc,'placements');
  const assets=new Map(rows(doc,'assets').map(row=>[row.id,row]));
  const imagesByFile=new Map(rows(doc,'assets').filter(a=>a.mime?.startsWith('image/')).map(a=>[a.file_id,a]));
  const objects=new Map<string,SceneObject>();
  function add(row:Row,kind:ObjectKind,body:string) {
    const assigned=row[isPhysicalObject(kind)?'item_image_asset':'image_asset'];
    const embedded=assigned?undefined:managedImageFiles(body,String(doc.id)).map(id=>imagesByFile.get(id)).find(Boolean);
    const image=assets.get(assigned)??embedded;
    const entry:SceneObject={id:row.id,name:row.name||objectLabels[kind],kind,body,imageAsset:image?.id??null,file:image?.file_id??null,links:[],operations:[]};
    objects.set(row.id,entry);
    return entry;
  }
  function link(id:string,location:string,source:Partial<ObjectLink>) {
    const target=objects.get(id);
    if (!target || !locations.has(location)) return;
    const existing=target.links.find(l=>l.location===location);
    if (existing) Object.assign(existing,source);
    else target.links.push({location,...source});
  }
  function operation(id:string,name:string,nodes:Record<string,any>[]):SceneOperation {
    const steps:ActionStep[]=[],passages:string[]=[];
    for (const step of nodes) {
      const ref=checks.get(step.check_ref),node=ref?.node??step;
      const label=step.label||node.label||ref?.name;
      if (node.check || label) steps.push({label:label||'检定',check:node.check});
      const automatic=node.branches?.automatic;
      const body=node.decision?.prompt || (automatic?.text_ref?texts.get(automatic.text_ref):automatic?.text);
      if (body) passages.push(body);
    }
    return {id,name,body:passages.join('\n\n'),steps};
  }
  for (const row of entities) if (isPhysicalObject(row.kind)) {
    const entry=add(row,row.kind,(row.description_ref?texts.get(row.description_ref):row.description)??'');
    if (row.initial?.location) link(row.id,row.initial.location,{initial:true});
    for (const [i,slot] of (row.properties?.capabilities??[]).entries()) {
      entry.operations.push(operation('capability:'+row.id+':'+i,slot.label||'未命名操作',slot.node?[slot.node]:[]));
    }
  }
  for (const row of rows(doc,'information').filter(r=>belongsToPhase(r,phase))) {
    const body=informationPassages(row,texts.get(row.text)).filter(p=>!p.isTruth).map(p=>p.body).join('\n\n');
    add(row,'information',body);
  }
  const owners=new Map<string,string>();
  for (const action of rows(doc,'actions')) {
    const owner=objects.get(action.subject);
    if (!owner || !belongsToPhase(action,phase)) continue;
    const op=operation(action.id,action.name||'未命名操作',action.plan?.steps??[]);
    const file=assets.get(action.image_asset)?.file_id;
    if (file) op.file=file;
    const hotspot=readActionHotspot(action);
    if (hotspot) op.hotspot=hotspot;
    owner.operations.push(op);
    owners.set(action.id,owner.id);
  }
  // A location/item/trigger group becomes one interactive command in the compiler.
  const triggers:Record<string,string>={observe:'观察',interact:'互动',acquire:'尝试获取'};
  const checkGroups=new Map<string,Row[]>();
  for (const check of checks.values()) {
    const source=check.source;
    if (source?.type!=='item'||!objects.has(source.item)||!locations.has(source.location)||!belongsToPhase(check,phase)) continue;
    const key=JSON.stringify([source.item,source.location,check.trigger]);
    const group=checkGroups.get(key);
    if (group) group.push(check); else checkGroups.set(key,[check]);
  }
  for (const group of checkGroups.values()) {
    const first=group[0]!;
    const op=operation(first.id,triggers[first.trigger]??'互动',group.map(check=>({check_ref:check.id})));
    op.location=first.source.location;
    objects.get(first.source.item)!.operations.push(op);
  }
  for (const placement of placements) {
    if (placement.action) {
      const owner=owners.get(placement.action);
      if (owner) link(owner,placement.location,{fromAction:true});
    } else link(placement.entity||placement.information,placement.location,{placement:placement.id});
  }
  for (const route of rows(doc,'routes')) {
    if (!objects.has(route.information)) continue;
    for (const location of locations) {
      const match=conditionAtLocation(route.conditions??{},phase,location);
      if (match.value!==false && (match.here || route.method?.location===location)) link(route.information,location,{discovery:true});
    }
  }
  for(const [id,entries] of rules)for(const entry of entries)
    if(entry.effect&&entry.location)link(id,entry.location,{fromEffect:true});
  return [...objects.values()];
}

export function visibleObjectSummaries(doc:Record<string,unknown>,phase:string,places:ReadonlySet<string>) {
  if (!phase||!places.size) return [];
  return sceneObjects(doc,phase).flatMap(o=>{
    const locations=o.links.map(l=>l.location).filter(id=>places.has(id));
    const operations=o.operations.filter(op=>!op.location||places.has(op.location)).map(({id,name,hotspot})=>({id,name,...(hotspot?{hotspot}:{})}));
    return locations.length?[{id:o.id,name:o.name,kind:o.kind,image_asset:o.imageAsset,locations,operations}]:[];
  });
}
