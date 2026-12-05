import {ToolRegistry} from './tool-registry.js';
import { z } from 'zod';
import { decode, encode } from '../../packages/contracts/codec.js';
import { object,list,text,type JsonObject } from '../../packages/contracts/json-data.js';
import { EditorBridge,identifier } from './bridge.js';
import { COLLECTIONS,DEFAULT_START_LOCATION,copy } from './document.js';
import { recordTemplate,type Edit } from './document-edits.js';
import { projectStoryboard } from './storyboard.js';
import { phaseDialogue,phaseRelations,locationVisitors } from './author-queries.js';
import { uploadLocalAsset } from './tool-assets.js';
import { registerStoryboardTools } from './storyboard-actions.js';
import { registerAuthoringTools } from './authoring-tools.js';
import { toolResult as result } from './tool-registry.js';
import schema from './editor-schema.json' with {type:'json'};
const fields = z.record(z.string(),z.unknown()),collection = z.enum(COLLECTIONS);
const operation = z.discriminatedUnion('op',[
  z.object({op:z.literal('set_module'),fields}).strict(),
  z.object({op:z.literal('put_record'),collection,record:fields}).strict(),
  z.object({op:z.literal('patch_record'),collection,id:z.string(),fields:fields.default({}),unset:z.array(z.string()).default([])}).strict(),
  z.object({op:z.literal('delete_record'),collection,id:z.string()}).strict(),
  z.object({op:z.literal('reorder_records'),collection,ids:z.array(z.string())}).strict(),
  z.object({op:z.literal('copy_dialogue'),source_actor:z.string(),target_actor:z.string()}).strict(),
  z.object({op:z.literal('split_path'),id:z.string()}).strict(),
  z.object({op:z.literal('migrate_opening'),name:z.string().default('序幕')}).strict(),
  z.object({op:z.literal('set_storyboard_storage'),node:z.string(),hidden:z.boolean()}).strict(),
]);
// DSH provides parsed JS objects. Raw JSON also preserves wide integers and decimal tokens.
const rawJson=z.string().transform((value,ctx):unknown=>{
  try {return decode(value);}
  catch {ctx.addIssue({code:'custom',message:'JSON 文本无效'});return z.NEVER;}
});
const operationsSchema=z.array(operation);
const read = {readOnlyHint:true,destructiveHint:false,openWorldHint:false},write = {readOnlyHint:false,destructiveHint:true,openWorldHint:false};
export function editingTools(bridge:EditorBridge) {
  const server = new ToolRegistry();
  server.registerTool('editor_status',{description:'检查正式 Editor 连接与规则标识。',annotations:read},async () => result(await bridge.request('GET','/health')));
  server.registerTool('editor_get_schema',{description:'获取所有可编辑集合的模板、字段和操作约定；规则参数另见 editor_get_catalog。',annotations:read},async () => result(schema));
  server.registerTool('editor_get_catalog',{description:'读取技能、规则选项、谓词、效果、机制参数及其他只读规则目录。',annotations:read,inputSchema:{module_id:z.string().nullable().default(null)}},async ({module_id}) => result(await bridge.request('GET','/catalog',module_id ? {params:{module_id:identifier(module_id)}} : {})));
  server.registerTool('editor_get_mechanism',{description:'查看已注册通用机制的只读源代码。',annotations:read,inputSchema:{code:z.string()}},async ({code}) => result(await bridge.request('GET','/mechanisms/'+encodeURIComponent(code))));
  server.registerTool('editor_list_modules',{description:'列出正式 Editor 的现有模组。',annotations:read},async () => result({modules:await bridge.request('GET','/modules')}));
  server.registerTool('editor_create_module',{
    description:'创建模组，保存简介、开场正文和首个地点。省略地点时使用「起始地点」。返回模组身份、完整文档和 revision。',
    annotations:write,
    inputSchema:{title:z.string(),location:z.string().default(DEFAULT_START_LOCATION),summary:z.string().default(''),opening:z.string().default('')},
  },async args => {const doc = object(await bridge.request('POST','/modules',{json:args})),id = text(doc.id); return result({...await bridge.read(id),module_id:id});});
  server.registerTool('editor_delete_module',{
    description:'永久删除整个模组及其全部记录、受管资料和导出文件（不可撤销）。所有删除操作都必须先向用户说明待删除模组名称与不可逆后果并等待用户手动确认，严禁代用户确认。确认后须传入最新 expected_revision、完整模组名称 confirm_title，并将 user_confirmed 设为 true。',
    annotations:write,
    inputSchema:{
      module_id:z.string(),
      expected_revision:z.string(),
      confirm_title:z.string().describe('待删除模组的完整名称，须与模组当前 title 完全一致。'),
      user_confirmed:z.boolean().describe('必须为 true；仅在用户明确手动确认删除该模组后才能设为 true，禁止模型自行确认。'),
    },
  },async ({module_id,expected_revision,confirm_title,user_confirmed}) => {
    if (!user_confirmed) throw new Error('删除模组属于不可逆操作，必须先向用户说明待删除的模组名称并取得用户手动确认，确认后再将 user_confirmed 设为 true 并传入完整 confirm_title 重试。');
    return result(await bridge.deleteModule(module_id,expected_revision,confirm_title));
  });
  server.registerTool('editor_read_module',{description:'读取完整可编辑文档、待完善项、资料元数据及当前 revision。',annotations:read,inputSchema:{module_id:z.string()}},async ({module_id}) => result(await bridge.read(module_id)));
  server.registerTool('editor_read_storyboard',{description:'读取指定幕和时刻的角色位置、此前行动、交互对象、收纳、通道、时间点和战斗/追逐配置。指定 location_id 时返回该场景、在场 NPC、交互对象及此处的遭遇。',annotations:read,inputSchema:{module_id:z.string(),phase_id:z.string(),location_id:z.string().optional(),at_minute:z.number().int().default(0)}},async ({module_id,phase_id,at_minute,location_id}) => {const snapshot = await bridge.read(module_id); return result({revision:snapshot.revision!,...projectStoryboard(object(snapshot.document),identifier(phase_id),at_minute,location_id===undefined?undefined:identifier(location_id))});});
  registerStoryboardTools(server,bridge);
  registerAuthoringTools(server,bridge);
  const phaseQuery = {module_id:z.string(),phase_id:z.string()};
  server.registerTool('editor_query_phase_dialogue',{
    description:'按分钟、对白分支和轮次读取整幕故事板台词。默认沿已选时间线，timeline=all 包含其他线路。可用 npc_id 查该 NPC 说出及明确旁听的台词，role 可单独筛选 speaker 或 listener。按 next_offset 翻页。',
    annotations:read,inputSchema:{...phaseQuery,npc_id:z.string().optional(),role:z.enum(['participant','speaker','listener']).optional(),
      timeline:z.enum(['selected','all']).default('selected'),offset:z.number().int().min(0).default(0),limit:z.number().int().min(1).max(250).default(100)}
  },async ({module_id,phase_id,...filter})=>{
    const snapshot=await bridge.read(module_id);
    return result({revision:snapshot.revision!,...phaseDialogue(object(snapshot.document),identifier(phase_id),filter)});
  });
  server.registerTool('editor_list_phase_relations',{
    description:'查看幕管理中的关联内容，含全剧本记录、限定本幕的记录及其类型。',
    annotations:read,inputSchema:{...phaseQuery,category:z.enum(['location','actor','object','dialogue','checks','actions','events']).optional()}
  },async ({module_id,phase_id,category})=>{
    const snapshot=await bridge.read(module_id);
    return result({revision:snapshot.revision!,...phaseRelations(object(snapshot.document),identifier(phase_id),category)});
  });
  server.registerTool('editor_get_deletion_impact',{
    description:'删除前只读查询单条记录的入向引用、来源字段、删除阻碍及可删除时新增的待完善项。实际执行删除前仍必须向用户说明结果并取得用户手动确认。',
    annotations:read,inputSchema:{module_id:z.string(),record_id:z.string()}
  },async ({module_id,record_id})=>result(await bridge.request('GET','/modules/'+identifier(module_id)+'/deletion-impact/'+identifier(record_id))));
  server.registerTool('editor_list_planned_visitors',{
    description:'作者按目的地查看计划到访的 NPC，按角色归并已启用的行程，保留触发时间、事件和条件。查询当前在场角色请用 editor_read_storyboard。',
    annotations:read,inputSchema:{module_id:z.string(),location_id:z.string()}
  },async ({module_id,location_id})=>{
    const snapshot=await bridge.read(module_id);
    return result({revision:snapshot.revision!,...locationVisitors(object(snapshot.document),identifier(location_id))});
  });
  server.registerTool('editor_record_template',{description:'生成新记录（不保存）。fields 覆盖模板；关联所需 UUID 通过 put_record 一并保存。',annotations:read,inputSchema:{collection,fields:fields.nullable().default(null)}},async ({collection,fields}) => result(recordTemplate(collection,(fields ?? {}) as JsonObject)));
  server.registerTool('editor_apply_changes',{
    description:'原子编辑：全部记录含幕管理、故事板、独立时间点、头像、增改删/排序；set_storyboard_storage 收纳并清空本幕关联。精确数值可用原始 JSON 数组字符串传入 operations。重要：若 operations 包含 delete_record，必须先向用户说明待删除记录及引用影响（可先调用 editor_get_deletion_impact）并等待用户手动确认，确认后方可将 user_confirmed 设为 true；禁止未经用户手动确认直接删除。',
    annotations:write,
    inputSchema:{
      module_id:z.string(),
      expected_revision:z.string(),
      operations:z.union([operationsSchema,rawJson.pipe(operationsSchema)]),
      user_confirmed:z.boolean().default(false).describe('当 operations 包含 delete_record 时必填且必须为 true；仅在用户明确手动确认后才能设为 true。'),
    },
  },async ({module_id,expected_revision,operations,user_confirmed}) => {
    if (operations.some(op => op.op === 'delete_record') && !user_confirmed) {
      throw new Error('删除记录前必须先向用户说明待删除目标及引用影响（可先调用 editor_get_deletion_impact），待用户手动确认后再将 user_confirmed 设为 true 重试。禁止未经用户手动确认直接删除。');
    }
    return result(await bridge.edit(module_id,expected_revision,operations as Edit[]));
  });
  server.registerTool('editor_replace_module',{
    description:'高级 JSON 全文编辑，document 可传原始 JSON 字符串保留大整数和小数标记。保留身份并通过与 UI 相同的事务及引用校验。重要：若本次替换会删除已有记录，必须先向用户说明待删除内容并等待用户手动确认，确认后方可将 user_confirmed 设为 true；禁止未经用户手动确认直接删除。',
    annotations:write,
    inputSchema:{
      module_id:z.string(),
      expected_revision:z.string(),
      document:z.union([fields,rawJson.pipe(fields)]),
      user_confirmed:z.boolean().default(false).describe('当本次全文替换会删除已有记录时必填且必须为 true；仅在用户明确手动确认后才能设为 true。'),
    },
  },async ({module_id,expected_revision,document,user_confirmed}) => result(await bridge.replace(module_id,expected_revision,document as JsonObject,user_confirmed)));
  for (const redo of [false,true]) server.registerTool(redo ? 'editor_redo' : 'editor_undo',{description:redo ? '重做本会话最近撤销的编辑。' : '撤销本会话最近一次编辑；外部修改后拒绝覆盖。',annotations:write,inputSchema:{module_id:z.string(),expected_revision:z.string()}},async ({module_id,expected_revision}) => result(await bridge.restore(module_id,expected_revision,redo)));
  server.registerTool('editor_search',{description:'搜索对象、正文、笔记和 PDF 文本层，返回记录 ID 与 PDF 页码。',annotations:read,inputSchema:{module_id:z.string(),query:z.string()}},async ({module_id,query}) => result({results:await bridge.request('GET','/modules/'+identifier(module_id)+'/search',{params:{q:query}})}));
  server.registerTool('editor_import_asset',{description:'从明确的本地绝对路径上传 PDF/图片并关联模组，返回 asset、file_id、预览 URL。不执行 OCR。',annotations:write,inputSchema:{module_id:z.string(),expected_revision:z.string(),path:z.string(),name:z.string().nullable().default(null)}},async args => bridge.lock.run(async () => {
    const snapshot = await bridge.current(args.module_id,args.expected_revision);
    const uploaded = await uploadLocalAsset(bridge,args.module_id,args.path,false,args.name);
    const asset = recordTemplate('assets',{file_id:uploaded.id!,name:uploaded.name!,mime:uploaded.mime!,size:uploaded.size!,status:uploaded.status!}),document = copy(object(snapshot.document)); list(document.assets).push(asset);
    let saved:JsonObject; try {saved = await bridge.write(args.module_id,object(snapshot.document),document,args.expected_revision);} catch(error) {throw new Error(String(error instanceof Error ? error.message : error)+'；文件已上传但未关联（file_id='+text(uploaded.id)+'），可重新读取后 put_record 关联，勿重复上传');}
    return result({...saved,asset,file_url:'/solo-trpg-storyboard/api/modules/'+args.module_id+'/files/'+text(uploaded.id)});
  }));
  server.registerTool('editor_read_asset',{description:'读取资料页文本、状态和受管预览地址；图片返回原图，PDF 无文本层不做 OCR。',annotations:read,inputSchema:{module_id:z.string(),asset_id:z.string(),page:z.number().int().default(1)}},async ({module_id,asset_id,page}) => {
    const snapshot = await bridge.read(module_id),asset = list(object(snapshot.document).assets).map(object).find(a => a.id === identifier(asset_id)); if (!asset) throw new Error('资料不属于当前模组');
    const path = '/modules/'+identifier(module_id)+'/files/'+identifier(asset.file_id),meta = object(await bridge.request('GET',path+'/page',{params:{page}})); Object.assign(meta,{asset_id,revision:snapshot.revision,file_url:'/solo-trpg-storyboard/api'+path});
    if (text(meta.mime).startsWith('image/')) {
      if (Number(meta.size) > 10*1024*1024) return result({...meta,preview_status:'图片超过 10 MiB 内联上限，请使用 file_url 查看原图'});
      const response = await bridge.raw('GET',path); if (!response.ok) throw new Error('Editor HTTP '+response.status);
      return {...result(meta),content:[{type:'text',text:encode(meta,false)},{type:'image',mimeType:text(meta.mime),data:Buffer.from(await response.arrayBuffer()).toString('base64')}]};
    }
    return result(meta);
  });
  return server;
}
