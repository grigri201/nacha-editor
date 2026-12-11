import {belongsToPhase,isPhysicalObject,recordName,rows,type Row} from './authoring-queries.js';

export type ActionHotspot = {x:number;y:number};

export const HOTSPOT_MIN = 0;
export const HOTSPOT_MAX = 100;
export const HOTSPOT_SAFE_X = [8, 92] as const;
export const HOTSPOT_SAFE_Y = [14, 86] as const;
export const HOTSPOT_MIN_GAP = 10;
export const HOTSPOT_MAX_LABEL_LENGTH = 6;

function finiteNumber(value:unknown):number|null {
  if (typeof value==='number' && Number.isFinite(value)) return value;
  if (value && typeof value==='object' && 'value' in value && typeof (value as {value:unknown}).value==='number' && Number.isFinite((value as {value:number}).value)) {
    return (value as {value:number}).value;
  }
  return null;
}

export function roundHotspotCoordinate(value:number):number {
  const clamped = Math.max(HOTSPOT_MIN, Math.min(HOTSPOT_MAX, value));
  return Math.round(clamped * 10) / 10;
}

export function isValidHotspotValue(value:unknown):boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string,unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 2 || !('x' in record) || !('y' in record)) return false;
  const x = finiteNumber(record.x), y = finiteNumber(record.y);
  return x !== null && y !== null && x >= HOTSPOT_MIN && x <= HOTSPOT_MAX && y >= HOTSPOT_MIN && y <= HOTSPOT_MAX;
}

export function readActionHotspot(action:Record<string,any>):ActionHotspot|null {
  const raw = action.hotspot;
  if (raw === null || raw === undefined || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string,unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 2 || !('x' in record) || !('y' in record)) return null;
  const x = finiteNumber(record.x), y = finiteNumber(record.y);
  if (x === null || y === null || x < HOTSPOT_MIN || x > HOTSPOT_MAX || y < HOTSPOT_MIN || y > HOTSPOT_MAX) return null;
  return {x,y};
}

function hasSelfMovementEffect(effects:unknown):boolean {
  if (!Array.isArray(effects)) return false;
  for (const raw of effects) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const effect = raw as Record<string,unknown>;
    const args = (effect.args && typeof effect.args === 'object' && !Array.isArray(effect.args)) ? effect.args as Record<string,unknown> : {};
    if (effect.op === 'move') {
      const actor = args.actor;
      if (actor === undefined || actor === null || actor === '' || actor === 'self') return true;
    }
    if (effect.op === 'mechanism') {
      const params = (args.parameters && typeof args.parameters === 'object' && !Array.isArray(args.parameters)) ? args.parameters as Record<string,unknown> : {};
      if (args.code === 'world.relocate') {
        const actor = params.actor;
        if (actor === undefined || actor === null || actor === '' || actor === 'self') return true;
      }
      if (Array.isArray(params.on_success) && hasSelfMovementEffect(params.on_success)) return true;
    }
  }
  return false;
}

