import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ValidationContext } from '../../server-ts/validation-context.js';
import { PlanValidation } from '../../server-ts/plan-validation.js';
import { validateDocumentFields } from '../../server-ts/document-validation.js';
import { validateRecord } from '../../server-ts/record-validation.js';
import { newModule } from '../../server-ts/document.js';
import { recordTemplate } from '../../server-ts/document-edits.js';
import { effectMetadata } from '../fixtures/effect-metadata.js';
import { object,type JsonObject } from '../../../packages/contracts/json-data.js';
const run = (doc:JsonObject) => {const ctx = new ValidationContext(doc); return {start:validateDocumentFields(new PlanValidation(ctx,effectMetadata)),ctx};};
test('whole-document scanning rejects unknown nested identities and external managed file links',() => {
  const doc = newModule('合成扫描','','地点'); assert.equal(run(doc).start,480);
  doc.notes = [recordTemplate('notes',{body:randomUUID()})]; assert.throws(() => run(doc),/引用不存在/);
  const file = randomUUID(),asset = recordTemplate('assets',{file_id:file}); doc.assets = [asset]; doc.notes = [recordTemplate('notes',{body:`![图](/api/modules/${doc.id}/files/${file})`})]; assert.ok(run(doc).ctx.refs.some(r => r.target === asset.id));
  doc.notes = [recordTemplate('notes',{body:`/api/modules/${randomUUID()}/files/${file}`})]; assert.throws(() => run(doc),/当前模组/);
});
test('draft configuration validates option types but reports unfinished selections as issues',() => {
  const doc = newModule('合成配置','','地点'); object(doc.start).characters = {presets:[],custom:{}}; const {ctx} = run(doc); assert.equal(ctx.issues.length,2);
  doc.rule_config = {creation:'point_buy',skill_cap:99}; assert.equal(run(doc).ctx.issues.length,1);
  doc.rule_config = {luck_spending:1}; assert.throws(() => run(doc),/布尔值/);
  doc.rule_config = {unknown:true}; assert.throws(() => run(doc),/未知规则选项/);
});
test('configured attribute budget limits draft presets before they are added to character selection',() => {
  const doc = newModule('合成配置','','地点');
  doc.rule_config = {attribute_budget:480};
  const v = new PlanValidation(run(doc).ctx,effectMetadata);
  const attributes = {str:60,con:60,siz:60,dex:60,app:60,int:60,pow:60,edu:60};
  const check = () => validateRecord(v,'investigators',{card:{age:25,attributes}},'/investigators/0',new Set());
  assert.doesNotThrow(check);
  attributes.edu++;
  assert.throws(check,/481.*480/);
  attributes.edu = 55;
  assert.doesNotThrow(check);
});
