import test from 'node:test';
import assert from 'node:assert/strict';
import { metadata,authoringCatalog } from '../../server-ts/catalog.js';
import { mechanismSource } from '../../server-ts/catalog-source.js';
import { openEditorStore } from '../../server-ts/local.js';
import { METADATA,OPERATIONS } from '../../../packages/contracts/contracts.js';
import { object,list,text } from '../../../packages/contracts/json-data.js';
import { recordTemplate } from '../../server-ts/document-edits.js';
test('editor catalog shares runtime signatures, preserves defaults and exposes only registered generic source',() => {
  const data = metadata(),mechanisms = object(data.mechanisms); assert.equal(Object.keys(mechanisms).length,83); assert.deepEqual(new Set(Object.keys(object(data.effects))),OPERATIONS);
  for (const [code,entry] of Object.entries(METADATA.mechanisms)) if (entry.authoring) {
    assert.deepEqual(object(mechanisms[code]).parameters,entry.parameters);
    const source = mechanismSource(code); assert.ok(source?.source.includes("'"+code+"':")); assert.ok(source!.file.endsWith('.ts'));
  }
  const treat = list(object(data.effects).treat).map(object); assert.equal(treat.find(p => p.name === 'pushed')!.default,false);
  assert.equal(METADATA.operations.treat!.extra,true); assert.deepEqual(METADATA.operations.treat!.parameters,[]);
  assert.equal(mechanismSource('../../.env'),null); assert.equal(mechanismSource('__proto__'),null);
});
test('local editor composition uses real rules and typed contracts for complete validation',() => {
  const store = openEditorStore(':memory:');
  try {
    const doc = store.create('正式校验组合','','地点'); assert.ok(authoringCatalog(doc).skills.some(s => s.code === 'spot_hidden'));
    const actor = recordTemplate('entities',{kind:'actor',initial:{location:object(list(doc.entities)[0]).id!},mechanisms:[{code:'core.actor',parameters:{}}],properties:{armor:1}}); list(doc.entities).push(actor); store.save(text(doc.id),doc);
    actor.mechanisms = [{code:'health.recovery',parameters:{days:1,rested:1}}]; assert.throws(() => store.save(text(doc.id),doc),/布尔值/);
  } finally {store.close();}
});
