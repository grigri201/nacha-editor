/** Authoring-only timeline contracts; never execute game schedules or effects. */
import { object,list,text,equal,type JsonObject } from '../../packages/contracts/json-data.js';
import { JsonFloat,type JsonValue } from '../../packages/contracts/codec.js';
import { isObject } from '../../packages/contracts/contracts.js';
import { isCondition,storyboardConditions } from '../shared/storyboard-status.js';
import { storyboardRoute } from '../shared/storyboard-route.js';
import {storyboardScene} from '../shared/storyboard-scene.js';
import {visibleObjectSummaries} from '../shared/scene-objects.js';
import {isPhysicalObject} from '../shared/authoring-queries.js';
import {locationHotspotActions} from '../shared/action-hotspots.js';
import {ACTION_MINUTES,DIALOGUE_MINUTES,validActionTiming,validDuration} from '../shared/action-timing.js';
import { need,type Collection } from './document.js';
export const IMAGE_TYPES = new Set(['image/png','image/jpeg','image/gif','image/webp']);
const MAX_MINUTE = Number.MAX_SAFE_INTEGER;
export type ReferenceCheck = (value:unknown,path:string,collections?:ReadonlySet<Collection>,kinds?:ReadonlySet<string>,required?:boolean)=>void;
const rows = (d:JsonObject,k:string) => list(d[k] ?? []).map(object);
const exact = (v:unknown,keys:string[]):v is JsonObject => isObject(v) && Object.keys(v).length === keys.length && keys.every(k => k in v);
const integer = (n:unknown,min:number,max:number):n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
const pair = (a:unknown,b:unknown) => JSON.stringify([a,b]);
function validTrack(track:unknown):track is string {
  return typeof track === 'string' && track.trim() === track && track.length <= 80 && track !== '主线';
}

