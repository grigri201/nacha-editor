import test from 'node:test';
import assert from 'node:assert/strict';
import { forDocument } from '../../server-ts/catalog-snapshot.js';
import { newModule } from '../../server-ts/document.js';
import { syntheticCatalog } from '../fixtures/rule-publication.js';
import { digest } from '../../../packages/contracts/codec.js';
import { list,object,type JsonObject } from '../../../packages/contracts/json-data.js';
test('published rule snapshots override catalog data without replacing implementation metadata',() => {
  const catalog:JsonObject = {...syntheticCatalog(),rule_id:'rule-coc7',format_version:1},doc = newModule('目录','','地点'); doc.rule_catalog = {revision:'rule-coc7:synthetic',catalog_hash:digest(catalog),catalog};
  const base = {mechanisms:{owned:{parameters:[]}},effects:{owned:[]},options:{creation:'rolled'}};
  const result = forDocument(doc,base); assert.deepEqual(result.mechanisms,base.mechanisms); assert.equal(list(result.weapons).length,1); assert.equal(object(result.source).kind,'published-rule-snapshot');
  object(list(result.skills)[0]).name = 'modified'; assert.notEqual(object(list(catalog.skills)[0]).name,'modified');
  object(doc.rule_catalog).catalog_hash = '0'.repeat(64); assert.throws(() => forDocument(doc,base),/摘要不匹配/);
  object(doc.rule_catalog).catalog_hash = digest(catalog); list(catalog.skills).push(list(catalog.skills)[0]!); object(doc.rule_catalog).catalog_hash = digest(catalog); assert.throws(() => forDocument(doc,base),/标识重复/);
});
