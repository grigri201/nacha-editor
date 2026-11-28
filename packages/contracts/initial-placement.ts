/** Shared draft/publication placement checks; author links never imply ownership. */
import { object, list, text, type JsonObject } from './json-data.js';
import { truth } from './values.js';
export interface PlacementIssue { path: string; code: string; message: string; incomplete: boolean }
export function issues(entities: JsonObject[], start: JsonObject, pool: Iterable<string> = [], keyField = 'key'): PlacementIssue[] {
  const result: PlacementIssue[] = [], byKey = new Map(entities.map(e => [text(e[keyField]), e])), selected = new Set(pool);
  const initialOf = (key: string): JsonObject => object(byKey.get(key)?.initial ?? {});
  function starts(key: string, seen = new Set<string>()): boolean {
    if (seen.has(key) || !byKey.has(key)) return false;
    seen.add(key); const initial = initialOf(key);
    if (truth(initial.spawn_with_holder)) return typeof initial.holder === 'string' && starts(initial.holder, seen);
    return !('spawn' in initial) || initial.spawn === true;
  }
  entities.forEach((e, i) => {
    const problem = (code: string, message: string, incomplete = false) => result.push({ path: `/entities/${i}/initial`, code, message, incomplete });
    const key = text(e[keyField]), initial = object(e.initial ?? {}), kind = e.kind;
    if ('quantity' in initial && (!(typeof initial.quantity === 'bigint' || typeof initial.quantity === 'number' && Number.isSafeInteger(initial.quantity)) || initial.quantity < 1 || kind !== 'item' && initial.quantity !== 1 && initial.quantity !== 1n)) problem('INITIAL_QUANTITY','初始数量须为正整数；物件与容器数量固定为 1');
    for (const field of ['spawn','spawn_with_holder']) if (field in initial && typeof initial[field] !== 'boolean') problem('INITIAL_SPAWN_TYPE',field + ' 必须为布尔值');
    const location = initial.location, holder = initial.holder, owner = initial.owner;
    if (truth(location) && truth(holder)) problem('INITIAL_PLACEMENT_CONFLICT','初始地点与初始持有者只能选择一种');
    for (const [field,value,kinds] of [['location',location,['location']],['holder',holder,['actor','container']],['owner',owner,['actor']]] as const) {
      if (truth(value) && (typeof value !== 'string' || !(kinds as readonly unknown[]).includes(byKey.get(value)?.kind))) problem('INITIAL_REFERENCE',field + ' 必须引用本模组中类型正确的对象');
    }
    if (truth(holder) && (holder === key || !['item','object','container'].includes(String(kind)))) problem('INITIAL_HOLDER_TYPE','只有物品、物件和容器可以被持有，且不能持有自身');
    const spawns = !('spawn' in initial) || initial.spawn === true;
    if (kind === 'location') {
      if (truth(location) || truth(holder) || !spawns || truth(initial.spawn_with_holder)) problem('INITIAL_LOCATION_POLICY','地点须开局存在，不能配置初始归属或随持有者生成');
      return;
    }
    const follow = truth(initial.spawn_with_holder);
    if (follow) {
      if (initial.spawn !== false || truth(location)) problem('INITIAL_FOLLOW_POLICY','随持有者生成须设置 spawn=false，且不能另设初始地点');
      if (!truth(holder)) problem('INITIAL_HOLDER_REQUIRED','请选择随之生成的持有者或容器',true);
      if (truth(object(e.properties ?? {}).instantiable)) problem('INITIAL_FOLLOW_TEMPLATE','普通随行对象不能同时作为可重复实例化模板');
      if (typeof holder === 'string' && byKey.has(holder) && truth(object(byKey.get(holder)!.properties ?? {}).instantiable)) problem('INITIAL_FOLLOW_TEMPLATE','每局唯一的随行对象不能挂在可重复实例化模板上');
    }
    if (key === start.actor) {
      if (!spawns || follow || truth(holder)) problem('INITIAL_PLAYER_POLICY','开局调查员必须开局生成并使用开局地点配置');
      if (truth(location) && truth(start.location) && location !== start.location) problem('INITIAL_PLAYER_LOCATION_CONFLICT','人物初始地点与模组开局地点不同，请统一配置');
    }
    if (spawns && !selected.has(key)) {
      if (!truth(location) && !truth(holder) && !(key === start.actor && truth(start.location))) problem('INITIAL_PLACEMENT_REQUIRED','请明确初始地点、持有者，或选择开局不生成；地点关联不决定归属',true);
      if (typeof holder === 'string' && byKey.has(holder) && !starts(holder)) problem('INITIAL_HOLDER_NOT_SPAWNED','持有者开局不存在，请明确选择随持有者生成或单独延后生成',true);
    }
    if (starts(key) && typeof owner === 'string' && byKey.has(owner) && !starts(owner)) problem('INITIAL_OWNER_NOT_SPAWNED','开局所有者必须已生成',true);
    const seen = new Set([key]); let cursor = holder;
    while (typeof cursor === 'string' && byKey.has(cursor)) {
      if (seen.has(cursor)) { problem('INITIAL_HOLDER_CYCLE','容器持有链不能形成循环'); break; }
      seen.add(cursor); cursor = initialOf(cursor).holder;
    }
  });
  return result;
}
export function itemPool(selection: JsonObject | null): Set<string> {
  if (!selection || !truth(selection)) return new Set();
  return new Set([...list(object(selection.custom ?? {}).items ?? []).map(text), ...list(selection.presets ?? []).flatMap(p => list(object(p).items ?? []).map(text))]);
}
export interface SelectedEquipment { pool: Iterable<string>; items: Iterable<string>; build?: unknown }
export function bootstrapKeys(entities: Record<string, JsonObject>, selected: SelectedEquipment | null = null): Set<string> {
  const kept = new Set(selected && !('build' in selected) ? selected.items : []);
  const excluded = new Set(selected ? [...selected.pool].filter(k => !kept.has(k)) : []);
  const keys = new Set(Object.entries(entities).filter(([key, e]) => { const initial = object(e.initial ?? {}); return truth('spawn' in initial ? initial.spawn : true) && !excluded.has(key); }).map(([key]) => key));
  for (;;) {
    let added = false;
    for (const [key,e] of Object.entries(entities)) {
      const initial = object(e.initial ?? {});
      if (truth(initial.spawn_with_holder) && typeof initial.holder === 'string' && keys.has(initial.holder) && !excluded.has(key) && !keys.has(key)) { keys.add(key); added = true; }
    }
    if (!added) return keys;
  }
}
