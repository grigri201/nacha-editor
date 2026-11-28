/** Publication/model data contracts. Metadata is explicit; no source-code introspection. */
import { ensure } from './errors.js';
import { encode } from './codec.js';
import type { JsonValue } from './codec.js';
import { JsonFloat } from './codec.js';
import rawMetadata from './contract-metadata.json' with { type: 'json' };
import { get, truth } from './values.js';
export const OPERATIONS = new Set(['move','resource','state','transfer','consume','time','reveal','damage','sanity','combat_start','combat_attack','combat_reaction','combat_end','chase_start','chase_move','chase_end','reload','treat','reward','mechanism','ending']);
export const PREDICATES = new Set(['exists','always','at','state','knows','has','resource','not','all','any','check','actor_status','combat_active','combat_turn','combat_round','effect_active','weapon','chase_active','chase_at','chase_turn','time','source_item','phase']);
export interface Parameter { name:string; required:boolean; default?:JsonValue }
export interface Signature { parameters: Parameter[]; extra: boolean; authoring?:{source:string;line:number;endLine?:number}; authoringParameters?:Parameter[] }
export interface ContractMetadata { operations: Record<string, Signature>; mechanisms: Record<string, Signature> }
export const METADATA: ContractMetadata = rawMetadata;
export type Data = Record<string, unknown>;
export function isObject(value: unknown): value is Data { return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof JsonFloat); }
function hasOnly(value: Data, keys: readonly string[]): boolean { return Object.keys(value).every(key => keys.includes(key)); }
function exact(value: Data, keys: readonly string[]): boolean { return hasOnly(value, keys) && Object.keys(value).length === keys.length; }
function valid(value: unknown, code: string): asserts value { ensure(value, code, code, 422); }
export function endingPriorityIssues(endings: unknown): { code: string; path: string; message: string }[] {
  const issues: { code: string; path: string; message: string }[] = []; const seen = new Map<bigint, number>();
  if (!Array.isArray(endings)) return issues;
  endings.forEach((row: unknown, i) => {
    if (!isObject(row)) return;
    const path = `/endings/${i}/priority`; const value = row.priority;
    let code: string; let message: string;
    if (!Object.hasOwn(row, 'priority') || value === null) { code = 'ENDING_PRIORITY_REQUIRED'; message = '请明确填写结局优先级；不按排列顺序推断，也不默认填 0。'; }
    else if (!(typeof value === 'bigint' || typeof value === 'number' && Number.isInteger(value))) { code = 'ENDING_PRIORITY_TYPE'; message = '结局优先级必须是整数，不能使用布尔值、小数或字符串。'; }
    else if (typeof value === 'number' && !Number.isSafeInteger(value) || BigInt(value) < -(2n ** 63n) || BigInt(value) >= 2n ** 63n) { code = 'ENDING_PRIORITY_RANGE'; message = '结局优先级超出数据库整数范围。'; }
    else if (seen.has(BigInt(value))) { code = 'ENDING_PRIORITY_CONFLICT'; message = `结局优先级与 /endings/${seen.get(BigInt(value))}/priority 重复；同一模组内必须唯一。`; }
    else { seen.set(BigInt(value), i); return; }
    issues.push({ code, path, message });
  });
  return issues;
}
export function condition(value: unknown, depth = 0): asserts value is Data {
  valid(isObject(value) && depth <= 8 && typeof value.predicate === 'string' && PREDICATES.has(value.predicate), 'INVALID_CONDITION');
  const kind = value.predicate as string;
  if (kind === 'phase') { valid(exact(value, ['predicate','phase','status']) && typeof value.phase === 'string' && ['current','completed'].includes(String(value.status)), 'PHASE_CONDITION'); return; }
  const fields: Record<string, string[]> = { always: [], all: ['items'], any: ['items'], not: ['item'], at: ['location'], state: ['entity','key','value'], knows: ['information'], has: ['item'], resource: ['resource'], check: [], actor_status: ['key','value'], combat_active: [], combat_turn: [], combat_round: [], weapon: ['item'], effect_active: ['code'], chase_active: [], chase_at: ['location'], chase_turn: [], time: [], source_item: ['location','item'], exists: ['entity'] };
  if (kind === 'exists') valid(typeof value.entity === 'string' && typeof (value.value ?? true) === 'boolean' && value.value !== null, 'EXISTS_CONDITION');
  if (kind === 'source_item') valid(typeof value.location === 'string' && typeof value.item === 'string', 'SOURCE_ITEM_REFERENCE');
  const allowed = ['actor','holder','quantity','minimum','maximum','minimum_rank','maximum_rank','value','status','ready', ...(kind === 'check' ? ['key'] : []), ...(kind === 'resource' ? ['below_maximum'] : []), ...(kind === 'weapon' ? ['below_capacity'] : [])];
  valid(fields[kind]!.every(key => Object.hasOwn(value, key)) && hasOnly(value, [...fields[kind]!, ...allowed, 'predicate']), 'CONDITION_FIELDS');
  if (kind === 'all' || kind === 'any') {
    valid(Array.isArray(value.items) && value.items.length <= 32, 'CONDITION_LIMIT');
    value.items.forEach(child => condition(child, depth + 1)); valid(value.items.length > 0, 'EMPTY_CONDITION_GROUP');
  }
  if (kind === 'not') condition(value.item, depth + 1);
  for (const key of ['quantity','minimum','maximum','minimum_rank','maximum_rank']) if (Object.hasOwn(value, key)) valid(typeof value[key] === 'number' && Number.isSafeInteger(value[key]) && value[key] >= -1 && value[key] <= 10 ** 12, 'CONDITION_NUMBER');
  for (const key of ['below_maximum','below_capacity']) if (Object.hasOwn(value, key)) valid(typeof value[key] === 'boolean', 'CONDITION_BOOLEAN');
}
export function template(text: unknown): string[] {
  valid(typeof text === 'string' && [...text].length <= 8000, 'INVALID_TEMPLATE');
  const keys = [...text.matchAll(/\{\{(.*?)\}\}/g)].map(match => match[1]!);
  valid(keys.every(key => ['actor_name','roll','level','amount','remaining','minutes'].includes(key) || /^content:[a-zA-Z0-9_:-]+$/.test(key)), 'INVALID_TEMPLATE_VARIABLE');
  return keys;
}
export function bind(signature: Signature, args: unknown, code: string): void {
  valid(isObject(args), code);
  valid(signature.parameters.every(p => !p.required || Object.hasOwn(args, p.name)) && (signature.extra || Object.keys(args).every(key => signature.parameters.some(p => p.name === key))), code);
}
export function effects(items: unknown, metadata: ContractMetadata = METADATA): void {
  valid(Array.isArray(items) && items.length <= 32, 'EFFECT_LIMIT');
  for (const item of items as unknown[]) {
    valid(isObject(item) && hasOnly(item, ['op','args','when']) && typeof item.op === 'string' && OPERATIONS.has(item.op) && isObject(item.args), 'INVALID_EFFECT');
    if (Object.hasOwn(item, 'when')) condition(item.when);
    const op = item.op as string; const args = item.args as Data;
    valid(metadata.operations[op], 'INVALID_EFFECT'); bind(metadata.operations[op], args, 'EFFECT_ARGUMENTS');
    if (op === 'mechanism') {
      valid(typeof args.code === 'string' && Object.hasOwn(metadata.mechanisms, args.code), 'MECHANISM_NOT_REGISTERED');
      bind(metadata.mechanisms[args.code]!, args.parameters, 'MECHANISM_ARGUMENTS');
      if (args.code === 'magic.invocation') effects(get(args.parameters as Data, 'on_success', []), metadata);
    }
  }
}
export function packagePlan(value: unknown, metadata: ContractMetadata = METADATA): Data {
  valid(isObject(value) && hasOnly(value, ['format_version','steps']) && value.format_version === 1, 'PLAN_VERSION');
  valid(Array.isArray(value.steps) && value.steps.length > 0 && value.steps.length <= 16 && new TextEncoder().encode(encode(value as JsonValue)).length <= 128 * 1024, 'PLAN_LIMIT');
  const seen = new Set<string>();
  for (const node of value.steps as unknown[]) {
    valid(isObject(node) && hasOnly(node, ['key','label','conditions','check','decision','branches','mechanism','source_check']), 'UNKNOWN_PLAN_FIELD');
    if (Object.hasOwn(node, 'source_check')) {
      const source = node.source_check; const retry = isObject(source) ? source.retry : null;
      valid(Object.hasOwn(node, 'check') && isObject(source) && exact(source, ['id','retry']) && typeof source.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(source.id) && isObject(retry) && exact(retry, ['enabled','extra']) && typeof retry.enabled === 'boolean' && (retry.extra === null || typeof retry.extra === 'number' && Number.isSafeInteger(retry.extra) && retry.extra >= 0), 'SOURCE_CHECK_CONTRACT');
    }
    if (Object.hasOwn(node, 'label')) valid(typeof node.label === 'string' && [...node.label].length >= 1 && [...node.label].length <= 200, 'STEP_LABEL');
    valid(typeof node.key === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(node.key) && !seen.has(node.key), 'STEP_KEY'); seen.add(node.key);
    if (Object.hasOwn(node, 'conditions')) condition(node.conditions);
    if (Object.hasOwn(node, 'check')) {
      const spec = node.check;
      valid(isObject(spec) && ['skill','attribute','san','luck','combined'].includes(String(spec.kind)), 'CHECK_SPEC');
      valid(hasOnly(spec, ['kind','target','skill','attribute','difficulty','bonus','penalty','values','requirement','push','luck','success_loss','failure_loss','fear_key']), 'CHECK_SPEC');
      valid(['regular','hard','extreme','critical'].includes(String(get(spec, 'difficulty', 'regular'))), 'CHECK_DIFFICULTY');
      for (const key of ['bonus','penalty']) { const modifier = Object.hasOwn(spec, key) ? spec[key] : 0; valid(typeof modifier === 'number' && Number.isInteger(modifier) && modifier >= 0 && modifier <= 2, 'CHECK_MODIFIER'); }
      if (spec.kind === 'skill') valid(typeof spec.skill === 'string', 'CHECK_SKILL');
      if (spec.kind === 'attribute') valid(['str','con','siz','dex','app','int','pow','edu'].includes(String(spec.attribute)), 'CHECK_ATTRIBUTE');
      if (spec.kind === 'combined') valid(isObject(spec.values) && Object.keys(spec.values).length >= 1 && Object.keys(spec.values).length <= 8 && ['all','any','individual'].includes(String(get(spec, 'requirement', 'all'))), 'COMBINED_CHECK');
      if (truth(spec.push)) valid(isObject(spec.push) && exact(spec.push, ['risk','goal','situation','minutes']) && typeof spec.push.risk === 'string' && typeof spec.push.minutes === 'number' && Number.isSafeInteger(spec.push.minutes) && spec.push.minutes > 0, 'PUSH_CONTRACT');
    }
    const branches = get(node, 'branches', {}); valid(isObject(branches), 'MISSING_BRANCH');
    let required = new Set(Object.hasOwn(node, 'check') ? ['success','failure','fumble'] : ['automatic']);
    if (isObject(node.check) && truth(node.check.push)) required.add('push_failure');
    valid(!(Object.hasOwn(node, 'check') && Object.hasOwn(node, 'decision')), 'AMBIGUOUS_STEP');
    if (Object.hasOwn(node, 'decision')) {
      const decision = node.decision; valid(isObject(decision), 'DECISION_LIMIT'); template(decision.prompt);
      valid(Array.isArray(decision.choices) && decision.choices.length >= 1 && decision.choices.length <= 12, 'DECISION_LIMIT');
      required = new Set(decision.choices.map((choice: unknown) => { valid(isObject(choice) && typeof choice.key === 'string', 'DUPLICATE_CHOICE'); return choice.key; }));
      valid(required.size === decision.choices.length, 'DUPLICATE_CHOICE');
    }
    valid([...required].every(key => Object.hasOwn(branches, key)) && Object.keys(branches).length <= 16, 'MISSING_BRANCH');
    for (const branch of Object.values(branches)) { valid(isObject(branch) && hasOnly(branch, ['text','text_ref','effects']), 'UNKNOWN_BRANCH_FIELD'); template(get(branch, 'text', '')); effects(get(branch, 'effects', []), metadata); }
  }
  return value;
}
