import { require, choice, integer } from './common.js';
import { MIN_ATTRIBUTE_BUDGET, MAX_ATTRIBUTE_BUDGET } from './attribute-budget.js';
export const DEFAULTS = {
  creation: 'rolled', attribute_budget: null as number | null, luck_spending: false, luck_recovery: false, professional_transfer: false,
  initiative: 'dex', knockout: false, stay_conscious: false, melee_both_fail: 'neither',
  hidden_damage: false, suppression: false, shotgun_armor: 'once', localized_armor: false,
  hit_locations: false, weapon_attachments: false, combat_movement: false, total_cover: false,
  prone_and_long_weapons: false, detailed_poison: false, insane_insight: false, hardening: false,
  multiple_san: 'separate', spontaneous_mythos: false, npc_luck: false,
  chase_acceleration: false, chase_hiding: false, chase_passengers: false,
  chase_components: false, chase_changes: false, chase_random_hazards: false,
  skill_cap: null as number | null, low_roll_retry: false, low_dice_boost: false,
  human_limit_bonus: false, allow_low_int_siz: false,
};
export type RuleConfig = typeof DEFAULTS;
const enums = {
  creation: ['rolled', 'assigned', 'point_buy', 'quick'], initiative: ['dex', 'check'],
  melee_both_fail: ['neither', 'higher_skill', 'both'], shotgun_armor: ['once', 'per_die'], multiple_san: ['separate', 'maximum'],
};
export function validate(config: Record<string, unknown>): RuleConfig {
  require(Object.keys(config).every(key => Object.hasOwn(DEFAULTS, key)), 'UNKNOWN_RULE_OPTION');
  const values: Record<string, unknown> = { ...DEFAULTS, ...config };
  for (const [key, value] of Object.entries(DEFAULTS)) if (typeof value === 'boolean') require(typeof values[key] === 'boolean', 'INVALID_RULE_OPTION');
  for (const [key, choices] of Object.entries(enums)) choice(values[key], choices);
  if (values.skill_cap !== null) integer(values.skill_cap, 1, 10000);
  if (values.attribute_budget !== null) integer(values.attribute_budget, MIN_ATTRIBUTE_BUDGET, MAX_ATTRIBUTE_BUDGET);
  require(!values.low_roll_retry || ['rolled', 'assigned'].includes(String(values.creation)), 'INCOMPATIBLE_CREATION_OPTIONS');
  require(!values.low_dice_boost || ['rolled', 'assigned'].includes(String(values.creation)), 'INCOMPATIBLE_CREATION_OPTIONS');
  require(!values.stay_conscious || values.luck_spending, 'CONSCIOUSNESS_REQUIRES_LUCK_OPTION');
  return values as RuleConfig;
}
