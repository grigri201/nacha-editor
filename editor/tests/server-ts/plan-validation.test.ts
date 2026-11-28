import test from 'node:test';
import assert from 'node:assert/strict';
import { PlanValidation,draftPlanBytes } from '../../server-ts/plan-validation.js';
import { ValidationContext } from '../../server-ts/validation-context.js';
import { editDocument } from '../fixtures/edit-document.js';
import { effectMetadata } from '../fixtures/effect-metadata.js';
import { JsonFloat } from '../../../packages/contracts/codec.js';
test('draft plan limits use Python ASCII and separator byte semantics',() => {
  assert.equal(draftPlanBytes({text:'中😀,:'}),'{"text": "\\u4e2d\\ud83d\\ude00,:"}'.length);
  assert.equal(draftPlanBytes({number:new JsonFloat(1),list:[true,null]}),'{"number": 1.0, "list": [true, null]}'.length);
  const ctx = new ValidationContext(editDocument().doc),v = new PlanValidation(ctx,effectMetadata);
  v.plan({format_version:1},'/plan'); assert.equal(ctx.issues[0]!.message,'待添加步骤');
  assert.throws(() => v.plan({format_version:1,display:{text:'中'.repeat(22000)}},'/plan'),/128 KiB/);
});
test('draft steps preserve missing branches, check references and unique choices',() => {
  const {doc} = editDocument(),ctx = new ValidationContext(doc),v = new PlanValidation(ctx,effectMetadata);
  v.node({check:{kind:'skill',skill:'synthetic',push:{risk:'r',goal:'g',situation:'s',minutes:1}},branches:{success:{text:''}}},'/node');
  assert.deepEqual(ctx.issues.map(i => i.path),['/node/branches/failure','/node/branches/fumble','/node/branches/push_failure']);
  v.node({check_ref:null},'/reference'); assert.equal(ctx.issues.at(-1)!.path,'/reference/check_ref');
  assert.throws(() => v.node({check_ref:null,branches:{}},'/node'),/不能另存/);
  assert.throws(() => v.node({decision:{choices:[{key:'same'},{key:'same'}]}},'/node'),/重复/);
  assert.throws(() => v.plan({format_version:1,steps:[{key:'same'},{key:'same'}]},'/plan'),/重复/);
});
