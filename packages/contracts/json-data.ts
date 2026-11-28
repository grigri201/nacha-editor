import { ensure } from './errors.js';
import { decode, JsonFloat, type JsonValue } from './json-wire.js';
export type JsonObject = { [key: string]: JsonValue };
export function object(value: unknown): JsonObject {
  ensure(value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof JsonFloat), 'JSON_OBJECT');
  return value as JsonObject;
}
export function parseObject(value: string): JsonObject { return object(decode(value)); }
export function list(value: unknown): JsonValue[] { ensure(Array.isArray(value), 'JSON_ARRAY'); return value as JsonValue[]; }
export function text(value: unknown): string { ensure(typeof value === 'string', 'JSON_STRING'); return value; }
/** Equality of JSON values follows Python's numeric comparisons without rounding int64. */
export function equal(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  const numeric = (v: JsonValue | undefined): number | bigint | undefined => typeof v === 'boolean' ? Number(v) : v instanceof JsonFloat ? v.value : typeof v === 'number' || typeof v === 'bigint' ? v : undefined;
  const x = numeric(a), y = numeric(b);
  if (x !== undefined && y !== undefined) return typeof x === typeof y ? x === y : typeof x === 'bigint' ? Number.isInteger(y) && x === BigInt(y) : Number.isInteger(x) && BigInt(x) === y;
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => equal(v, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object' && !(a instanceof JsonFloat) && !(b instanceof JsonFloat)) {
    const aa = a as JsonObject, bb = b as JsonObject;
    return Object.keys(aa).length === Object.keys(bb).length && Object.keys(aa).every(k => Object.hasOwn(bb, k) && equal(aa[k], bb[k]));
  }
  return false;
}
