import { object,list,type JsonObject } from '../../packages/contracts/json-data.js';
import { digest } from '../../packages/contracts/codec.js';
import { isObject } from '../../packages/contracts/contracts.js';
import { copy,Invalid } from './document.js';
/** Published catalogs override data only; mechanism contracts remain application-owned. */
export function forDocument(document:JsonObject|undefined,metadata:JsonObject):JsonObject {
  const result = copy(metadata),snapshot = document?.rule_catalog;
  if (snapshot == null) return result;
  if (!isObject(snapshot) || Object.keys(snapshot).length !== 3 || !['revision','catalog_hash','catalog'].every(k => k in snapshot)) throw new Invalid('/rule_catalog','规则目录快照字段不完整');
  const catalog = snapshot.catalog;
  if (!isObject(catalog) || catalog.rule_id !== 'rule-coc7' || catalog.format_version !== 1 || typeof snapshot.revision !== 'string' || !snapshot.revision.startsWith('rule-coc7:') || snapshot.catalog_hash !== digest(catalog as JsonObject)) throw new Invalid('/rule_catalog','规则目录身份、版本或摘要不匹配');
  for (const name of ['skills','occupations','equipment','vehicles','spells','hazards']) {
    const rows = catalog[name]; if (!Array.isArray(rows) || rows.length > 10000) throw new Invalid('/rule_catalog/'+name,'目录须为数组，最多 10000 条');
    const field = name === 'skills' ? 'code' : 'key',ids:string[] = [];
    for (const row of rows) {if (!isObject(row) || typeof row[field] !== 'string' || !row[field] || typeof row.name !== 'string') throw new Invalid('/rule_catalog/'+name,'目录项缺少稳定标识或名称'); ids.push(row[field]);}
    if (new Set(ids).size !== ids.length) throw new Invalid('/rule_catalog/'+name,'目录标识重复'); result[name] = copy(rows);
  }
  result.weapons = list(result.equipment).filter(r => 'weapon' in object(r)); result.armor = list(result.equipment).filter(r => 'armor' in object(r));
  result.source = {kind:'published-rule-snapshot',revision:snapshot.revision,catalog_hash:snapshot.catalog_hash!}; return result;
}
