import {ToolRegistry} from './tool-registry.js';
import {z} from 'zod';
import {list,object,text,type JsonObject} from '../../packages/contracts/json-data.js';
import {JsonFloat} from '../../packages/contracts/codec.js';
import {applyActionHotspot} from '../shared/action-hotspots.js';
import {truthEntries,setTruth,type TruthSource} from '../shared/truth.js';
import {saveClue} from '../shared/clues.js';
import {recordTemplate} from './document-edits.js';
import {imageUsages} from '../shared/image-usages.js';
import {encounterSchema} from '../shared/encounters.js';
import {encounterIssues,type EncounterIssue} from '../shared/encounter-issues.js';
import {exportName} from '../shared/export-format.js';
import {buildExport} from '../src/export-bundle.js';
import {phaseTimeline,activeAt,speechAt} from '../src/storyboard-speech.js';
import type {Document} from '../src/model.js';
import {EditorBridge,identifier} from './bridge.js';
import {copy,Invalid} from './document.js';
import {ValidationContext} from './validation-context.js';
import {validatePath} from './movement-validation.js';
import {toolResult} from './tool-registry.js';

const read={readOnlyHint:true,destructiveHint:false,openWorldHint:false};
const write={readOnlyHint:false,destructiveHint:true,openWorldHint:false};
const moduleInput={module_id:z.string()};
const editing={...moduleInput,expected_revision:z.string()};
const minute=z.number().int().nonnegative();
const paging={offset:z.number().int().nonnegative().default(0),limit:z.number().int().min(1).max(250).default(100)};
const clueSource=z.strictObject({kind:z.literal('information'),id:z.string(),field:z.enum(['text','truth'])});
const source=z.discriminatedUnion('kind',[clueSource,z.strictObject({kind:z.literal('phase'),id:z.string(),phase:z.string()}),
  z.strictObject({kind:z.literal('location'),id:z.string()}),z.strictObject({kind:z.literal('scene'),id:z.string()})]);
const fields=z.record(z.string(),z.unknown());
const hotspotCoord=z.preprocess(value=>value instanceof JsonFloat?value.value:value,z.number().min(0).max(100)).meta({type:'number',minimum:0,maximum:100});
const hotspotInput=z.strictObject({x:hotspotCoord,y:hotspotCoord}).nullable().describe('相对 16:9 场景背景图左上角的百分比中心点 {x, y}（0–100，建议整数或 1 位小数）；传 null 清除热区。');

function page<T>(records:T[],offset:number,limit:number){
  return {entries:records.slice(offset,offset+limit),total:records.length,next_offset:offset+limit<records.length?offset+limit:null};
}
function sameSource(a:TruthSource,b:TruthSource){
  if(a.kind!==b.kind||a.id!==b.id)return false;
  if(a.kind==='information'&&b.kind==='information')return a.field===b.field;
  if(a.kind==='phase'&&b.kind==='phase')return a.phase===b.phase;
  return true;
}
async function changeClues(bridge:EditorBridge,moduleId:string,revision:string,change:(doc:Document)=>TruthSource){
  return bridge.lock.run(async()=>{
    const snapshot=await bridge.current(moduleId,revision),before=object(snapshot.document),doc=copy(before) as Document;
    const source=change(doc);
    return toolResult({...await bridge.write(moduleId,before,doc,revision),source});
  });
}

