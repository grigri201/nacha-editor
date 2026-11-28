import test from 'node:test';
import assert from 'node:assert/strict';
import { ValidationContext } from '../../server-ts/validation-context.js';
import { validateCheck } from '../../server-ts/check-validation.js';
import { editDocument } from '../fixtures/edit-document.js';
const skills = new Set(['synthetic']);
test('check drafts distinguish incomplete choices and push descriptions from invalid contracts',() => {
  const ctx = new ValidationContext(editDocument().doc);
  validateCheck(ctx,{kind:'skill',push:{risk:'risk'}},'/check',skills);
  assert.deepEqual(ctx.issues.map(i => i.path),['/check/skill','/check/push/goal','/check/push/situation','/check/push/minutes']);
  assert.throws(() => validateCheck(ctx,{kind:'skill',skill:'unknown'},'/check',skills),/未收录/);
  assert.throws(() => validateCheck(ctx,{kind:'skill',skill:'synthetic',bonus:true},'/check',skills),/0–2/);
  assert.throws(() => validateCheck(ctx,{kind:'luck',difficulty:'hard'},'/check',skills),/SAN\/幸运/);
  assert.throws(() => validateCheck(ctx,{kind:'skill',push:{minutes:0}},'/check',skills),/正整数/);
});
test('combined and SAN check drafts retain reference, dice-expression and requirement validation',() => {
  const ctx = new ValidationContext(editDocument().doc);
  validateCheck(ctx,{kind:'combined',values:{first:{skill:'synthetic'},second:{attribute:'dex'}},requirement:'individual'},'/check',skills);
  validateCheck(ctx,{kind:'san',success_loss:'0',failure_loss:'1D6'},'/san',skills); assert.deepEqual(ctx.issues,[]);
  validateCheck(ctx,{kind:'combined'},'/empty',skills); validateCheck(ctx,{kind:'san'},'/incomplete',skills); assert.equal(ctx.issues.length,3);
  assert.throws(() => validateCheck(ctx,{kind:'combined',values:{first:{attribute:'missing'}}},'/check',skills),/未收录/);
  assert.throws(() => validateCheck(ctx,{kind:'san',failure_loss:'no dice'},'/check',skills),/骰式/);
});
