import {storyboardConditions, type Condition} from './storyboard-status.js';
import {storyboardRoute} from './storyboard-route.js';
import {locationBody,publicSceneBody} from './truth.js';

type Fields = Record<string,unknown>;
type SceneDocument = {
  phases:Fields[]; entities:Fields[]; texts:Fields[]; storyboards:Fields[];
  storyboard_nodes:Fields[]; storyboard_markers:Fields[]; storyboard_cues:Fields[];
};

export function initialCondition(initial:Fields = {}):Condition {
  if (initial.death_state === 'dead') return 'dead';
  if (initial.consciousness === 'unconscious' || initial.dying_state === 'dying' || initial.dying_state === 'stable' ||
      initial.major_wound === true || initial.major_wound === 1) return 'abnormal';
  return 'normal';
}

function inPhase(entity:Fields,phase:string) {
  const scope = entity.phase_scope as {mode:string;phase_ids?:string[]}|undefined;
  return !scope || scope.mode === 'all' || scope.phase_ids?.includes(phase);
}

/** Build one location's current view using only records effective along the selected timeline. */
export function storyboardScene(doc:SceneDocument,phase:string,minute:number,locationId:string) {
  const location = doc.entities.find(e=>e.id===locationId && e.kind==='location');
  if (!location || !inPhase(location,phase) || !doc.phases.some(p=>p.id===phase)) return null;
  const board = doc.storyboards.find(b=>b.phase===phase);
  const nodes = doc.storyboard_nodes.filter(n=>board && n.storyboard===board.id);
  const place = nodes.find(n=>n.entity===locationId);
  if (place?.hidden) return null;
  const route = storyboardRoute(doc.storyboard_markers.filter(m=>board && m.storyboard===board.id)
    .map(m=>({at_minute:Number(m.at_minute),track:String(m.track??''),...(typeof m.selected_track==='string'?{selected_track:m.selected_track}:{})})));
  const lastLocation = new Map<unknown,Fields>();
  let descriptionCue:Fields|undefined;
  let truthCue:Fields|undefined;
  for (const cue of doc.storyboard_cues) {
    const at = Number(cue.at_minute);
    if (at>minute || (cue.track??'')!==route.trackAt(at)) continue;
    if (cue.kind==='scene' && place && cue.node===place.id) {
      if (cue.is_truth===true) {
        if (!truthCue || at>=Number(truthCue.at_minute)) truthCue=cue;
      } else if (!descriptionCue || at>=Number(descriptionCue.at_minute)) descriptionCue=cue;
    }
    if (cue.kind==='location' && at>=Number(lastLocation.get(cue.node)?.at_minute??-1)) lastLocation.set(cue.node,cue);
  }
  const present = new Set(nodes.filter(n=>!n.hidden && lastLocation.get(n.id)?.location===locationId).map(n=>n.entity));
  const conditions = storyboardConditions(doc,phase,minute);
  const overrides = (location.phase_descriptions??[]) as Fields[];
  const texts = new Map(doc.texts.map(t=>[String(t.id),t.body]));
  const description = publicSceneBody(location,phase,texts);
  const truthBase = overrides.find(o=>o.phase===phase && o.mode==='override' && o.description_is_truth) ?? (location.description_is_truth ? location : undefined);
  const truth = String(truthCue?.text ?? (truthBase ? locationBody(truthBase,texts) : ''));
  return {
    id:locationId, name:String(location.name??''), image_asset:(location.scene_image_asset??null) as string|null,
    description:String(descriptionCue?.text??description??''),
    ...(truth ? {truth} : {}),
    npcs:doc.entities.filter(e=>e.kind==='actor' && present.has(e.id) && inPhase(e,phase)).map(e=>({
      id:String(e.id), name:String(e.name??''), portrait_asset:(e.portrait_asset??null) as string|null,
      status:conditions.get(String(e.id))??initialCondition(e.initial as Fields|undefined)
    }))
  };
}
