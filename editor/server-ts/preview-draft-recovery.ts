import {COLLECTIONS,copy,Invalid} from './document.js';
import {documentReferences} from './document-validation.js';
import {authoringCatalog} from './catalog.js';
import {ATTRIBUTES,integer,UUID} from './validation-context.js';
import {recordTemplate} from './document-edits.js';
import {compileModule} from './preview-compiler.js';
import {object,list,text,type JsonObject} from '../../packages/contracts/json-data.js';
import {endingPriorityIssues} from '../../packages/contracts/contracts.js';
import {lacksEndingConditions} from '../shared/preview-endings.js';
import type {Validate} from './store.js';

const rows=(doc:JsonObject,key:string)=>list(doc[key]??[]).map(object);

function repairStart(doc:JsonObject,notes:Set<string>){
  const start=object(doc.start),entities=rows(doc,'entities');
  for(const kind of ['location','actor'] as const){
    const selected=entities.find(row=>row.id===start[kind] && row.kind===kind);
    if(selected)continue;
    const label=kind==='actor'?'调查员':'地点';
    const row=recordTemplate('entities',{kind,name:'试玩'+label,initial:kind==='actor'?{location:start.location!}:{}});
    list(doc.entities).push(row);start[kind]=row.id!;
    notes.add('开局'+label+'缺失或引用无效，使用临时'+label+'。');
  }
  const phases=rows(doc,'phases');
  if(!phases.length && start.phase){delete start.phase;notes.add('引用的开局阶段已缺失，试玩使用无分幕模式。');}
  if(phases.length&&!phases.some(row=>row.id===start.phase)){
    start.phase=phases[0]!.id!;notes.add('开局阶段缺失，试玩从第一幕开始。');
  }
}

function repairPriorities(doc:JsonObject,notes:Set<string>){
  const endings=rows(doc,'endings');
  const issues=endingPriorityIssues(endings.map(r=>lacksEndingConditions(r)?null:r));
  const occupied=new Set(endings.map(r=>String(r.priority)));
  let next=0;
  for(const issue of issues){
    while(occupied.has(String(next)))next++;
    const row=endings[Number(issue.path.split('/')[2])]!;
    row.priority=next;occupied.add(String(next));
    notes.add(`${issue.path} · 结局「${row.name||'未命名'}」优先级缺失、无效或重复，本次使用 ${next}。`);
  }
}

// Work on a copy. Remove an entire invalid interaction rather than relaxing its visibility condition.
function repairConflicts(doc:JsonObject,issues:JsonObject[],notes:Set<string>){
  const removals=new Map<string,Set<JsonObject>>(),collections=new Map<string,JsonObject[]>();
  let skillCodes:Set<string>|undefined;
  let changed=false;
  for(const issue of issues){
    const path=text(issue.path),[,collection='',index='',field='']=path.split('/');
    const why=path+' · '+text(issue.message);
    if(collection==='rule_catalog' && doc.rule_catalog){
      delete doc.rule_catalog;notes.add(why+'；改用内置规则目录。');changed=true;continue;
    }
    if(collection==='rule_config' && (Object.keys(object(doc.rule_config)).length || object(doc.start).characters)){
      doc.rule_config={};delete object(doc.start).characters;
      notes.add(why+'；使用默认建卡规则和开局调查员。');changed=true;continue;
    }
    if(collection==='start' && index==='time'){
      object(doc.start).time={day:1,minute_of_day:480};notes.add(why+'；试玩从第 1 天 08:00 开始。');changed=true;continue;
    }
    if(collection==='start' && index==='characters' && object(doc.start).characters){
      delete object(doc.start).characters;notes.add(why+'；本次直接使用开局调查员。');changed=true;continue;
    }
    if(collection==='opening' && doc.opening){doc.opening='';notes.add(why+'；跳过未完成的开场文字。');changed=true;continue;}
    if(!COLLECTIONS.some(key=>key===collection)||!index)continue;
    const records=collections.get(collection)??rows(doc,collection);
    collections.set(collection,records);
    const row=/^\d+$/.test(index)?records[Number(index)]:records.find(r=>r.id===index);
    if(!row)continue;
    if(collection==='entities' && field==='initial'){
      const initial=object(row.initial??{}),[part,key]=path.split('/').slice(4);
      if(part==='skills'){
        skillCodes??=new Set(authoringCatalog(doc).skills.map(r=>r.code));
        const values=object(initial.skills);
        for(const [skill,value] of Object.entries(values))if(!skillCodes.has(skill)||!integer(value,0,10000)){
          delete values[skill];notes.add(why+'；仅略过「'+row.name+'」的技能 '+skill+'。');changed=true;
        }
        continue;
      }
      if(part==='attributes'){
        const values=object(initial.attributes);
        if(key)delete values[key];else for(const k of Object.keys(values))if(!ATTRIBUTES.has(k))delete values[k];
        notes.add(why+'；略过无效属性，缺少的基础属性按试玩默认值计算。');changed=true;continue;
      }
    }
    if(issue.code==='DESCRIPTION_CONFLICT' && collection==='entities'){
      delete row.description_ref;row.description='';notes.add(why+'；试玩采用已标为玩家可见的描述。');changed=true;continue;
    }
    if(issue.code==='DIALOGUE_DEFINITION_CONFLICT' && collection==='entities'){
      delete object(row.properties).dialogue;notes.add(why+'；试玩采用对话编辑器中的内容。');changed=true;continue;
    }
    if(collection==='entities' && ['scene_image_asset','portrait_asset','item_image_asset'].includes(field) && row[field]){
      delete row[field];notes.add(why+'；仅略过此配图。');changed=true;continue;
    }
    if(collection==='actions' && field==='hotspot' && 'hotspot' in row){
      delete row.hotspot;notes.add(why+'；仅略过无效的行动热区坐标。');changed=true;continue;
    }
    if(collection==='phases' && ['body','body_ref','name','summary','exit','interlude'].includes(field)){
      if(field==='exit')row.exit={condition:{predicate:'always'}};
      else if(field==='interlude')row.interlude=null;
      else if(field==='body'||field==='body_ref'){delete row.body_ref;row.body='本幕正文待完善。';}
      else row[field]='待完善阶段';
      notes.add(why+'；本幕使用临时'+({exit:'手动离幕',interlude:'空幕间',name:'名称',summary:'概要',body:'正文',body_ref:'正文'}[field])+'。');changed=true;continue;
    }
    const rejected=removals.get(collection)??new Set();
    rejected.add(row);removals.set(collection,rejected);
    notes.add(why+'；本次略过「'+String(row.name??row.key??row.id)+'」。');
  }
  for(const [key,removed] of removals){doc[key]=rows(doc,key).filter(row=>!removed.has(row));changed=true;}
  return changed;
}

