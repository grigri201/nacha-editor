import {addAction, addMarker, boardFor, boardNodes, setActorCondition, setHidden, setLocation, setNodePosition, snapPoint, type TimeMarker} from '../src/storyboard-model.js';
import {record, type Document} from '../src/model.js';
import {storyboardRoute} from './storyboard-route.js';
import {isCondition} from './storyboard-status.js';
import {visibleObjectSummaries} from './scene-objects.js';
import {applyActionHotspot,locationHotspotActions} from './action-hotspots.js';

export interface BoardView {phase: string; minute: number; selected: string; id: string}
type Args = Record<string, unknown>;
function text(args: Args, key: string) {
  const value = args[key];
  if (typeof value !== 'string') throw Error('缺少文本参数 ' + key);
  return value;
}
function markers(d: Document, phase: string) {
  const board = boardFor(d, phase);
  return d.storyboard_markers.filter(m => board && m.storyboard === board.id) as TimeMarker[];
}
export function readBoard(d: Document, view: BoardView) {
  const points = markers(d, view.phase);
  const nodes = boardNodes(d, view.phase);
  const ids = new Set(nodes.map(n => n.node.id));
  const places = new Set(nodes.filter(n=>n.entity.kind==='location'&&!n.node.hidden).map(n=>n.entity.id));
  const hotspots = [...places].flatMap(location => locationHotspotActions(d,view.phase,location)
    .filter(a=>a.hotspot!==null)
    .map(({id,label,subject,hotspot})=>({id,label,...(subject?{subject}:{}),location,hotspot:hotspot!})));
  return {view_id:view.id, module:{id:d.id, title:d.title}, phases:d.phases.map(({id,name}) => ({id,name})),
    phase:view.phase, minute:view.minute, track:storyboardRoute(points).trackAt(view.minute), selected:view.selected,
    nodes:nodes.map(({node,entity}) => ({entity:entity.id, kind:entity.kind, name:entity.name, node:node.id, position:node.position, hidden:node.hidden})),
    objects:visibleObjectSummaries(d,view.phase,places),
    ...(hotspots.length?{hotspots}:{}),
    encounters:(d.encounters??[]).filter(e=>e.phase===view.phase),markers:points, cues:d.storyboard_cues.filter(c => ids.has(c.node))};
}
export function editBoard(d: Document, view: BoardView, args: Args) {
  if (args.view_id !== view.id) throw Error('故事板已变化，请重新读取');
  const {phase, minute} = view;
  const track = storyboardRoute(markers(d, phase)).trackAt(minute);
  if (args.action === 'phase') {
    const name = text(args,'text').trim();
    if (!name) throw Error('请填写幕名称');
    const row = record('phases', {name,type:'act'});
    d.phases.push(row);
    return {phase:row.id};
  }
  if (!phase) throw Error('请先新建一幕');
  if (args.action === 'marker') {
    const name = text(args,'text').trim();
    if (name.length > 200) throw Error('时间点名称最多 200 字符');
    // A branch marker sits on the incoming track even when its choice takes effect here.
    const existing = storyboardRoute(markers(d,phase)).markers.find(m => m.at_minute === minute);
    const marker = existing ?? addMarker(d,phase,minute,track);
    marker.name = name;
    return {marker:marker.id};
  }
  const entity = text(args, 'entity');
  switch (args.action) {
    case 'action': return {cue:addAction(d,phase,entity,minute,text(args,'text'),track).id};
    case 'location':
      if (args.location !== null && typeof args.location !== 'string') throw Error('请选择地点，或传 null 解除关联');
      setLocation(d,phase,entity,minute,args.location,track);
      break;
    case 'storage':
      if (typeof args.hidden !== 'boolean') throw Error('请指定收纳状态');
      setHidden(d,phase,entity,args.hidden);
      break;
    case 'move':
      if (typeof args.x !== 'number' || !Number.isFinite(args.x) || typeof args.y !== 'number' || !Number.isFinite(args.y)) throw Error('坐标须为有限数值');
      setNodePosition(d,phase,entity,snapPoint({x:args.x,y:args.y}));
      break;
    case 'status':
      if (!isCondition(args.status)) throw Error('请选择角色状态');
      setActorCondition(d,phase,entity,minute,args.status,track);
      break;
    case 'hotspot': {
      const clear = args.x === null && args.y === null;
      if (!clear && (typeof args.x !== 'number' || !Number.isFinite(args.x) || typeof args.y !== 'number' || !Number.isFinite(args.y))) {
        throw Error('热区坐标 x、y 须为 0–100 的有限数字，或同时传 null 清除热区');
      }
      if (args.location !== undefined && args.location !== null && typeof args.location !== 'string') {
        throw Error('请指定有效的地点实体 ID');
      }
      if (args.text !== undefined && typeof args.text !== 'string') {
        throw Error('热区名称须为文本');
      }
      const isAction = d.actions.some(a=>a.id===entity);
      return applyActionHotspot(d,{
        actionId:isAction ? entity : undefined,
        objectId:isAction ? undefined : entity,
        locationId:typeof args.location==='string' && args.location ? args.location : undefined,
        hotspot:clear ? null : {x:args.x as number,y:args.y as number},
        label:typeof args.text==='string' && args.text.trim() ? args.text.trim() : undefined,
        createAction:fields=>record('actions',fields),
      });
    }
    default: throw Error('未知故事板操作');
  }
  return {entity};
}
