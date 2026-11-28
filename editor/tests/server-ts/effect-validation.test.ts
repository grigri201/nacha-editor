import test from 'node:test';
import assert from 'node:assert/strict';
import { EffectValidation } from '../../server-ts/effect-validation.js';
import { ValidationContext } from '../../server-ts/validation-context.js';
import { editDocument } from '../fixtures/edit-document.js';
import { effectMetadata } from '../fixtures/effect-metadata.js';
test('typed mechanism metadata validates draft parameters, nested effects and entity references',() => {
  const {doc,source} = editDocument(),ctx = new ValidationContext(doc),validator = new EffectValidation(ctx,effectMetadata);
  validator.effects([{op:'mechanism',args:{code:'synthetic.operation',parameters:{actor:source.id,enabled:true,bonus:2,skill:'synthetic',effects:[{op:'mechanism',args:{code:'synthetic.operation'}}]}}}],'/effects');
  assert.equal(ctx.refs[0]!.target,source.id); assert.ok(ctx.issues.some(i => i.path.endsWith('/parameters/actor')));
  assert.throws(() => validator.effects([{op:'mechanism',args:{code:'synthetic.operation',parameters:{actor:'missing'}}}],'/effects'),/不存在/);
  assert.throws(() => validator.effects([{op:'mechanism',args:{code:'unknown'}}],'/effects'),/未注册/);
  for (const parameters of [{enabled:1},{bonus:3},{unknown:true},{skill:'unknown'}]) assert.throws(() => validator.effects([{op:'mechanism',args:{code:'synthetic.operation',parameters}}],'/effects'));
});