/** Detect player movement actions (move / world.relocate) that must not be rendered as scene hotspots. */
export function isMovementAction(action:Record<string,any>,checksById?:ReadonlyMap<string,Record<string,any>>):boolean {
  const steps = action.plan?.steps;
  if (!Array.isArray(steps)) return false;
  for (const rawStep of steps) {
    if (!rawStep || typeof rawStep !== 'object') continue;
    const step = rawStep as Record<string,unknown>;
    const node = (typeof step.check_ref === 'string' && checksById?.get(step.check_ref)?.node) || step;
    const branches = (node && typeof node === 'object' && 'branches' in node) ? (node as Record<string,unknown>).branches : undefined;
    if (!branches || typeof branches !== 'object' || Array.isArray(branches)) continue;
    for (const branch of Object.values(branches as Record<string,unknown>)) {
      if (branch && typeof branch === 'object' && hasSelfMovementEffect((branch as Record<string,unknown>).effects)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Compute the finite set of location IDs where a visibility condition can be satisfied by `self`.
 * Returns `null` when visibility is not restricted to specific location(s) (e.g. `always`).
 */
export function visibilityLocations(condition:unknown):string[]|null {
  if (!condition || typeof condition !== 'object' || Array.isArray(condition)) return null;
  const cond = condition as Record<string,unknown>;
  switch (cond.predicate) {
    case 'at':
      if ((!cond.actor || cond.actor === 'self') && typeof cond.location === 'string' && cond.location) {
        return [cond.location];
      }
      return null;
    case 'source_item':
      return typeof cond.location === 'string' && cond.location ? [cond.location] : null;
    case 'all': {
      const items = Array.isArray(cond.items) ? cond.items : [];
      let restricted:string[]|null = null;
      for (const child of items) {
        const locs = visibilityLocations(child);
        if (locs === null) continue;
        if (restricted === null) restricted = [...new Set(locs)];
        else restricted = restricted.filter(id => locs.includes(id));
      }
      return restricted;
    }
    case 'any': {
      const items = Array.isArray(cond.items) ? cond.items : [];
      if (!items.length) return null;
      const union = new Set<string>();
      for (const child of items) {
        const locs = visibilityLocations(child);
        if (locs === null) return null;
        for (const id of locs) union.add(id);
      }
      return [...union];
    }
    default:
      return null;
  }
}

export function singleVisibilityLocation(condition:unknown):string|null {
  const locs = visibilityLocations(condition);
  return locs && locs.length === 1 ? locs[0]! : null;
}

/** Ensure an action's visibility condition is strictly scoped to `locationId` for `self`. */
export function scopeVisibilityToLocation(visibility:unknown,locationId:string):Record<string,unknown> {
  const atHere = {predicate:'at',location:locationId};
  if (!visibility || typeof visibility !== 'object' || Array.isArray(visibility)) return atHere;
  const cond = visibility as Record<string,unknown>;
  if (cond.predicate === 'always') return atHere;
  if (cond.predicate === 'at' && (!cond.actor || cond.actor === 'self')) return atHere;
  if (cond.predicate === 'all' && Array.isArray(cond.items)) {
    const others = cond.items.filter(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return true;
      const c = item as Record<string,unknown>;
      if (c.predicate === 'always') return false;
      if (c.predicate === 'at' && (!c.actor || c.actor === 'self')) return false;
      return true;
    });
    return others.length ? {predicate:'all',items:[atHere,...others]} : atHere;
  }
  return {predicate:'all',items:[atHere,cond]};
}

export function setActionHotspot(
  doc:Record<string,unknown>,
  actionId:string,
  point:ActionHotspot,
  locationId?:string,
):ActionHotspot|null {
  const action = rows(doc,'actions').find(r=>r.id===actionId);
  if (!action) return null;
  const checks = new Map(rows(doc,'checks').map(r=>[r.id,r]));
  if (isMovementAction(action,checks)) return null;
  const normalized:ActionHotspot = {x:roundHotspotCoordinate(point.x),y:roundHotspotCoordinate(point.y)};
  action.hotspot = normalized;
  if (locationId && singleVisibilityLocation(action.visibility) !== locationId) {
    action.visibility = scopeVisibilityToLocation(action.visibility,locationId);
  }
  return normalized;
}

export function clearActionHotspot(doc:Record<string,unknown>,actionId:string):boolean {
  const action = rows(doc,'actions').find(r=>r.id===actionId);
  if (!action || !('hotspot' in action)) return false;
  delete action.hotspot;
  return true;
}

export type ApplyHotspotOptions = {
  actionId?:string|undefined;
  objectId?:string|undefined;
  locationId?:string|undefined;
  hotspot:ActionHotspot|null;
  label?:string|undefined;
  body?:string|undefined;
  createAction?:(fields:Record<string,unknown>)=>Row;
};

export type ApplyHotspotReceipt = {
  action_id:string;
  created:boolean;
  label:string;
  subject:string|null;
  location_id:string|null;
  hotspot:ActionHotspot|null;
  visibility:Record<string,unknown>;
  warnings:string[];
};

/**
 * Set or clear `actions[].hotspot` by action ID or interactive object ID (`item`/`object`/`container`),
 * enforcing the `nacha-player` contract (0–100%, non-movement, single-location visibility) and returning
 * safe-margin / overlap / label diagnostics.
 */
export function applyActionHotspot(doc:Record<string,unknown>,options:ApplyHotspotOptions):ApplyHotspotReceipt {
  const entities = rows(doc,'entities');
  const actions = rows(doc,'actions');
  const checks = new Map(rows(doc,'checks').map(r=>[r.id,r]));
  const locationEntity = options.locationId
    ? entities.find(e=>e.id===options.locationId && e.kind==='location')
    : undefined;
  if (options.locationId && !locationEntity) {
    throw Error('地点不存在或不是有效的地点实体');
  }

  let action:Row|undefined;
  let created = false;
  let targetLocation = options.locationId ?? null;

  if (options.actionId) {
    action = actions.find(a=>a.id===options.actionId);
    if (!action) throw Error('行动不存在或不属于当前模组');
    if (options.objectId && action.subject !== options.objectId) {
      throw Error('指定的行动不属于该可交互对象');
    }
  } else if (options.objectId) {
    const entity = entities.find(e=>e.id===options.objectId);
    if (!entity || !isPhysicalObject(entity.kind)) {
      throw Error('仅可交互对象（物品、物件、容器）支持按对象设置背景图热区');
    }
    if (!targetLocation) {
      const linked = new Set<string>();
      if (typeof entity.initial?.location === 'string' && entity.initial.location) linked.add(entity.initial.location);
      for (const p of rows(doc,'placements')) if (p.entity === entity.id && typeof p.location === 'string' && p.location) linked.add(p.location);
      if (linked.size === 1) targetLocation = [...linked][0]!;
    }
    const owned = actions.filter(a=>a.subject===entity.id);
    if (options.hotspot === null) {
      const withHotspot = owned.filter(a=>{
        if (!readActionHotspot(a)) return false;
        if (!targetLocation) return true;
        const locs = visibilityLocations(a.visibility);
        return locs === null || locs.includes(targetLocation);
      });
      if (!withHotspot.length) throw Error('该对象在当前地点没有可清除的背景图热区');
      if (withHotspot.length > 1) {
        throw Error('该对象存在多个热区行动，请指定 action_id：'+withHotspot.map(a=>`${recordName(a,'未命名行动')}(${a.id})`).join('、'));
      }
      action = withHotspot[0]!;
    } else {
      if (!targetLocation) throw Error('请指定热区所属的地点 location_id');
      const candidates = owned.filter(a=>{
        if (isMovementAction(a,checks)) return false;
        const locs = visibilityLocations(a.visibility);
        return locs === null || locs.includes(targetLocation!);
      });
      if (candidates.length === 1) {
        action = candidates[0]!;
      } else if (candidates.length > 1) {
        const trimmed = options.label?.trim();
        const byLabel = trimmed ? candidates.filter(a=>a.name===trimmed) : [];
        if (byLabel.length === 1) action = byLabel[0]!;
        else throw Error('该对象存在多个非移动行动，请通过 action_id 指定目标行动：'+candidates.map(a=>`${recordName(a,'未命名行动')}(${a.id})`).join('、'));
      } else {
        if (!options.createAction) throw Error('该对象尚无可用行动，请先创建行动或提供建行动回调');
        const label = options.label?.trim() || String(entity.name || '未命名行动');
        const newAction = options.createAction({
          name:label,
          subject:entity.id,
          phase_scope:entity.phase_scope ?? {mode:'all'},
          visibility:{predicate:'at',location:targetLocation},
        });
        if (options.body !== undefined) {
          const steps = newAction.plan?.steps;
          if (Array.isArray(steps) && steps[0]?.branches?.automatic) {
            steps[0].branches.automatic.text = options.body.trim();
          }
        }
        actions.push(newAction);
        action = newAction;
        created = true;
      }
    }
  } else {
    throw Error('请指定 action_id 或可交互对象 object_id');
  }

  if (options.hotspot !== null) {
    if (!isValidHotspotValue(options.hotspot)) {
      throw Error('行动热区 hotspot 须为仅包含 x、y（0–100 有限数字）的对象或 null');
    }
    if (isMovementAction(action,checks)) {
      throw Error('移动类行动（含 move 或 world.relocate）不能设置背景图热区 hotspot');
    }
    targetLocation = targetLocation ?? singleVisibilityLocation(action.visibility);
    if (!targetLocation || !entities.some(e=>e.id===targetLocation && e.kind==='location')) {
      throw Error('请指定热区所属的有效地点 location_id');
    }
    const normalized:ActionHotspot = {
      x:roundHotspotCoordinate(options.hotspot.x),
      y:roundHotspotCoordinate(options.hotspot.y),
    };
    action.hotspot = normalized;
    if (singleVisibilityLocation(action.visibility) !== targetLocation) {
      action.visibility = scopeVisibilityToLocation(action.visibility,targetLocation);
    }
    if (options.label?.trim()) action.name = options.label.trim();
  } else {
    targetLocation = targetLocation ?? singleVisibilityLocation(action.visibility);
    delete action.hotspot;
    if (options.label?.trim()) action.name = options.label.trim();
  }

  const warnings:string[] = [];
  if (targetLocation) {
    const place = entities.find(e=>e.id===targetLocation && e.kind==='location');
    if (options.hotspot !== null && place && !place.scene_image_asset) {
      warnings.push('该地点尚未绑定 16:9 背景图（scene_image_asset），建议先配图再按实际成图核对热区坐标');
    }
    const peerActions = locationHotspotActions(doc,'',targetLocation);
    warnings.push(...hotspotDiagnostics(peerActions).warnings);
  }

  return {
    action_id:action.id,
    created,
    label:recordName(action,'未命名行动'),
    subject:typeof action.subject==='string' && action.subject ? action.subject : null,
    location_id:targetLocation,
    hotspot:readActionHotspot(action),
    visibility:(action.visibility && typeof action.visibility==='object' ? action.visibility : {predicate:'always'}) as Record<string,unknown>,
    warnings,
  };
}

export function clientToHotspotPercent(
  clientX:number,
  clientY:number,
  rect:{left:number;top:number;width:number;height:number},
):ActionHotspot|null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = ((clientX - rect.left) / rect.width) * 100;
  const y = ((clientY - rect.top) / rect.height) * 100;
  return {x:roundHotspotCoordinate(x),y:roundHotspotCoordinate(y)};
}

export type SceneHotspotAction = {
  id:string;
  label:string;
  subject:string|null;
  subjectName:string|null;
  subjectIsObject:boolean;
  hotspot:ActionHotspot|null;
  visibilityLocation:string|null;
  movement:boolean;
};

/** Collect all non-movement actions associated with a location in the given phase for background hotspot editing. */
export function locationHotspotActions(
  doc:Record<string,unknown>,
  phase:string,
  locationId:string,
  linkedObjectIds?:ReadonlySet<string>,
):SceneHotspotAction[] {
  const entities = new Map(rows(doc,'entities').map(r=>[r.id,r]));
  const checks = new Map(rows(doc,'checks').map(r=>[r.id,r]));
  const actionPlacements = new Set(rows(doc,'placements').filter(p=>p.action && p.location===locationId).map(p=>String(p.action)));
  const objectIds = linkedObjectIds ?? new Set([
    ...rows(doc,'entities').filter(e=>isPhysicalObject(e.kind) && e.initial?.location===locationId).map(e=>e.id),
    ...rows(doc,'placements').filter(p=>p.entity && p.location===locationId).map(p=>String(p.entity)),
  ]);
  const result:SceneHotspotAction[] = [];
  for (const action of rows(doc,'actions')) {
    if (phase && !belongsToPhase(action,phase)) continue;
    const movement = isMovementAction(action,checks);
    const visLocs = visibilityLocations(action.visibility);
    const visLoc = visLocs && visLocs.length === 1 ? visLocs[0]! : null;
    // Skip actions explicitly scoped to a different location.
    if (visLocs !== null && !visLocs.includes(locationId)) continue;
    const subjectId = typeof action.subject === 'string' && action.subject ? action.subject : null;
    const subjectEntity = subjectId ? entities.get(subjectId) : undefined;
    const subjectIsObject = Boolean(subjectEntity && isPhysicalObject(subjectEntity.kind));
    const matchesLocation = (visLocs !== null && visLocs.includes(locationId))
      || subjectId === locationId
      || (subjectId !== null && objectIds.has(subjectId))
      || actionPlacements.has(action.id);
    if (!matchesLocation) continue;
    const hotspot = readActionHotspot(action);
    if (movement && !hotspot) continue;
    result.push({
      id:action.id,
      label:recordName(action,'未命名行动'),
      subject:subjectId,
      subjectName:subjectEntity ? String(subjectEntity.name || '') : null,
      subjectIsObject,
      hotspot,
      visibilityLocation:visLoc,
      movement,
    });
  }
  return result;
}

export type HotspotDiagnostics = {
  outsideMargin:Set<string>;
  overlapping:Set<string>;
  longLabels:Set<string>;
  warnings:string[];
};

export function hotspotDiagnostics(items:readonly {id:string;label:string;hotspot:ActionHotspot|null}[]):HotspotDiagnostics {
  const placed = items.filter((item):item is {id:string;label:string;hotspot:ActionHotspot}=>item.hotspot!==null);
  const outsideMargin = new Set<string>();
  const overlapping = new Set<string>();
  const longLabels = new Set<string>();
  const warnings:string[] = [];

  for (const item of placed) {
    const {x,y} = item.hotspot;
    if (x < HOTSPOT_SAFE_X[0] || x > HOTSPOT_SAFE_X[1] || y < HOTSPOT_SAFE_Y[0] || y > HOTSPOT_SAFE_Y[1]) {
      outsideMargin.add(item.id);
      warnings.push(`热区「${item.label}」坐标 (${x}, ${y}) 超出建议安全边距（x ∈ [${HOTSPOT_SAFE_X[0]}, ${HOTSPOT_SAFE_X[1]}]，y ∈ [${HOTSPOT_SAFE_Y[0]}, ${HOTSPOT_SAFE_Y[1]}]）`);
    }
    if ([...item.label.trim()].length > HOTSPOT_MAX_LABEL_LENGTH) {
      longLabels.add(item.id);
      warnings.push(`热区「${item.label}」名称超过 ${HOTSPOT_MAX_LABEL_LENGTH} 字，建议精简为 2–${HOTSPOT_MAX_LABEL_LENGTH} 字`);
    }
  }
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i]!, b = placed[j]!;
      if (Math.abs(a.hotspot.x - b.hotspot.x) < HOTSPOT_MIN_GAP && Math.abs(a.hotspot.y - b.hotspot.y) < HOTSPOT_MIN_GAP) {
        overlapping.add(a.id);
        overlapping.add(b.id);
        warnings.push(`热区「${a.label}」与「${b.label}」间距不足 ${HOTSPOT_MIN_GAP}%，建议拉开避免遮挡`);
      }
    }
  }
  return {outsideMargin,overlapping,longLabels,warnings};
}