export function registerAuthoringTools(server:ToolRegistry,bridge:EditorBridge){
  server.registerTool('editor_list_truth_entries',{description:'汇总全模组线索、地点、分幕与分时场景的真相和调查员可能获知的正文，返回分类计数及各条目的 source。',annotations:read,
    inputSchema:{...moduleInput,is_truth:z.boolean().optional(),...paging}},async({module_id,is_truth,offset,limit})=>{
    const snapshot=await bridge.read(module_id),entries=truthEntries(object(snapshot.document));
    const truths=entries.filter(e=>e.isTruth).length;
    return toolResult({revision:snapshot.revision,counts:{truth:truths,discoverable:entries.length-truths},
      ...page(entries.filter(e=>is_truth===undefined||e.isTruth===is_truth),offset,limit)});
  });
  server.registerTool('editor_set_truth',{description:'传回清单中的 source，切换这一段内容的真相分类。',annotations:write,
    inputSchema:{...editing,source,is_truth:z.boolean()}},async({module_id,expected_revision,source,is_truth})=>
    changeClues(bridge,module_id,expected_revision,doc=>{
      if(!truthEntries(doc).some(e=>sameSource(e.source,source)))throw Error('该条目已不存在，请重新读取真相清单');
      setTruth(doc,source,is_truth);
      return source;
    }));
  server.registerTool('editor_save_clue',{description:'新建、编辑或补充线索的一段正文和分类。省略 source 新建，编辑已被其他记录引用的共享正文时自动为本条线索独立保存。',annotations:write,
    inputSchema:{...editing,name:z.string().trim().min(1).max(8000),body:z.string().trim().min(1).max(8000),is_truth:z.boolean(),source:clueSource.optional()}},
    async({module_id,expected_revision,name,body,is_truth,source})=>changeClues(bridge,module_id,expected_revision,doc=>
      saveClue(doc,{name,body,isTruth:is_truth,...(source?{source}:{})})));
  server.registerTool('editor_set_action_hotspot',{
    description:'为可交互对象（物品/物件/容器）或非移动类行动设置/清除 16:9 场景背景图热区坐标（actions[].hotspot，0–100 百分比中心点）。可传 action_id 编辑已有行动，或传 object_id 自动匹配/新建该对象在目标地点的交互行动，并自动将 visibility 限定到 location_id；传 hotspot=null 清除热区。返回保存结果及安全边距（x∈[8,92], y∈[14,86]）、防重叠（≥10%）与名称长度（2–6 字）自检提示。',
    annotations:write,
    inputSchema:{
      ...editing,
      action_id:z.string().optional().describe('已有非移动行动 UUID；与 object_id 至少填一个。'),
      object_id:z.string().optional().describe('物品/物件/容器实体 UUID；该对象尚无行动时会自动创建一条交互行动。'),
      location_id:z.string().optional().describe('热区所属地点实体 UUID；设置热区时自动将 visibility 限定在该地点。'),
      hotspot:hotspotInput,
      label:z.string().trim().min(1).max(200).optional().describe('可选，设置或修改热区行动名称（建议 2–6 字）。'),
      body:z.string().max(8000).optional().describe('可选，按 object_id 自动新建行动时写入的默认正文。'),
    },
  },async({module_id,expected_revision,action_id,object_id,location_id,hotspot,label,body})=>
    bridge.lock.run(async()=>{
      const snapshot=await bridge.current(module_id,expected_revision),before=object(snapshot.document),doc=copy(before);
      const receipt=applyActionHotspot(doc,{
        actionId:action_id,objectId:object_id,locationId:location_id,hotspot,label,body,
        createAction:extra=>recordTemplate('actions',extra as JsonObject) as {id:string;[key:string]:any},
      });
      const saved=await bridge.write(module_id,before,doc,expected_revision);
      return toolResult({...saved,...receipt});
    }));
  server.registerTool('editor_list_image_usages',{description:'列出全模组实际配图位置及正文，包含分支场景的幕、地点、线路和分钟，可按 asset_id 筛选。',annotations:read,
    inputSchema:{...moduleInput,asset_id:z.string().optional(),...paging}},async({module_id,asset_id,offset,limit})=>{
      const snapshot=await bridge.read(module_id),entries=imageUsages(object(snapshot.document) as Document);
      const used=entries.filter(e=>e.images.length&&(asset_id===undefined||e.images.some(img=>img.asset_id===asset_id)));
      return toolResult({revision:snapshot.revision,...page(used,offset,limit)});
    });
  server.registerTool('editor_preview_timeline',{description:'按编辑器排练规则计算本幕活动起止、对白轮次、分支选择时刻及指定分钟正在持续的行动和台词。choices 使用提示的锚点分钟与分支名，空字符串跳过。',annotations:read,
    inputSchema:{...moduleInput,phase_id:z.string(),at_minute:minute.default(0),choices:z.array(z.strictObject({at_minute:minute,branch:z.string()})).default([]),...paging}},
    async({module_id,phase_id,at_minute,choices,offset,limit})=>{
      const snapshot=await bridge.read(module_id),doc=object(snapshot.document) as Document;
      if(!doc.phases.some(p=>p.id===phase_id))throw Error('找不到指定幕');
      const {schedule,route,board}=phaseTimeline(doc,phase_id);
      if(at_minute>schedule.limit)throw Error('分钟超出本幕范围');
      const selected=new Map<number,string>();
      for(const choice of choices){
        const stop=schedule.stops.find(s=>s.minute===choice.at_minute&&s.branches.size);
        if(!stop||choice.branch&&!stop.branches.has(choice.branch)||selected.has(choice.at_minute))throw Error('对白分支或选择时刻无效或重复');
        selected.set(choice.at_minute,choice.branch);
      }
      const active=activeAt(schedule,at_minute,selected);
      return toolResult({revision:snapshot.revision,phase_id,at_minute,track:route.trackAt(at_minute),end_minute:board?.end_minute??null,
        stops:schedule.stops.map(s=>({...s,branches:[...s.branches]})),activities:page(schedule.activities,offset,limit),active,frame:speechAt(active,at_minute)??null});
    });
  server.registerTool('editor_validate_encounter',{description:'只读检查拟保存的战斗或追逐，以及随遭遇新建的通道。返回 issues、路径和当前 revision，支持检查尚未完成的草案。',annotations:read,
    inputSchema:{...moduleInput,encounter:fields,new_paths:z.array(fields).default([])}},async({module_id,encounter,new_paths})=>{
      const snapshot=await bridge.read(module_id),doc=object(snapshot.document),parsed=encounterSchema.safeParse(encounter);
      const issues:EncounterIssue[]=[];
      if(!parsed.success)issues.push(...parsed.error.issues.map(i=>({path:'/encounter/'+i.path.join('/'),message:i.message,invalid:true})));
      const paths=list(doc.paths).map(object),proposed=new_paths as JsonObject[];
      for(const [i,path] of proposed.entries()){
        if(paths.some(p=>p.from===path.from&&p.to===path.to||(p.direction==='both'||path.direction==='both')&&p.to===path.from&&p.from===path.to))
          issues.push({path:'/new_paths/'+i,message:'地点间已存在这个方向的通道',invalid:true});
        paths.push(path);
      }
      const candidate={...doc,paths,encounters:[...list(doc.encounters).filter(row=>object(row).id!==encounter.id),encounter as JsonObject]};
      try{
        const context=new ValidationContext(candidate,doc);
        for(const [i,path] of proposed.entries()){
          try{validatePath(context,path,'/new_paths/'+i);}
          catch(error){if(!(error instanceof Invalid))throw error;issues.push({path:error.path,message:error.message,invalid:true});}
        }
        issues.push(...context.issues);
      }catch(error){if(!(error instanceof Invalid))throw error;issues.push({path:error.path,message:error.message,invalid:true});}
      if(parsed.success){
        const skills=new Set(list(object(snapshot.catalog).skills).map(s=>text(object(s).code)));
        issues.push(...encounterIssues(candidate,parsed.data,skills).map(i=>({...i,path:'/encounter'+i.path})));
      }
      return toolResult({revision:snapshot.revision,valid:issues.length===0,issues});
    });
  server.registerTool('editor_export_manuscript',{description:'按当前修订生成整本文稿 PDF、按幕 PDF 压缩包或带素材的 Markdown 压缩包。保存在模组的 exports 目录并返回下载地址。',annotations:{...write,destructiveHint:false},
    inputSchema:{...editing,format:z.enum(['pdf','markdown']),layout:z.enum(['whole','phases']).default('whole')}},
    async({module_id,expected_revision,format,layout})=>{
      if(format==='markdown'&&layout!=='whole')throw Error('Markdown 导出使用整本布局');
      const snapshot=await bridge.current(module_id,expected_revision),doc=object(snapshot.document);
      const path='/modules/'+identifier(module_id);
      let blob:Blob;
      if(format==='pdf'){
        const response=await bridge.raw('POST',path+'/pdf',{params:{layout},headers:{'If-Match':'"'+expected_revision+'"'}});
        if(!response.ok)throw Error((await response.json()).message || '无法生成 PDF');
        blob=await response.blob();
      }else{
        const files=list(snapshot.files).map(object).map(f=>({id:text(f.id),mime:text(f.mime)}));
        const skills=list(object(snapshot.catalog).skills).map(object).map(s=>({code:text(s.code),name:text(s.name)}));
        blob=await buildExport(doc,files,skills,format,layout,async id=>{
          const response=await bridge.raw('GET',path+'/files/'+identifier(id));
          if(!response.ok)throw Error('无法读取模组附件 '+id);
          return new Uint8Array(await response.arrayBuffer());
        },undefined,exportName(text(doc.title),new Date()));
      }
      const file=object(await bridge.request('POST',path+'/exports',{params:{format,layout},content:new Uint8Array(await blob.arrayBuffer()),
        headers:{'Content-Type':blob.type,'If-Match':'"'+expected_revision+'"'}}));
      return toolResult({...file,module_id,revision:expected_revision,format,layout,bytes:blob.size,
        download_url:'/solo-trpg-storyboard/api'+path+'/exports/'+encodeURIComponent(text(file.filename))});
    });
}
