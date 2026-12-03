import {LocalStore} from 'solo-source/packages/database/src/local.js';
import {validateData} from 'solo-source/db/validation.js';
import {catalog as builtinCatalog} from 'solo-source/plugins/rule_coc7/src/catalog.js';
import {RuleError} from 'solo-source/plugins/rule_coc7/src/common.js';
import {publishRules} from 'solo-source/packages/backend/src/rule-publication.js';
import {publishModule} from 'solo-source/packages/backend/src/module-publication.js';
import {decode,encode} from 'solo-source/packages/backend/src/codec.js';
import {object,list,type JsonObject} from 'solo-source/packages/backend/src/json-data.js';
import {AppError} from 'solo-source/packages/backend/src/errors.js';
import {prepare,put} from 'solo-source/packages/backend/src/images.js';
import type {PreviewSnapshot} from './preview-game.js';
import type {Connection} from 'solo-source/packages/backend/src/store.js';

import {repairReport,type PreviewRepairIssue} from './preview-repairs.js';

function dataFailure(error:unknown):string {
  if(error instanceof AppError || error instanceof RuleError || error instanceof TypeError || error instanceof RangeError || error instanceof SyntaxError)
    return error.message;
  if(error instanceof Error && (((error as {errcode?:number}).errcode??0)&255)===19)return error.message;
  if(error instanceof Error && /^(Foreign key violations|Relationship validation failed:|Transaction invariants failed:)/.test(error.message))return error.message;
  throw error;
}

const sections=[
  ['actions','行动'],['events','事件'],['endings','结局'],['actor_schedules','行程'],
  ['links','通道'],['routes','发现途径'],['information','信息'],['texts','正文'],['entities','实体'],
] as const;

// Use the actual publication transaction as the oracle, including deferred SQL constraints.
// Probe only on failure. Keep record order and never relax predicates within an interaction.
function isolateRecords(pkg:JsonObject,accepts:(candidate:JsonObject)=>boolean,notes:string[]):JsonObject|undefined {
  const start=object(pkg.start);
  let probes=48;
  function test(candidate:JsonObject){
    if(probes===0)return false;
    probes--;
    return accepts(candidate);
  }
  const excludedNote=(label:string,omitted:JsonObject[])=>notes.push('本次略过 '+omitted.length+' 条'+label+'：'+omitted.slice(0,12).map(row=>String(row.name??row.label??row.key)).join('、')+(omitted.length>12?' 等。':'。'));
  function restore(base:JsonObject,key:string,label:string,original:JsonObject[],retained:Set<JsonObject>){
    const candidate=()=>({...base,[key]:original.filter(row=>retained.has(row))});
    function add(batch:JsonObject[]){
      if(!batch.length || probes<=0)return;
      for(const row of batch)retained.add(row);
      if(test(candidate()))return;
      for(const row of batch)retained.delete(row);
      if(batch.length>1){
        const half=Math.ceil(batch.length/2);
        add(batch.slice(0,half));add(batch.slice(half));
      }
    }
    add(original.filter(row=>!retained.has(row)));
    const omitted=original.filter(row=>!retained.has(row));
    if(omitted.length)excludedNote(label,omitted);
    return candidate();
  }
  for(const [key,label] of sections){
    const original=list(pkg[key]??[]).map(object);
    if(!original.length)continue;
    const retained=new Set(original.filter(row=>key==='entities' && (row.key===start.actor || row.key===start.location)));
    if(retained.size<original.length && test({...pkg,[key]:[...retained]}))
      return restore(pkg,key,label,original,retained);
  }
  // Several collections can fail independently. Reintroduce them in dependency order.
  let core={...pkg};
  for(const [key] of sections)if(key!=='entities')core[key]=[];
  if(!test(core)){
    const {characters,...simpleStart}=start;
    if(!characters || !test({...core,start:simpleStart}))return undefined;
    core.start=simpleStart;notes.push('基础选角配置已改为开局调查员。');
  }
  for(const [key,label] of [...sections].reverse()){
    if(key!=='entities')core=restore(core,key,label,list(pkg[key]??[]).map(object),new Set());
  }
  return core;
}

// Only take expressly player-facing, literal opening text into the last-resort snapshot.
function basicPreview(doc:JsonObject):JsonObject {
  const version=typeof doc.revision==='string' && /^[a-zA-Z0-9_.-]{1,64}$/.test(doc.revision)?doc.revision:'preview';
  const title=typeof doc.title==='string'&&doc.title.trim()?doc.title.slice(0,256).replace(/[\uD800-\uDFFF]/gu,'�'):'未命名模组';
  const opening=typeof doc.opening==='string'&&!/[{}]|\/api\/modules\//.test(doc.opening)?doc.opening.slice(0,4000).replace(/[\uD800-\uDFFF]/gu,'�'):'';
  const body=opening||'模组开场尚未就绪，可以在此体验试玩操作。';
  return {format_version:1,rule_id:'rule-coc7',key:'editor-preview',revision:version,title,
    summary:'基础试玩 · 当前仅开放开局场景。',opening:body,start:{actor:'player',location:'room'},
    entities:[{key:'room',kind:'location',name:'开局场景',properties:{public_description:body}},
      {key:'player',kind:'actor',name:'试玩调查员',initial:{location:'room',attributes:{str:50,con:50,siz:50,dex:50,app:50,int:50,pow:50,edu:50}}}],
    actions:[{key:'read_opening',label:'回顾开场',plan:{format_version:1,steps:[{key:'read',branches:{automatic:{text:body,effects:[]}}}]}}]};
}

