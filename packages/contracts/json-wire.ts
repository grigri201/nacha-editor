/** Python JSON compatibility for immutable content hashes and editor revisions.
 * Decimal JSON tokens retain their float identity (1.0 is not the integer 1).
 * Business arithmetic must deliberately unwrap a JsonFloat through valueOf().
 */
export class JsonFloat {
  constructor(readonly value: number) { if (!Number.isFinite(value)) throw new TypeError('Non-finite JSON number'); }
  valueOf(): number { return this.value; }
}
export type JsonValue = null | boolean | string | number | bigint | JsonFloat | JsonValue[] | { [key: string]: JsonValue };
const keyOrder = new WeakMap<object, string[]>();
export function insertionKeys(value:object):string[] {
  const current = Object.keys(value),original = keyOrder.get(value) ?? [];
  return [...new Set([...original,...current])].filter(key => Object.hasOwn(value,key));
}
export function compareCodePoints(a: string, b: string): number {
  const aa = Array.from(a, c => c.codePointAt(0)!); const bb = Array.from(b, c => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(aa.length, bb.length); i++) if (aa[i] !== bb[i]) return aa[i]! - bb[i]!;
  return aa.length - bb.length;
}
function floatText(value: number): string {
  if (!Number.isFinite(value)) throw new TypeError('Non-finite JSON number');
  if (Object.is(value, -0)) return '-0.0';
  if (value === 0) return '0.0';
  const abs = Math.abs(value);
  let text = abs < 1e-4 || abs >= 1e16 ? value.toExponential() : value.toString();
  if (text.includes('e')) text = text.replace(/e([+-]?)(\d+)$/, (_, sign: string, exponent: string) => `e${sign || '+'}${exponent.padStart(2, '0')}`);
  else if (!text.includes('.')) text += '.0';
  return text;
}
export function encode(value: JsonValue, sorted = true, indent = 0, omitUndefined = false): string {
  const active = new Set<object>();
  function group(open:string,close:string,entries:string[],depth:number):string {
    if (!indent || !entries.length) return open+entries.join(',')+close;
    const pad = ' '.repeat(indent*depth), next = pad+' '.repeat(indent);
    return open+'\n'+next+entries.join(',\n'+next)+'\n'+pad+close;
  }
  function visit(item: JsonValue, depth:number): string {
    if (item === null) return 'null';
    if (typeof item === 'string') {
      if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(item)) throw new TypeError('Unpaired Unicode surrogate');
      return JSON.stringify(item);
    }
    if (typeof item === 'boolean') return JSON.stringify(item);
    if (typeof item === 'bigint') return item.toString();
    if (typeof item === 'number') {
      if (Number.isInteger(item)) {
        if (!Number.isSafeInteger(item)) throw new TypeError('Unsafe JSON integer; use bigint or JsonFloat explicitly');
        return item.toString();
      }
      return floatText(item);
    }
    if (item instanceof JsonFloat) return floatText(item.value);
    if (typeof item !== 'object') throw new TypeError('Unsupported JSON value');
    if (active.has(item)) throw new TypeError('Circular JSON value');
    active.add(item);
    try {
      if (Array.isArray(item)) return group('[',']',Array.from(item, child => visit(child === undefined && omitUndefined ? null : child,depth+1)),depth);
      if (Object.getPrototypeOf(item) !== Object.prototype && Object.getPrototypeOf(item) !== null) throw new TypeError('Unsupported JSON object');
      let keys = sorted ? Object.keys(item).sort(compareCodePoints) : insertionKeys(item);
      if (omitUndefined) keys = keys.filter(key => item[key] !== undefined);
      return group('{','}',keys.map(key => visit(key,depth+1) + (indent ? ': ' : ':') + visit(item[key]!,depth+1)),depth);
    } finally { active.delete(item); }
  }
  return visit(value,0);
}
export function decode(text: string, nativeFractions: boolean | 'transport' = false): JsonValue {
  let position = 0;
  function space() { while (/[\t\n\r ]/.test(text[position] ?? '\0')) position++; }
  function string(): string {
    const start = position++;
    while (position < text.length) {
      const char = text[position++];
      if (char === '\\') position++;
      else if (char === '"') return JSON.parse(text.slice(start, position)) as string;
    }
    throw new SyntaxError('Unterminated JSON string');
  }
  function value(depth: number): JsonValue {
    if (depth > 256) throw new SyntaxError('JSON nesting limit');
    space(); const char = text[position];
    if (char === '"') return string();
    if (char === '[') {
      position++; space(); const result: JsonValue[] = [];
      if (text[position] === ']') { position++; return result; }
      while (true) {
        result.push(value(depth + 1)); space();
        if (text[position] === ']') { position++; return result; }
        if (text[position++] !== ',') throw new SyntaxError('Expected JSON array delimiter');
      }
    }
    if (char === '{') {
      position++; space(); const result: { [key: string]: JsonValue } = {}; const keys: string[] = [];
      keyOrder.set(result, keys);
      if (text[position] === '}') { position++; return result; }
      while (true) {
        space(); if (text[position] !== '"') throw new SyntaxError('Expected JSON key');
        const key = string(); space(); if (text[position++] !== ':') throw new SyntaxError('Expected JSON colon');
        if (!Object.hasOwn(result, key)) keys.push(key);
        Object.defineProperty(result, key, { value: value(depth + 1), enumerable: true, writable: true, configurable: true });
        space(); if (text[position] === '}') { position++; return result; }
        if (text[position++] !== ',') throw new SyntaxError('Expected JSON object delimiter');
      }
    }
    for (const [token, literal] of [['true', true], ['false', false], ['null', null]] as const) {
      if (text.startsWith(token, position)) { position += token.length; return literal; }
    }
    const token = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(position))?.[0];
    if (!token) throw new SyntaxError('Expected JSON value');
    position += token.length;
    if (/[.eE]/.test(token)) {
      const float = new JsonFloat(Number(token));
      return nativeFractions === 'transport' || nativeFractions && !Number.isInteger(float.value) ? float.value : float;
    }
    const number = Number(token);
    if (Number.isSafeInteger(number)) return number || 0;
    return nativeFractions === 'transport' ? token : BigInt(token);
  }
  const result = value(0); space(); if (position !== text.length) throw new SyntaxError('Trailing JSON data'); return result;
}
