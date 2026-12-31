import {currentTool} from './tool-scope.js';
import {ToolRegistry} from './tool-registry.js';
import {z} from 'zod';
import {digest,JsonFloat} from '../../packages/contracts/codec.js';
import {equal,list,object,text,type JsonObject} from '../../packages/contracts/json-data.js';
import {imageTargets,prepareImage,applyImage,type ImageArgs} from '../shared/storyboard-images.js';
import {editBoard,readBoard,type BoardView} from '../shared/storyboard-tools.js';
import {navigationCommand,panelEditAction,playbackCommand} from '../shared/panel-commands.js';
import {boardFor,validMinute} from '../src/storyboard-model.js';
import type {Document} from '../src/model.js';
import {EditorBridge,identifier} from './bridge.js';
import {copy} from './document.js';
import {uploadLocalAsset} from './tool-assets.js';
import {toolResult} from './tool-registry.js';

const minute=z.number().int().nonnegative();
const purpose=z.enum(['portrait','location','item','phase_body','shared_body','description','scene_body','answer_body']);
const snapshotView=z.strictObject({
  module_id:z.string(),expected_revision:z.string(),phase_id:z.string(),at_minute:minute,selected_id:z.string(),view_id:z.string(),
});
const liveView=z.strictObject({panel_id:z.string(),module_id:z.string(),view_id:z.string()});
const viewSchema=z.union([liveView,snapshotView]).describe('原样传回读取工具返回的 view。');
const targetSchema=z.strictObject({purpose,id:z.string(),phase:z.string().optional(),minute:minute.optional(),track:z.string().optional()});
const readOnly={readOnlyHint:true,destructiveHint:false,openWorldHint:false};
const write={readOnlyHint:false,destructiveHint:true,openWorldHint:false};
type SnapshotView=z.infer<typeof snapshotView>;

function snapshotContext(snapshot:JsonObject,phaseId:string|undefined,at:number,selected:string) {
  const doc=object(snapshot.document) as Document;
  const phase=phaseId??doc.start.phase??doc.phases[0]?.id??'';
  if(!doc.phases.some(row=>row.id===phase) && (phase!==''||doc.phases.length))throw Error('当前幕已不存在');
  const board=boardFor(doc,phase);
  if(!validMinute(at,board?.origin) || board?.end_minute!=null && at>board.end_minute)throw Error('故事板分钟超出本幕范围');
  const position={module_id:doc.id,expected_revision:text(snapshot.revision),phase_id:phase,at_minute:at,selected_id:selected};
  const view={...position,view_id:digest(position)};
  return {doc,view,board:{id:view.view_id,phase,minute:at,selected}};
}

async function updateSnapshot(bridge:EditorBridge,view:SnapshotView,
  change:(doc:Document,board:BoardView,snapshot:JsonObject)=>object|Promise<object>) {
  return bridge.lock.run(async ()=>{
    const snapshot=await bridge.current(view.module_id,view.expected_revision);
    const {doc,board}=snapshotContext(snapshot,view.phase_id,view.at_minute,view.selected_id);
    if(board.id!==view.view_id)throw Error('故事板视图已变化，请重新读取');
    const next=copy(doc);
    const receipt=await change(next,board,snapshot);
    const saved=equal(doc,next)?await bridge.current(view.module_id,view.expected_revision):await bridge.write(view.module_id,doc,next,view.expected_revision);
    return {...receipt,module_id:doc.id,revision:saved.revision};
  });
}

async function panelCall(panel:string,method:string,args:object) {
  return object(await currentTool().panelCall(identifier(panel),method,args));
}

async function imageFile(bridge:EditorBridge,moduleId:string,path:string|undefined,assetId:string|undefined,snapshot?:JsonObject) {
  let file:JsonObject;
  if(path!==undefined)file=await uploadLocalAsset(bridge,moduleId,path,true);
  else{
    const state=snapshot??await bridge.read(moduleId);
    const asset=list(object(state.document).assets).map(object).find(a=>a.id===assetId);
    const managed=asset&&list(state.files).map(object).find(f=>f.id===asset.file_id);
    if(!managed)throw Error('图片资料不属于当前模组');
    file=managed;
  }
  return {id:text(file.id),name:text(file.name),mime:text(file.mime),size:Number(file.size),status:text(file.status)};
}

