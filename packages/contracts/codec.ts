export * from './json-wire.js';
import { encode,type JsonValue } from './json-wire.js';
import { sha256 } from './crypto.js';
export function digest(value: JsonValue, sorted = true): string {
  return sha256(encode(value, sorted));
}