export function publishPreviewSnapshot(store:LocalStore,snapshot:PreviewSnapshot,hash:string,codes:ReadonlySet<string>,read:(key:unknown)=>Uint8Array){
  let engineIssue:PreviewRepairIssue|undefined;
  const notes:string[]=[],issues=[...(snapshot.repairIssues??[])];
  let catalog=snapshot.catalog,module=snapshot.module,basicMode=snapshot.basicMode===true;
  let source:JsonObject={};
  try{source=object(decode(module));}
  catch(error){issues.unshift({path:'/',code:'UNREADABLE_PACKAGE'});notes.push('模组格式无法读取（'+dataFailure(error)+'），仅开放基础试玩。');basicMode=true;}
  let data=basicMode?basicPreview(source):source;
  if(basicMode)module=encode(data,false);
  const publish=(c:Connection,data:JsonObject)=>publishModule(c,data,codes,{read},'preview');
  try{store.atomic(c=>publishRules(c,object(decode(catalog)),hash,codes));}
  catch(error){
    const reason=dataFailure(error);
    catalog=encode(builtinCatalog() as unknown as JsonObject,false);
    store.atomic(c=>publishRules(c,object(decode(catalog)),hash,codes));
    issues.push({path:'/rule_catalog',code:'RULE_CATALOG'});
    notes.push('规则目录校验失败（'+reason+'），改用内置 CoC7 目录。');
  }
  let release:string;
  try{release=store.atomic(c=>publish(c,data));}
  catch(error){
    const reason=dataFailure(error);
    const code=error instanceof AppError || error instanceof RuleError?error.code:'ENGINE_VALIDATION';
    const location:Record<string,string>={START_ACTOR:'/start/actor',START_LOCATION:'/start/location',START_TIME:'/start/time',START_TIME_CONFLICT:'/start/time',OPENING_VARIABLE:'/opening'};
    engineIssue={path:location[code]??'/',code};
    notes.push('游戏引擎校验：'+reason+'。');
    let repaired:JsonObject|undefined;
    const accepts=(candidate:JsonObject)=>{
      try {
        store.atomic(()=>store.speculate(c=>{publish(c,candidate);validateData(c);}));
        return true;
      }catch(e){dataFailure(e);return false;}
    };
    try{
      const pkg=data,start=object(pkg.start);
      const skills=new Set(list(object(decode(catalog)).skills).map(row=>object(row).code));
      for(const actor of list(pkg.entities).map(object)){
        const initial=object(actor.initial??{}),values=object(initial.skills??{});
        for(const key of Object.keys(values))if(!skills.has(key)){
          delete values[key];notes.push('角色「'+actor.name+'」略过目录中不存在的技能 '+key+'。');
        }
      }
      if(accepts(pkg))repaired=pkg;
      if(!repaired && start.characters){
        const {characters,...simpleStart}=start;
        const candidate={...pkg,start:simpleStart};
        if(accepts(candidate)){repaired=candidate;notes.push('选角配置无法载入，使用开局调查员。');}
      }
      if(!repaired)repaired=isolateRecords(pkg,accepts,notes);
    }catch(e){dataFailure(e);}
    if(repaired){data=repaired;}
    else{
      data=basicPreview(source);basicMode=true;
      notes.push('关联内容无法独立载入，已切换基础试玩：可进入开局场景并回顾公开开场；原有互动、结局和配图暂时略过。');
    }
    module=encode(data,false);
    release=store.atomic(c=>publish(c,data));
  }
  const scenes:PreviewSnapshot['scenes']=[];
  if(!basicMode){
    const save=(c:Connection,scene:PreviewSnapshot['scenes'][number])=>put(c,release,prepare({slot:'background',entity_def_id:release+':'+scene.key,local_path:scene.file,alt:scene.name},read),0);
    try{
      store.atomic(c=>{for(const scene of snapshot.scenes)save(c,scene);});
      for(const scene of snapshot.scenes)scenes.push(scene);
    }catch(error){
      dataFailure(error);
      for(const scene of snapshot.scenes){
        try{store.atomic(c=>save(c,scene));scenes.push(scene);}
        catch(e){notes.push('地点「'+scene.name+'」略过配图（'+dataFailure(e)+'）。');}
      }
    }
  }
  return {notes,basicMode,report:basicMode?repairReport(issues,engineIssue):null,endingCount:list(data.endings??[]).length,resolved:{...snapshot,catalog,module,scenes,files:basicMode?new Map<string,Uint8Array>():snapshot.files}};
}
