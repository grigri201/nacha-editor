/** Explicit JSON semantics where Python's truth/number rules affect existing content. */
import { JsonFloat } from './codec.js';
export function truth(value: unknown): boolean {
  if (value instanceof JsonFloat) return value.value !== 0;
  if (value === null || value === undefined || value === false || value === 0 || value === 0n || value === '') return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}
export function get(object: Record<string, unknown>, key: string, fallback: unknown): unknown {
  return Object.hasOwn(object, key) ? object[key] : fallback;
}
