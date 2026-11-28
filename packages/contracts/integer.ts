import { ensure } from './errors.js';
export type Integer = number|bigint;
export function isDatabaseInteger(value:unknown):value is Integer {
  return typeof value === 'number' ? Number.isSafeInteger(value) :
    typeof value === 'bigint' && value >= -9223372036854775808n && value <= 9223372036854775807n;
}
export function integer(value:unknown):Integer {
  ensure(typeof value === 'bigint' || typeof value === 'number' && Number.isSafeInteger(value),'INTEGER_REQUIRED');
  ensure(isDatabaseInteger(value),'INTEGER_RANGE');
  const exact = BigInt(value);
  return exact >= BigInt(Number.MIN_SAFE_INTEGER) && exact <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(exact) : exact;
}
export function nextInteger(value:unknown):Integer {return integer(BigInt(integer(value))+1n);}