export interface DraftRepairIssue {path:string;code:string}

const reasonCodes=new Map([
  ['格式版本或规则标识不正确','MODULE_FORMAT'],['记录 ID 不合法','RECORD_ID'],['模组 ID 不合法','RECORD_ID'],
  ['记录 ID 重复','RECORD_ID'],['稳定 key 重复、保留或不合法','CONTENT_KEYS'],
  ['引用不存在或不属于当前模组','DRAFT_REFERENCE'],['正文 content 变量引用不存在','DRAFT_REFERENCE'],
  ['引用类型错误','REFERENCE_TYPE'],['对象类型不符合要求','REFERENCE_TYPE'],['待选择引用','MISSING_REFERENCE'],
  ['条件待完善','CONDITION'],['条件参数待完善','CONDITION'],['条件类型或嵌套深度不合法','CONDITION'],
  ['未知模组字段','UNKNOWN_FIELD'],['记录集合须为数组，最多 10000 条','COLLECTION_SHAPE'],
]);

// A fatal validation error can mask other broken links. Inspect the original graph using
// the same reference traversal as the document validator, including rows skipped on retry.
export function missingDraftReferences(doc:JsonObject,report:(issue:DraftRepairIssue)=>void){
  const ids=new Set<string>();
  for(const key of COLLECTIONS){
    const records=doc[key];
    if(Array.isArray(records))for(const row of records){
      if(row && typeof row==='object' && 'id' in row && typeof row.id==='string')ids.add(row.id);
    }
  }
  for(const [path,id] of documentReferences(doc))if(!ids.has(id))report({path,code:'DRAFT_REFERENCE'});
}

export function compilePreviewDraft(input:JsonObject,version:string,validate:Validate,notes:Set<string>,report:(issue:DraftRepairIssue)=>void){
  const doc=copy(input);
  const positions=new WeakMap<object,number>();
  for(const key of COLLECTIONS){
    const records=doc[key];
    if(Array.isArray(records))records.forEach((row,i)=>{if(row && typeof row==='object')positions.set(row,i);});
  }
  repairPriorities(doc,notes);
  for(let pass=0;pass<12;pass++){
    repairStart(doc,notes);
    let result:JsonObject;
    try{result=compileModule(doc,version,validate);}
    catch(error){
      if(!(error instanceof Invalid))throw error;
      result={ready:false,conflicts:[{path:error.path,message:error.message}]};
    }
    if(result.ready)return {doc,result};
    const issues=list(result.conflicts).map(object);
    for(const issue of issues){
      const parts=text(issue.path).split('/'),key=parts[1]??'',index=parts[2]??'';
      const records=doc[key];
      if(COLLECTIONS.some(c=>c===key) && Array.isArray(records) && (/^\d+$/.test(index)||UUID.test(index))){
        const row=UUID.test(index)?records.find(r=>r && typeof r==='object' && 'id' in r && r.id===index):records[Number(index)];
        const original=row && typeof row==='object'?positions.get(row):undefined;
        if(original===undefined)parts.splice(2);else parts[2]=String(original);
      }
      report({path:parts.join('/')||'/',code:reasonCodes.get(text(issue.message))??String(issue.code??'INVALID_DRAFT')});
    }
    if(!repairConflicts(doc,issues,notes))throw new Error(issues.map(i=>i.path+' · '+i.message).join('；'));
  }
  report({path:'/',code:'DEPENDENT_RECORDS'});
  throw new Error('草稿仍有相互依赖的无效引用');
}
