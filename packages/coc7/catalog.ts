import baseSkills from './base-skills.json' with { type: 'json' };
import { require, integer } from './common.js';
export interface Skill { code: string; name: string; category?: string; base?: number; derived?: string }
export function catalog() {
  const groups = ['art', 'craft', 'language', 'science', 'survival', 'pilot', 'fight', 'firearm'];
  const skills: Skill[] = baseSkills.map(row => {
    const code = String(row[0]); return { code, name: String(row[1]), base: Number(row[2]), category: groups.find(group => code.startsWith(group + '_')) ?? 'skill' };
  });
  skills.push({ code: 'dodge', name: '闪避', derived: 'base.dodge' }, { code: 'language_own', name: '母语', derived: 'base.language_own' });
  return { format_version: 1, rule_id: 'rule-coc7', source: { path: 'rules/rule-coc7/CoC 7e - 守密人规则书.pdf', skill_pages: [44, 71], weapon_pages: [372, 376] }, skills, occupations: [], equipment: [], vehicles: [], spells: [], hazards: [] };
}
export function specialization(data: { skills: Skill[] }, code: string, name: string, group: string, base: number | null = null, derived: string | null = null): void {
  require(['art_craft', 'language_other', 'science', 'survival', 'pilot', 'fight', 'firearm'].includes(group), 'SKILL_GROUP');
  require(!data.skills.some(s => s.code === code), 'DUPLICATE_SKILL');
  const defaults: Record<string, number> = { art_craft: 5, language_other: 1, science: 1, survival: 10, pilot: 1 };
  if (base === null) { require(Object.hasOwn(defaults, group), 'SPECIALIZATION_BASE_REQUIRED'); base = defaults[group]!; }
  const entry: Skill = { code, name, category: group, base: integer(base) };
  if (derived) { delete entry.base; entry.derived = derived; }
  data.skills.push(entry);
}
