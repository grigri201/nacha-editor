import {cloneDraft,equalDraft} from './draft-json.js';
import {preserveTruthFields} from '../shared/truth.js';
import {newEncounter} from '../shared/encounters.js';
import recordTemplates from '../shared/record-templates.json' with {type:'json'};
import {healthCondition,healthStates} from './health.js';
import {collections,isPhysicalObject,phaseAssociations,type Collection,type Row} from '../shared/authoring-queries.js';
export {collections,phaseAssociations,references,type Collection,type Row} from '../shared/authoring-queries.js';
export type Document = {id:string;format_version:1;rule_id:'rule-coc7';title:string;summary:string;opening:string;start:Record<string,any>;rule_config:Record<string,any>;rule_catalog?:{revision:string;catalog_hash:string;catalog:Record<string,any>}} & Record<Collection,Row[]>;
export type Catalog = Record<string,any>;
export type Issue = {path:string;message:string;code?:string};
export const kinds:Record<string,string>={location:'地点',actor:'角色',item:'物品',object:'物件',container:'容器'};
export const attrs:Record<string,string>={str:'力量',con:'体质',siz:'体型',dex:'敏捷',app:'外貌',int:'智力',pow:'意志',edu:'教育'};
export const outcomes:Record<string,string>={automatic:'自动',success:'成功',failure:'失败',fumble:'大失败',push_failure:'孤注一掷失败'};
export const uid=()=>crypto.randomUUID();
export const copy=<T,>(v:T):T=>cloneDraft(v);
export function editorDocument(value:Document,previous?:Document):Document{
 return normalizeDocument(copy(value),previous);
}

