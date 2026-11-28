import test from 'node:test';
import assert from 'node:assert/strict';
import { ValidationContext } from '../../server-ts/validation-context.js';
import { copy } from '../../server-ts/document.js';
import { recordTemplate } from '../../server-ts/document-edits.js';
import { editDocument } from '../fixtures/edit-document.js';
import { object,list,text } from '../../../packages/contracts/json-data.js';
test('draft index preserves identities and rejects cross-collection moves and duplicate IDs',() => {
  const {doc,source} = editDocument(); new ValidationContext(doc);
  const renamed = copy(doc); object(list(renamed.entities)[1]).name = '新名称'; new ValidationContext(renamed,doc);
  object(list(renamed.entities)[1]).key = 'new_key'; assert.throws(() => new ValidationContext(renamed,doc),/既有身份/);
  const moved = copy(doc); moved.entities = list(moved.entities).filter(r => object(r).id !== source.id); list(moved.notes).push(source); assert.throws(() => new ValidationContext(moved,doc),/变更业务集合/);
  const repeated = copy(doc); list(repeated.entities).push(source); assert.throws(() => new ValidationContext(repeated),/ID 重复/);
});
test('incomplete time and references become issues while invalid references reject saves',() => {
  const {doc,source} = editDocument(),ctx = new ValidationContext(doc);
  assert.equal(ctx.moduleTime({day:2},'/start/time'),null); ctx.ref(null,'/missing',new Set(['entities']),undefined,true); assert.equal(ctx.issues.length,2);
  assert.equal(ctx.moduleTime({day:2,minute_of_day:1},'/time'),1441);
  assert.throws(() => ctx.moduleTime({day:true,minute_of_day:0},'/time'),/天数/);
  assert.throws(() => ctx.ref('unknown','/ref'),/不存在/);
  assert.throws(() => ctx.ref(source.id,'/ref',new Set(['texts'])),/引用类型/);
  ctx.actor(source.id,'/actor'); assert.equal(ctx.refs.at(-1)?.target,source.id);
});
test('draft conditions retain incomplete issues, nested references and declared state values',() => {
  const {doc,source} = editDocument(); source.states = [{key:'ready',values:[true,false]}]; const ctx = new ValidationContext(doc);
  ctx.condition(null,'/condition'); ctx.condition({predicate:'at'},'/at'); assert.ok(ctx.issues.some(i => i.path === '/at/location'));
  ctx.condition({predicate:'all',items:[{predicate:'state',entity:source.id!,key:'ready',value:true},{predicate:'actor_status',actor:source.id!,key:'death_state',value:'alive'}]},'/condition');
  assert.throws(() => ctx.condition({predicate:'state',entity:source.id!,key:'ready',value:'invalid'},'/condition'),/状态键或值/);
  assert.throws(() => ctx.condition({predicate:'actor_status',key:'death_state',value:'invalid'},'/condition'),/健康状态/);
  assert.throws(() => ctx.condition({predicate:'at',location:source.id!},'/condition'),/对象类型/);
});
test('text variables resolve both stable information keys and IDs, with Unicode limits by code point',() => {
  const {doc} = editDocument(),information = recordTemplate('information',{key:'clue'}); doc.information = [information]; doc.title = '😀'.repeat(8000);
  const ctx = new ValidationContext(doc); ctx.text('{{content:clue}} {{content:'+text(information.id)+'}}','/body'); assert.equal(ctx.refs.length,2);
  assert.throws(() => ctx.text('{{content:missing}}','/body'),/引用不存在/);
  doc.title += '😀'; assert.throws(() => new ValidationContext(doc),/8000/);
});