export function registerStoryboardTools(server:ToolRegistry,bridge:EditorBridge) {
  const window=z.strictObject({panel_id:z.string(),state_id:z.string()}).describe('原样传回 editor_get_panel_state 返回的 window，每次操作后重新读取。');
  server.registerTool('editor_get_panel_state',{description:'读取已分享 DSH 窗口的当前模组、保存状态、冲突、待提交输入、撤销/重做、选中对象、画布和排练状态。目录页也可读取。用原生 storyboard_share_window 获取 panel_id。',annotations:readOnly,
    inputSchema:{panel_id:z.string()}},async({panel_id})=>{
      const state=await panelCall(panel_id,'panel_state',{});
      return toolResult({...state,window:{panel_id,state_id:state.state_id}});
    });
  server.registerTool('editor_navigate_panel',{description:'在已分享的实际窗口打开已有模组、返回目录、切幕、跳到分钟、选择对象、平移画布（绝对屏幕偏移）、设置缩放比例、适应画布、定位对白或设置角色相对地点的临时偏移。',annotations:{...write,destructiveHint:false},
    inputSchema:{window,command:navigationCommand}},async({window,command})=>
      toolResult(await panelCall(window.panel_id,'navigate_panel',{state_id:window.state_id,command})));
  server.registerTool('editor_control_playback',{description:'控制已分享窗口的排练。可从当前或指定分钟播放、暂停、继续、停止或选择当前对白分支（空字符串跳过）。用 editor_get_panel_state 查看即时结果。',annotations:{...write,destructiveHint:false},
    inputSchema:{window,command:playbackCommand}},async({window,command})=>
      toolResult(await panelCall(window.panel_id,'playback',{state_id:window.state_id,command})));
  server.registerTool('editor_manage_panel_edits',{description:'保存当前窗口的待写入修改（flush）、合并最新版本重试（retry）或撤销/重做窗口本地编辑（undo/redo），返回保存回执。未提交的输入须先在窗口中处理。',annotations:write,
    inputSchema:{window,action:panelEditAction}},async({window,action})=>
      toolResult(await panelCall(window.panel_id,'panel_edits',{state_id:window.state_id,action})));
  server.registerTool('editor_read_storyboard_view',{
    mcp:{
      description:'按 module_id、幕、分钟和可选 selected_id 读取已保存的故事板快照。指定 purpose 查配图目标，selected 只查选中项，next_offset 用于翻页。保留返回的 view 与 target 用于写入。',
      inputSchema:schema=>schema.omit({panel_id:true}).extend({module_id:z.string()}),
    },
    description:'读取作者画布的节点、坐标、收纳、分支线路、全部时间记录和选中项。使用 module_id 按幕、分钟和可选 selected_id 读取草稿，或使用 DSH 分享的 panel_id 读取实时窗口。指定 purpose 查配图目标，selected 只查选中项，next_offset 用于翻页。保留返回的 view 与 target 用于写入。',
    annotations:readOnly,inputSchema:{module_id:z.string().optional(),panel_id:z.string().optional(),
      phase_id:z.string().optional(),at_minute:minute.optional(),selected_id:z.string().optional(),
      purpose:purpose.optional(),query:z.string().optional(),selected:z.boolean().optional(),offset:z.number().int().nonnegative().optional()},
  },async ({module_id,panel_id,phase_id,at_minute,selected_id,purpose,query,selected,offset})=>{
    if((module_id===undefined)===(panel_id===undefined))throw Error('请指定 module_id 或已分享的 panel_id，二选一');
    if(!purpose && (query!==undefined||selected!==undefined||offset!==undefined))throw Error('查找配图目标时须指定 purpose');
    const filter={...(query===undefined?{}:{query}),...(selected===undefined?{}:{selected}),...(offset===undefined?{}:{offset})};
    if(panel_id!==undefined){
      if(selected_id!==undefined || (phase_id!==undefined||at_minute!==undefined) && purpose!=='scene_body')throw Error('实时窗口使用当前选中项和游标。仅场景配图可指定幕与分钟');
      const args={...(purpose?{purpose}:{}),...filter,...(phase_id===undefined?{}:{phase:phase_id}),...(at_minute===undefined?{}:{minute:at_minute})};
      const state=await panelCall(panel_id,'read',args);
      const view={panel_id,module_id:text(object(state.module).id),view_id:text(state.view_id)};
      return toolResult({...state,view});
    }
    const {doc,board,view}=snapshotContext(await bridge.read(module_id!),phase_id,at_minute??0,selected_id??'');
    const state=purpose?imageTargets(doc,board,{purpose,...filter}):readBoard(doc,board);
    return toolResult({...state,view});
  });

  // The wire codec preserves decimal tokens in documents. Canvas coordinates use native numbers.
  const coordinate=z.preprocess(value=>value instanceof JsonFloat?value.value:value,z.number()).meta({type:'number'});
  server.registerTool('editor_edit_storyboard',{
    mcp:{inputSchema:schema=>schema.extend({view:snapshotView})},
    description:'在已读视图新建幕(phase)、命名时间点(marker)、记录行动(action)、安排或清除地点(location)、收纳或放回(storage)、移动并吸附网格(move)、设置角色状态(status)、设置或清除交互对象背景图热区(hotspot，0–100 百分比中心点；x/y 传 null 清除)。使用该时刻活动线路，首次编辑会生成画布节点。编辑后重新读取 view。',
    annotations:write,inputSchema:{view:viewSchema,action:z.enum(['phase','marker','action','location','storage','move','status','hotspot']),
      entity:z.string().optional().describe('角色、地点、可交互对象（物品/物件/容器）或行动 ID'),text:z.string().optional().describe('幕名、时间点名称、行动正文或热区名称（建议 2–6 字）'),
      location:z.string().nullable().optional(),hidden:z.boolean().optional(),x:coordinate.nullable().optional(),y:coordinate.nullable().optional(),
      status:z.enum(['normal','abnormal','dead']).optional()},
  },async ({view,...args})=>{
    if('panel_id' in view)return toolResult(await panelCall(view.panel_id,'edit',{...args,view_id:view.view_id,module_id:view.module_id}));
    return toolResult(await updateSnapshot(bridge,view,(doc,board)=>editBoard(doc,board,{...args,view_id:board.id})));
  });

  server.registerTool('editor_apply_storyboard_image',{
    mcp:{inputSchema:schema=>schema.extend({view:snapshotView})},
    description:'使用配图查询返回的 view 和 target 设置头像、地点图、物品图或在正文插图。传本地绝对路径 path 或本模组已有的图片 asset_id。正文可指定 alt、段落原文 after 或段号 paragraph。上传前核对目标、段落及线路，同一图片可复用。返回实际写入位置与资料 ID。',
    annotations:write,inputSchema:{view:viewSchema,target:targetSchema,path:z.string().min(1).optional(),asset_id:z.string().optional(),
      alt:z.string().optional(),after:z.string().optional(),paragraph:z.number().int().positive().optional()},
  },async ({view,target,path,asset_id,after,paragraph,alt})=>{
    if((path===undefined)===(asset_id===undefined))throw Error('请指定图片 path 或 asset_id，二选一');
    const args:ImageArgs={view_id:view.view_id,target,...(after===undefined?{}:{after}),...(paragraph===undefined?{}:{paragraph}),...(alt===undefined?{}:{alt})};
    const module_id=view.module_id;
    if('panel_id' in view){
      const ready=await panelCall(view.panel_id,'prepare_image',{...args,module_id});
      if(ready.module_id!==module_id)throw Error('模组已切换，请重新读取');
      const file=await imageFile(bridge,module_id,path,asset_id);
      return toolResult(await panelCall(view.panel_id,'apply_image',{...args,module_id,file}));
    }
    return toolResult(await updateSnapshot(bridge,view,async (doc,board,snapshot)=>{
      prepareImage(doc,board,args);
      const file=await imageFile(bridge,module_id,path,asset_id,snapshot);
      return applyImage(doc,board,{...args,module_id,file});
    }));
  });
}
