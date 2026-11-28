import { decode,encode,JsonFloat,type JsonValue } from '../../packages/contracts/json-wire.js';

export const parseDraft = (source:string) => decode(source,true);
export const stringifyDraft = (value:unknown,indent=0) => encode(value as JsonValue,false,indent,true);

// Keep JSON decimal tokens such as 1.0 distinct from integers through edit and undo.
export function cloneDraft<T>(value:T):T {
  if (value instanceof JsonFloat) return new JsonFloat(value.value) as T;
  if (Array.isArray(value)) return value.map(cloneDraft) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key,child]) => [key,cloneDraft(child)])) as T;
  return value;
}

/** Compare the serialized value without constructing two complete JSON strings. */
export function equalDraft(a:unknown,b:unknown):boolean {
  if (a === b) return true;
  if (a instanceof JsonFloat || b instanceof JsonFloat) return a instanceof JsonFloat && b instanceof JsonFloat && Object.is(a.value,b.value);
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item,i) => equalDraft(item,b[i]));
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const left=a as Record<string,unknown>,right=b as Record<string,unknown>;
  const keys=Object.keys(left).filter(k=>left[k]!==undefined);
  return keys.length===Object.keys(right).filter(k=>right[k]!==undefined).length && keys.every(k=>Object.hasOwn(right,k)&&equalDraft(left[k],right[k]));
}

export function isDraftNumber(value:unknown):boolean {
  return typeof value === 'number' || typeof value === 'bigint' || value instanceof JsonFloat;
}