/** Edits own their working copy. Detach new form values, and reuse unchanged rows in saved snapshots. */
export function editDocument(current:Document,edit:(d:Document)=>void):Document{
 const working=copy(current);
 edit(working);
 const next={...working};
 for(const key of Object.keys(working) as (keyof Document)[]){
  const value=working[key],old=current[key];
  if(equalDraft(old,value)) Object.assign(next,{[key]:old});
  else if(Array.isArray(value)&&Array.isArray(old)&&collections.includes(key as Collection)){
   Object.assign(next,{[key]:value.map((row,i)=>equalDraft(row,old[i])?old[i]:copy(row))});
  }else Object.assign(next,{[key]:copy(value)});
 }
 normalizeDocument(next,current);
 return equalDraft(current,next)?current:next;
}
function normalizeDocument(d:Document,previous?:Document):Document{
 for(const c of ['storyboards','storyboard_nodes','storyboard_cues','storyboard_markers','encounters'] as const)if(d[c]===undefined)d[c]=copy(previous?.[c]||[]);
 if(d.phases===undefined)d.phases=copy(previous?.phases||[]);
 if(d.actor_schedules===undefined)d.actor_schedules=copy(previous?.actor_schedules||[]);
 if(d.start.phase===undefined)d.start={...d.start,phase:previous?.start.phase??null};
 for(const c of phaseAssociations){
  const byId=new Map(previous?.[c].map(p=>[p.id,p]));
  for(const r of d[c]){
   const prior=byId.get(r.id);
   if(r===prior)continue;
   if(c==='entities'&&r.kind==='actor'&&r.portrait_asset===undefined&&prior?.portrait_asset!==undefined)r.portrait_asset=prior.portrait_asset;
   if(c==='entities'&&r.kind==='location'&&r.scene_image_asset===undefined&&prior?.scene_image_asset!==undefined)r.scene_image_asset=prior.scene_image_asset;
   if(c==='entities'&&isPhysicalObject(r.kind)&&r.item_image_asset===undefined&&prior?.item_image_asset!==undefined)r.item_image_asset=prior.item_image_asset;
   if(c==='actions'&&prior)for(const field of ['duration_minutes','push_minutes','image_asset'])if(r[field]===undefined&&prior[field]!==undefined)r[field]=prior[field];
   if(r.phase_scope===undefined)r.phase_scope=copy(prior?.phase_scope??{mode:'all'});
   if(c==='entities'&&r.kind==='location'&&r.phase_descriptions===undefined)r.phase_descriptions=copy(prior?.phase_descriptions??[]);
  }
 }
 if(previous){
  const oldInfo=new Map(previous.information.map(r=>[r.id,r]));
  for(const r of d.information)if(r.image_asset===undefined&&oldInfo.get(r.id)?.image_asset!==undefined)r.image_asset=oldInfo.get(r.id)!.image_asset;
  const oldCues=new Map(previous.storyboard_cues.map(c=>[c.id,c]));
  for(const cue of d.storyboard_cues)if(cue.kind==='action'||cue.kind==='dialogue'){
   const prior=oldCues.get(cue.id);
   if(prior)for(const field of ['duration_minutes','push_minutes'])if(cue[field]===undefined&&prior[field]!==undefined)cue[field]=prior[field];
  }
 }
 const oldPhases=new Map(previous?.phases.map(p=>[p.id,p]));
 for(const r of d.phases){
  const prior=oldPhases.get(r.id);
  if(r===prior)continue;
  for(const [key,fallback] of Object.entries({interlude:null,exit:null,summary:'',note:''}))if(r[key]===undefined)r[key]=copy(prior?.[key]??fallback);
  if(r.outro===undefined&&prior?.outro!==undefined)r.outro=prior.outro;
  if(r.body===undefined&&r.body_ref===undefined){const field=prior?.body_ref!==undefined?'body_ref':'body';r[field]=prior?.[field]??'';}
 }
 if (previous) preserveTruthFields(d,previous);
 return d;
}
export const always=()=>({predicate:'always'});
export const blankBranch=()=>({text:'',effects:[]});
export function blankNode(type='automatic'):any {return {key:'step_'+uid().slice(0,8),label:'',...(type==='check'?{check:{kind:'skill',target:'self',bonus:0,penalty:0,difficulty:'regular'}}:{}),...(type==='decision'?{decision:{prompt:'',choices:[{key:'choice_1',label:''}]}}:{}),branches:Object.fromEntries((type==='check'?['success','failure','fumble']:type==='decision'?['choice_1']:['automatic']).map(k=>[k,blankBranch()]))};}
export function record(c:Collection,extra:Record<string,any>={}):Row {
 const id=uid();const base:Row={id};
 if(['entities','texts','information','routes','actions','events','endings','investigators'].includes(c))base.key='r_'+id.replaceAll('-','');

 const template=c==='encounters'?newEncounter(extra.kind==='chase'?'chase':'combat',extra.phase??'',extra.location??'',{kind:'enter'},id):recordTemplates[c];
 const row:Row={...base,...copy(template||{}),...extra};
 if(c==='placements'&&('information' in extra||'action' in extra)&&!('entity' in extra))delete row.entity;
 if(c==='storyboard_cues'&&extra.kind==='status')delete row.text;
 if(c==='storyboard_cues'&&extra.kind==='location'){delete row.text;if(!Object.hasOwn(extra,'location'))row.location=null;}
 if(c==='phases'&&Object.hasOwn(extra,'body_ref')&&!Object.hasOwn(extra,'body'))delete row.body;
 if(phaseAssociations.includes(c)&&!Object.hasOwn(row,'phase_scope'))row.phase_scope={mode:'all'};
 if(c==='entities'&&row.kind==='location'&&!Object.hasOwn(row,'phase_descriptions'))row.phase_descriptions=[];
 if(c==='entities'&&row.kind==='actor'){if(!Object.hasOwn(row,'nickname'))row.nickname='';row.initial={...healthStates.normal.initial,...row.initial};}
 if(c==='actor_schedules'&&!Object.hasOwn(extra,'conditions'))row.conditions=healthCondition(row.actor||'',['normal']);
 return row;
}
export function label(d:Document,id:string){const r=collections.flatMap(c=>d[c]).find(x=>x.id===id);return r?.name||r?.title||r?.body?.slice(0,24)||r?.key||'未命名';}
export function description(d:Document,r:Row){return r.description_ref?d.texts.find(t=>t.id===r.description_ref)?.body||'':r.description||'';}
export function localObjects(d:Document,location:string){const ids=new Set(d.placements.filter(x=>x.location===location).map(x=>x.entity));d.entities.filter(x=>x.initial?.location===location).forEach(x=>ids.add(x.id));return d.entities.filter(x=>x.kind!=='location'&&ids.has(x.id));}
export function copyDialogue(d:Document,source:string,target:string){
 const ids=new Map<string,string>();const keys=d.keywords.filter(k=>k.actor===source);const answers=d.answers.filter(a=>a.actor===source);
 for(const row of [...keys,...answers])ids.set(row.id,uid());
 const checks=d.checks.filter(c=>c.source.type==='answer'&&ids.has(c.source.answer));for(const c of checks)ids.set(c.id,uid());
 const clone=(r:Row)=>({...copy(r),id:ids.get(r.id)!});
 d.keywords.push(...keys.map(r=>({...clone(r),actor:target})));d.answers.push(...answers.map(r=>({...clone(r),actor:target})));
 d.dialogue_links.push(...d.dialogue_links.filter(l=>ids.has(l.keyword)&&ids.has(l.answer)).map(l=>({...copy(l),id:uid(),keyword:ids.get(l.keyword),answer:ids.get(l.answer)})));
 d.checks.push(...checks.map(c=>({...clone(c),source:{...copy(c.source),answer:ids.get(c.source.answer)}})));
 const from=d.entities.find(x=>x.id===source),to=d.entities.find(x=>x.id===target);if(from&&to)to.fallback=from.fallback||'';
 return ids;
}
export function move<T>(list:T[],index:number,direction:number){const next=[...list];const to=index+direction;if(index<0||index>=list.length||to<0||to>=list.length)return next;[next[index],next[to]]=[next[to]!,next[index]!];return next;}

export function checkSourceKey(source:any){return source.type==='answer'?'answer:'+source.answer:'item:'+source.location+':'+source.item;}

// Older clients may omit an image field to preserve it. Undo must explicitly clear it.
export function clearOmittedImages(restored:Document,current:Document) {
 const previous=new Map(current.entities.map(row=>[row.id,row]));
 for(const row of restored.entities) {
  const field=isPhysicalObject(row.kind)?'item_image_asset':({actor:'portrait_asset',location:'scene_image_asset'} as Record<string,string>)[row.kind];
  if(field && !(field in row) && previous.get(row.id)?.[field]!==undefined)row[field]=null;
 }
 for(const collection of ['information','actions'] as const){
  const prior=new Map(current[collection].map(row=>[row.id,row]));
  for(const row of restored[collection])if(!('image_asset' in row)&&prior.get(row.id)?.image_asset!==undefined)row.image_asset=null;
 }
}