function validateBranches(marker:JsonObject,path:string,ref:ReferenceCheck) {
  const targets = new Set<string>();
  if ('branches' in marker) {
    need(Array.isArray(marker.branches),path+'/branches','分支须为列表');
    for (const [i,branch] of marker.branches.entries()) {
      const p = path+'/branches/'+i;
      need(exact(branch,['target','condition']) && validTrack(branch.target),p,'分支须指定目标线路与条件');
      need(branch.target !== (marker.track ?? '') && !targets.has(branch.target),p+'/target','目标线路须与已有选项不同');
      targets.add(branch.target);
      const c = branch.condition,cp = p+'/condition';
      need(isObject(c),cp,'请填写分支条件');
      switch (c.kind) {
        case 'always':
          need(exact(c,['kind']),cp,'无条件分支字段不正确');
          break;
        case 'item':
          need(exact(c,['kind','item','held']) && typeof c.held === 'boolean' && typeof c.item === 'string' && c.item,cp,'请选择物品与持有状态');
          ref(c.item,cp+'/item',new Set(['entities']),new Set(['item']),true);
          break;
        case 'attribute':
          need(exact(c,['kind','attribute','op','value']) && ['str','con','siz','dex','app','int','pow','edu'].includes(text(c.attribute)) && ['gte','lte','eq'].includes(text(c.op)) && Number.isSafeInteger(c.value),cp,'请选择玩家属性、比较方式和整数值');
          break;
        case 'check':
          need(exact(c,['kind','check','passed']) && typeof c.passed === 'boolean' && typeof c.check === 'string' && c.check,cp,'请选择检定与要求结果');
          ref(c.check,cp+'/check',new Set(['checks']),undefined,true);
          break;
        default: need(false,cp,'未知的分支条件');
      }
    }
  }
  if ('selected_track' in marker) need(typeof marker.selected_track === 'string' && targets.has(marker.selected_track),path+'/selected_track','所选路线须属于此打点');
}
export function validateStoryboard(doc:JsonObject,previous:JsonObject|undefined,ref:ReferenceCheck):void {
  const nodes = new Map(rows(doc,'storyboard_nodes').map(r => [r.id,r])),entities = new Map(rows(doc,'entities').map(r => [r.id,r])),assets = new Map(rows(doc,'assets').map(r => [r.id,r]));
  const old = new Map(['storyboards','storyboard_nodes','storyboard_cues','storyboard_markers'].flatMap(c => rows(previous ?? {},c)).map(r => [r.id,r]));
  const target = (value:unknown,path:string,collection:Collection,kinds?:ReadonlySet<string>) => {need(typeof value === 'string' && value,path,'请选择有效引用'); ref(value,path,new Set([collection]),kinds);};
  const identity = (r:JsonObject,p:string,fields:string[]) => {const prior = old.get(r.id); if (prior) for (const f of fields) need(equal(r[f] ?? null,prior[f] ?? null),p+'/'+f,'不能改变记录归属，请明确新建记录');};
  const origins = new Map<JsonValue|undefined,number>(),phases = new Set(),pairs = new Set<string>(),moments = new Set<string>();
  for (const [i,r] of rows(doc,'storyboards').entries()) {
    const p = '/storyboards/'+i; need(exact(r,['id','phase','format_version','origin',...('end_minute' in r ? ['end_minute'] : [])]),p,'故事板字段不完整或包含未知字段'); need(r.format_version === 1,p,'故事板格式版本不支持');
    target(r.phase,p+'/phase','phases'); need(!phases.has(r.phase),p+'/phase','每幕只能有一个故事板'); phases.add(r.phase); identity(r,p,['phase']);
    let minute = 0; if (r.origin !== null) {const o = r.origin; need(exact(o,['day','minute_of_day']),p+'/origin','起点须完整填写天数与时分，或为 null'); need(integer(o.day,1,Math.floor(MAX_MINUTE/1440)),p+'/origin/day','天数超出范围'); need(integer(o.minute_of_day,0,1439),p+'/origin/minute_of_day','时分须为 0–1439 整数分钟'); minute = (o.day-1)*1440+o.minute_of_day;}
    if ('end_minute' in r && r.end_minute !== null) need(integer(r.end_minute,0,MAX_MINUTE-minute),p+'/end_minute','结束时间须为可精确表示的非负整数分钟');
    origins.set(r.id,minute);
  }
  for (const [i,r] of rows(doc,'storyboard_nodes').entries()) {
    const p = '/storyboard_nodes/'+i; need(exact(r,['id','storyboard','entity','position','hidden']),p,'故事板节点字段不完整或包含未知字段'); target(r.storyboard,p+'/storyboard','storyboards'); target(r.entity,p+'/entity','entities',new Set(['actor','location']));
    const key = pair(r.storyboard,r.entity); need(!pairs.has(key),p,'同一故事板不能重复放置同一实体'); pairs.add(key); identity(r,p,['storyboard','entity']);
    need(exact(r.position,['x','y']) && Object.values(r.position).every(v => (typeof v === 'number' || v instanceof JsonFloat) && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= 1000000),p+'/position','坐标须为有限数值且绝对值不超过 1000000'); need(typeof r.hidden === 'boolean',p+'/hidden','hidden 须为布尔值');
  }
  const speaking = new Set<string>();
  for (const [i,r] of rows(doc,'storyboard_cues').entries()) {
    const p = '/storyboard_cues/'+i,kind = r.kind; need(['location','action','dialogue','status','scene'].includes(text(kind)),p+'/kind','未知的故事板记录类型');
    const fields = kind === 'location' ? ['location'] : kind === 'status' ? ['status'] : kind === 'dialogue' ? ['text','scene','round','branch','listeners'] : ['text'];
    if (kind==='scene' && 'is_truth' in r) {
      need(typeof r.is_truth==='boolean',p+'/is_truth','场景真相标记须为布尔值');
      fields.push('is_truth');
    }
    need(exact(r,['id','node','at_minute','kind',...fields,...(kind==='action'?['duration_minutes','push_minutes'].filter(k=>k in r):kind==='dialogue'&&'duration_minutes' in r?['duration_minutes']:[]),...('track' in r?['track']:[])]),p,'时间记录字段不完整或包含未知字段');
    if ('track' in r) need(validTrack(r.track),p+'/track','线路名称无效');
    target(r.node,p+'/node','storyboard_nodes'); const node = nodes.get(r.node)!; need(entities.get(node.entity)?.kind === (kind==='scene'?'location':'actor'),p+'/node',kind==='scene'?'场景描述只属于地点节点':'时间记录只属于角色节点'); identity(r,p,['node','kind']);
    need(integer(r.at_minute,0,MAX_MINUTE-origins.get(node.storyboard)!),p+'/at_minute','时间须为可精确表示的非负整数分钟');
    if (kind==='action') {
      const duration='duration_minutes' in r?r.duration_minutes:ACTION_MINUTES;
      need(validDuration(duration,ACTION_MINUTES)&&validActionTiming({...r,duration_minutes:duration},MAX_MINUTE-origins.get(node.storyboard)!-r.at_minute),p,'行动耗时至少 10 个整数分钟，追加耗时和结束时刻须有效');
    }
    if (kind === 'location') {const key = JSON.stringify([r.node,r.track??'',r.at_minute]); need(!moments.has(key),p,'同角色同一分钟只能有一条地点记录'); moments.add(key); if (r.location !== null) {target(r.location,p+'/location','entities',new Set(['location'])); need(pairs.has(pair(node.storyboard,r.location)),p+'/location','地点须在同一故事板中具有节点');}}
    if (kind === 'scene') {
      const key = JSON.stringify(['scene',r.node,r.track??'',r.at_minute]);
      need(!moments.has(key),p,'同地点同线路同一分钟只能有一条场景描述'); moments.add(key);
    }
    if (kind === 'status') {
      need(isCondition(r.status),p+'/status','请选择正常、异常或死亡');
      const key = JSON.stringify(['status',r.node,r.track??'',r.at_minute]);
      need(!moments.has(key),p,'同角色同一分钟只能有一条状态记录'); moments.add(key);
    }
    if (kind === 'dialogue') {
      need(integer('duration_minutes' in r?r.duration_minutes:DIALOGUE_MINUTES,1,MAX_MINUTE-origins.get(node.storyboard)!-r.at_minute),p+'/duration_minutes','对白耗时须为正整数分钟，结束时刻不能越界');
      need(typeof r.scene === 'string' && r.scene.trim() === r.scene && r.scene.length > 0 && r.scene.length <= 200,p+'/scene','交谈名称须为 1–200 字符');
      need(typeof r.branch === 'string' && r.branch.trim() === r.branch && r.branch.length <= 200,p+'/branch','分支名称最多 200 字符');
      need(integer(r.round,1,9999),p+'/round','发言轮次须为 1–9999 的整数');
      need(Array.isArray(r.listeners) && new Set(r.listeners).size === r.listeners.length,p+'/listeners','参与角色不能重复');
      for (const [j,id] of r.listeners.entries()) {
        target(id,p+'/listeners/'+j,'entities',new Set(['actor']));
        need(id !== node.entity && pairs.has(pair(node.storyboard,id)),p+'/listeners/'+j,'听者须为同幕的其他角色');
      }
      const slot = JSON.stringify([r.node,r.track??'',r.at_minute,r.branch,r.round]);
      need(!speaking.has(slot),p+'/round','同一角色同一轮只能说一句话'); speaking.add(slot);
    }
    if (kind === 'action' || kind === 'dialogue' || kind === 'scene') need(typeof r.text === 'string' && r.text.trim() && [...r.text].length <= 8000,p+'/text','正文须为 1–8000 字符');
  }
  const markers = new Set<string>();
  for (const [i,r] of rows(doc,'storyboard_markers').entries()) {
    const p = '/storyboard_markers/'+i; need(exact(r,['id','storyboard','at_minute','name',...['track','branches','selected_track'].filter(k=>k in r)]),p,'时间点字段不完整或包含未知字段'); target(r.storyboard,p+'/storyboard','storyboards'); identity(r,p,['storyboard']);
    need(integer(r.at_minute,0,MAX_MINUTE-origins.get(r.storyboard)!),p+'/at_minute','时间须为可精确表示的非负整数分钟'); need(typeof r.name === 'string' && [...r.name].length <= 200,p+'/name','时间点名称须为不超过 200 字符的文本，可留空');
    if ('track' in r) need(validTrack(r.track),p+'/track','线路名称无效');
    validateBranches(r,p,ref);
    const key = JSON.stringify([r.storyboard,r.track??'',r.at_minute]); need(!markers.has(key),p,'同一故事板同一分钟只能有一个时间点'); markers.add(key);
  }
  function image(value:JsonValue|undefined,path:string,label:string){
    if(value===null)return;
    target(value,path,'assets');
    need(IMAGE_TYPES.has(text(assets.get(value)?.mime)),path,label+'须引用图片资料');
  }
  const images = [['scene_image_asset','location','场景配图'],['portrait_asset','actor','头像'],['item_image_asset','item','物品图']] as const;
  for (const [i,r] of rows(doc,'entities').entries()) for (const [field,kind,label] of images) {
    if (!(field in r)) continue;
    const path = '/entities/'+i+'/'+field;
    need(kind==='item'?isPhysicalObject(r.kind):r.kind===kind,path,label+'的对象类型不正确');
    image(r[field],path,label);
  }
  for(const collection of ['information','actions']) for(const [i,r] of rows(doc,collection).entries()){
    if ('image_asset' in r) image(r.image_asset,'/'+collection+'/'+i+'/image_asset',collection==='actions'?'行动配图':'信息配图');
  }
}
export function projectStoryboard(doc:JsonObject,phaseId:string,atMinute:number,locationId?:string):JsonObject {
  if (!rows(doc,'phases').some(p => p.id === phaseId)) throw new Error('幕不存在');
  const board = rows(doc,'storyboards').find(b => b.phase === phaseId) ?? null,origin = board?.origin,base = origin ? (Number(object(origin).day)-1)*1440+Number(object(origin).minute_of_day) : 0;
  if (!integer(atMinute,0,MAX_MINUTE-base)) throw new Error('时间须为有效的非负安全整数分钟');
  const encounters=rows(doc,'encounters').filter(r=>r.phase===phaseId&&(!locationId||r.location===locationId));
  if (locationId) {
    const scene = storyboardScene({
      phases:rows(doc,'phases'),entities:rows(doc,'entities'),texts:rows(doc,'texts'),
      storyboards:rows(doc,'storyboards'),storyboard_nodes:rows(doc,'storyboard_nodes'),
      storyboard_markers:rows(doc,'storyboard_markers'),storyboard_cues:rows(doc,'storyboard_cues')
    },phaseId,atMinute,locationId);
    const hotspots = locationHotspotActions(doc,phaseId,locationId).filter(a=>a.hotspot!==null)
      .map(({id,label,subject,hotspot})=>({id,label,...(subject?{subject}:{}),hotspot:hotspot!}));
    return {scene:scene&&{...scene,objects:visibleObjectSummaries(doc,phaseId,new Set([locationId])),...(hotspots.length?{hotspots}:{})},...(encounters.length?{encounters}:{})};
  }
  const nodes = new Map(rows(doc,'storyboard_nodes').filter(n => board && n.storyboard === board.id).map(n => [n.entity,n]));
  const markers = rows(doc,'storyboard_markers').filter(m => board && m.storyboard === board.id);
  const route = storyboardRoute(markers.map(row=>({row,at_minute:Number(row.at_minute),track:text(row.track??''),...(typeof row.selected_track==='string'?{selected_track:row.selected_track}:{})})));
  const visibleCues = rows(doc,'storyboard_cues').filter(c=>(c.track??'')===route.trackAt(Number(c.at_minute)) && Number(c.at_minute)<=atMinute);
  const conditions = storyboardConditions({phases:rows(doc,'phases'),storyboards:rows(doc,'storyboards'),storyboard_nodes:rows(doc,'storyboard_nodes'),storyboard_markers:rows(doc,'storyboard_markers'),storyboard_cues:rows(doc,'storyboard_cues')},phaseId,atMinute);
  const result:JsonObject[] = [];
  for (const entity of rows(doc,'entities')) {
    const scope = object(entity.phase_scope ?? {mode:'all'}); if (!['actor','location'].includes(text(entity.kind)) || scope.mode === 'selected' && !list(scope.phase_ids).includes(phaseId)) continue;
    const node = nodes.get(entity.id) ?? null,cues = visibleCues.filter(c => node && c.node === node.id).sort((a,b) => Number(a.at_minute)-Number(b.at_minute)),locations = cues.filter(c => c.kind === 'location');
    result.push({entity,node,...(conditions.has(text(entity.id))?{status:conditions.get(text(entity.id))!}:{}),hidden:node?.hidden ?? false,location:locations.at(-1)?.location ?? null,actions:cues.filter(c => c.kind === 'action'),dialogue:cues.filter(c => c.kind === 'dialogue' && c.at_minute === atMinute)});
  }
  const visible = new Set(result.filter(r => !r.hidden).map(r => object(r.entity).id));
  const visiblePlaces=new Set(result.filter(r=>!r.hidden && object(r.entity).kind==='location').map(r=>text(object(r.entity).id)));
  return {phase:phaseId,at_minute:atMinute,board,nodes:result,objects:visibleObjectSummaries(doc,phaseId,visiblePlaces),paths:rows(doc,'paths').filter(p => visible.has(p.from) && visible.has(p.to)),markers:route.markers.map(m=>m.row),...(encounters.length?{encounters}:{})};
}
