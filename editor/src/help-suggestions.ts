import {belongsToPhase, isPhysicalObject} from '../shared/authoring-queries';
import type {UI} from './context';
import type {Document} from './model';
import type {ModuleListItem} from './module-home';

type Suggestion = {key:string; subject?:string};

export function helpSuggestions(modules:ModuleListItem[], draft:Document|undefined, ui:UI):Suggestion[] {
  if (!draft) {
    const latest = modules[0];
    return latest
      ? [{key:'resumeDraft', subject:latest.title}, {key:'planOpening'}]
      : [{key:'planOpening'}, {key:'useSource'}];
  }
  const phase = draft.phases.find(row => row.id === ui.storyboardPhase) ?? draft.phases[0];
  if (!phase) return [{key:'planFirstPhase', subject:draft.title}, {key:'planOpening'}];

  const focus = ui.storyboardInspect || ui.selected;
  const path = focus && draft.paths.find(row => row.id === focus);
  if (path) return [{key:'passage'}, {key:'passageOutcome'}];
  const entity = draft.entities.find(row => row.id === focus && belongsToPhase(row,phase.id));
  if (entity?.kind === 'actor') return [{key:'actorAction', subject:entity.name}, {key:'actorDialogue', subject:entity.name}];
  if (entity?.kind === 'location') {
    const base:Suggestion[] = [{key:'sceneArrival', subject:entity.name}, {key:'sceneClue', subject:entity.name}];
    return entity.scene_image_asset ? [{key:'sceneHotspots', subject:entity.name}, ...base] : base;
  }
  if (entity && isPhysicalObject(entity.kind)) {
    const linkedPlaces = new Set<string>();
    if (typeof entity.initial?.location === 'string' && entity.initial.location) linkedPlaces.add(entity.initial.location);
    for (const p of draft.placements) if (p.entity === entity.id && typeof p.location === 'string') linkedPlaces.add(p.location);
    const hasSceneImage = draft.entities.some(loc => loc.kind === 'location' && linkedPlaces.has(loc.id) && Boolean(loc.scene_image_asset));
    const base:Suggestion[] = [{key:'objectAction', subject:entity.name}, {key:'objectClue', subject:entity.name}];
    return hasSceneImage ? [{key:'objectHotspot', subject:entity.name}, ...base] : base;
  }
  const clue = focus && draft.information.find(row => row.id === focus);
  if (clue) return [{key:'findClue', subject:clue.name}, {key:'followClue', subject:clue.name}];

  const hasClues = draft.information.some(row => belongsToPhase(row,phase.id));
  const board = draft.storyboards.find(row => row.phase === phase.id);
  const nodes = new Set(draft.storyboard_nodes.filter(row => row.storyboard === board?.id && !row.hidden).map(row => row.id));
  const hasActivity = draft.storyboard_cues.some(cue => nodes.has(cue.node) && (cue.kind === 'action' || cue.kind === 'dialogue'));
  return [
    {key:hasClues ? 'traceClues' : 'firstClue', subject:phase.name},
    {key:hasActivity ? 'rehearse' : 'firstAction', subject:phase.name},
  ];
}
