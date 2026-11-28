export class RuleError extends Error {
  constructor(readonly code: string, message = code) { super(message); this.name = 'RuleError'; }
}
export function require(condition: unknown, code: string): asserts condition { if (!condition) throw new RuleError(code); }
export function integer(value: unknown, minimum = 0, maximum = 1_000_000): number {
  require(typeof value === 'number' && Number.isInteger(value) && minimum <= value && value <= maximum, 'INVALID_INTEGER');
  return value;
}
export function choice<T extends string>(value: unknown, values: readonly T[]): T {
  require(typeof value === 'string' && values.includes(value as T), 'INVALID_ENUM'); return value as T;
}
export type DiceTerm = readonly [sign: number, count: number, sides: number, constant: number];
export function parseDice(expression: string): DiceTerm[] {
  require(typeof expression === 'string' && expression.length > 0 && expression.length <= 128, 'INVALID_DICE');
  const text = expression.replaceAll(' ', '').toLowerCase();
  require(/^[+-]?(?:\d*d\d+|\d+)(?:[+-](?:\d*d\d+|\d+))*$/.test(text), 'INVALID_DICE');
  const terms: DiceTerm[] = [];
  for (const match of text.matchAll(/([+-]?)(\d*d\d+|\d+)/g)) {
    const sign = match[1] === '-' ? -1 : 1;
    const term = match[2]!;
    if (term.includes('d')) {
      const [count, sides] = term.split('d');
      terms.push([sign, integer(Number(count || 1), 1, 100), integer(Number(sides), 2, 1000), 0]);
    } else terms.push([sign, 0, 0, integer(Number(term))]);
  }
  require(terms.reduce((n, t) => n + t[1], 0) <= 100 && terms.length <= 20, 'DICE_LIMIT');
  return terms;
}
