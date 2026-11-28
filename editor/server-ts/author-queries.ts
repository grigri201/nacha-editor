import { object,list,type JsonObject } from '../../packages/contracts/json-data.js';
import { belongsToPhase,collections,phaseRelated,plannedVisitors,recordName,references,rows,type Row } from '../shared/authoring-queries.js';
import {storyboardDuration} from '../shared/action-timing.js';
import { storyboardRoute } from '../shared/storyboard-route.js';
import { Invalid } from './document.js';
import type { Issue,Validate } from './store.js';

function summary(row:Row) { return {id:row.id,name:recordName(row,'未命名')}; }
function phaseRecord(doc:JsonObject,id:string) {
  const phase = rows(doc,'phases').find(row=>row.id===id);
  if (!phase) throw new Error('幕不存在或不属于当前模组');
  return phase;
}

type DialogueFilter = {
  npc_id?:string|undefined; role?:'participant'|'speaker'|'listener'|undefined;
  timeline:'selected'|'all'; offset:number; limit:number;
};
export function phaseDialogue(doc:JsonObject,phaseId:string,filter:DialogueFilter) {
  const phase = phaseRecord(doc,phaseId);
  const actors = new Map(rows(doc,'entities').filter(r=>r.kind==='actor').map(r=>[r.id,r]));
  const npc = filter.npc_id===undefined ? undefined : actors.get(filter.npc_id);
  if (filter.npc_id!==undefined && !npc) throw new Error('请选择当前模组的 NPC');
  if (filter.role && !npc) throw new Error('按参与身份筛选时须指定 npc_id');
  const board = rows(doc,'storyboards').find(row=>row.phase===phaseId);
  const markers = rows(doc,'storyboard_markers').filter(row=>board && row.storyboard===board.id);
  const route = storyboardRoute(markers.map(row=>({
    at_minute:Number(row.at_minute),track:String(row.track??''),
    ...(row.selected_track===undefined ? {} : {selected_track:String(row.selected_track)})
  })));
  const speakers = new Map<string,Row>();
  for (const node of rows(doc,'storyboard_nodes')) {
    const actor = actors.get(node.entity);
    if (board && node.storyboard===board.id && actor && belongsToPhase(actor,phaseId)) speakers.set(node.id,actor);
  }
  const lines = rows(doc,'storyboard_cues').flatMap(cue=>{
    if (cue.kind!=='dialogue') return [];
    const speaker = speakers.get(cue.node);
    if (!speaker) return [];
    const track = String(cue.track??''), at = Number(cue.at_minute);
    const selected = route.trackAt(at)===track;
    if (!selected && filter.timeline==='selected') return [];
    const listenerIds:string[] = cue.listeners;
    if (npc) {
      const spoke = speaker.id===npc.id, listened = listenerIds.includes(npc.id);
      if (!(spoke && filter.role!=='listener' || listened && filter.role!=='speaker')) return [];
    }
    return [{
      id:cue.id,at_minute:at,duration_minutes:storyboardDuration(cue),track,on_selected_timeline:selected,branch:String(cue.branch),
      round:Number(cue.round),scene:String(cue.scene),speaker:summary(speaker),
      listeners:listenerIds.map(id=>summary(actors.get(id)!)),text:String(cue.text)
    }];
  });
  // Common dialogue precedes alternatives. Equal slots keep the author's order of simultaneous lines.
  lines.sort((a,b)=>a.at_minute-b.at_minute || a.track.localeCompare(b.track) ||
    Number(Boolean(a.branch))-Number(Boolean(b.branch)) || a.branch.localeCompare(b.branch) || a.round-b.round);
  const end = filter.offset+filter.limit;
  return {phase:summary(phase),origin:board?.origin??null,timeline:filter.timeline,
    ...(npc ? {npc:summary(npc),role:filter.role??'participant'} : {}),total:lines.length,
    next_offset:end<lines.length?end:null,lines:lines.slice(filter.offset,end)};
}

export function phaseRelations(doc:JsonObject,phaseId:string,category?:string) {
  const phase = phaseRecord(doc,phaseId);
  const records = phaseRelated(doc,phaseId,category).map(({collection,row,type})=>({
    collection,type,...summary(row),scope:row.phase_scope?.mode??'all'
  }));
  return {phase:summary(phase),records};
}

export function locationVisitors(doc:JsonObject,locationId:string) {
  const location = rows(doc,'entities').find(r=>r.id===locationId && r.kind==='location');
  if (!location) throw new Error('请选择当前模组的地点');
  return {location:summary(location),visitors:plannedVisitors(doc,locationId).map(({actor,schedules})=>({
    ...summary(actor),schedules
  }))};
}

function issueKey(doc:JsonObject,issue:Issue) {
  const [,collection,index,...rest] = issue.path.split('/');
  const records = doc[collection??''];
  const row = Array.isArray(records) && /^\d+$/.test(index??'') ? records[Number(index)] : undefined;
  return JSON.stringify([row ? [collection,object(row).id,...rest] : issue.path,issue.message]);
}
export function deletionImpact(doc:JsonObject,id:string,validate:Validate) {
  const collection = collections.find(c=>rows(doc,c).some(row=>row.id===id));
  if (!collection) throw new Invalid('/record_id','记录不存在或不属于当前模组',404);
  const target = rows(doc,collection).find(row=>row.id===id)!;
  const incoming = references(doc,id);
  const report = {target:{collection,...summary(target)},references:incoming};
  if (incoming.length) return {...report,can_delete:false};
  // Validate the hypothetical edit in memory. Identify new draft issues by stable record IDs.
  const after = {...doc,[collection]:list(doc[collection]).filter(row=>object(row).id!==id)};
  const beforeIssues = new Set(validate(doc).issues.map(issue=>issueKey(doc,issue)));
  try {
    const issues = validate(after,doc).issues.filter(issue=>!beforeIssues.has(issueKey(after,issue)));
    return {...report,can_delete:true,new_issues:issues};
  } catch (error) {
    if (!(error instanceof Invalid)) throw error;
    return {...report,can_delete:false,blocking_error:{path:error.path,message:error.message}};
  }
}
