import {isObject} from './contracts.js';
import {list} from './json-data.js';
export function staticTruth(value: unknown, currentKey: string, completed: ReadonlySet<string>): boolean | null {
  if (!isObject(value)) return null;
  const kind = value.predicate;
  if (kind === 'always') return true;
  if (kind === 'phase') return value.status === 'current' ? value.phase === currentKey : completed.has(String(value.phase));
  if (kind === 'not') { const result = staticTruth(value.item, currentKey, completed); return result === null ? null : !result; }
  const values = list(value.items ?? []).map(v => staticTruth(v, currentKey, completed));
  if (kind === 'all' && values.length) return values.includes(false) ? false : values.every(v => v === true) ? true : null;
  if (kind === 'any' && values.length) return values.includes(true) ? true : values.every(v => v === false) ? false : null;
  return null;
}
