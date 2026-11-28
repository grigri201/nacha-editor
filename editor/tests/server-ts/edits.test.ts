import test from 'node:test';
import assert from 'node:assert/strict';
import { compatibleDocument,copy } from '../../server-ts/document.js';
import { applyEdits,recordTemplate } from '../../server-ts/document-edits.js';
import { editDocument } from '../fixtures/edit-document.js';
import { object,list,text } from '../../../packages/contracts/json-data.js';
test('editor compatibility inherits omitted fields by identity while preserving explicit clears',() => {
  const {doc,source} = editDocument(); source.portrait_asset = 'portrait'; source.phase_scope = {mode:'selected',phases:['phase']};
  const phase = recordTemplate('phases',{body_ref:'shared'}); doc.phases = [phase]; doc.rule_catalog = {revision:'frozen'};
  const changed = copy(doc),actor = object(list(changed.entities)[1]); delete actor.phase_scope; delete actor.portrait_asset; delete changed.rule_catalog; delete object(list(changed.phases)[0]).body_ref;
  const merged = compatibleDocument(changed,doc);
  assert.deepEqual(object(list(merged.entities)[1]).phase_scope,source.phase_scope);
  assert.equal(object(list(merged.entities)[1]).portrait_asset,'portrait'); assert.equal(object(list(merged.phases)[0]).body_ref,'shared');
  actor.phase_scope = {mode:'all'}; actor.portrait_asset = null; changed.phases = [];
  const cleared = compatibleDocument(changed,doc); assert.deepEqual(cleared.phases,[]); assert.equal(object(list(cleared.entities)[1]).portrait_asset,null); assert.deepEqual(object(list(cleared.entities)[1]).phase_scope,{mode:'all'});
});
test('editor patches replace nested fields; failed batches never mutate input',() => {
  const {doc,source} = editDocument(),before = copy(doc);
  const edited = applyEdits(doc,[{op:'patch_record',collection:'entities',id:text(source.id),fields:{initial:{luck:25}},unset:['fallback']}]).document;
  assert.deepEqual(object(list(edited.entities)[1]).initial,{luck:25}); assert.ok(!('fallback' in object(list(edited.entities)[1]))); assert.deepEqual(doc,before);
  assert.throws(() => applyEdits(doc,[{op:'set_module',fields:{title:'modified'}},{op:'patch_record',collection:'entities',id:text(source.id),unset:['id']}])); assert.deepEqual(doc,before);
  assert.throws(() => applyEdits(doc,[{op:'reorder_records',collection:'entities',ids:[text(source.id),text(source.id),text(source.id)]}]));
});
test('dialogue copies remap answer checks and internal links without touching source',() => {
  const {doc,source,target,answer,keyword} = editDocument();
  const result = applyEdits(doc,[{op:'copy_dialogue',source_actor:text(source.id),target_actor:text(target.id)}]);
  const addedAnswer = list(result.document.answers).map(object).find(r => r.actor === target.id)!;
  assert.equal(addedAnswer.id,result.created[text(answer.id)]); assert.equal(list(result.document.checks).length,2);
  assert.equal(object(object(list(result.document.checks)[1]).source).answer,addedAnswer.id);
  const link = object(list(result.document.dialogue_links)[1]); assert.equal(link.answer,addedAnswer.id); assert.equal(link.keyword,result.created[text(keyword.id)]);
  assert.equal(object(list(result.document.entities)[2]).fallback,'无回答'); assert.equal(list(doc.answers).length,1);
});
test('opening migration, path splitting and templates retain authoring contracts',() => {
  const {doc} = editDocument(); doc.opening = '序幕正文'; const original = object(list(doc.paths)[0]);
  const result = applyEdits(doc,[{op:'migrate_opening'},{op:'split_path',id:text(original.id)}]);
  assert.equal(result.document.opening,''); assert.equal(object(result.document.start).phase,result.created.opening_phase);
  assert.equal(object(list(result.document.phases)[0]).body,'序幕正文'); assert.equal(list(result.document.paths).length,2); assert.equal(object(list(result.document.paths)[0]).direction,'one'); assert.equal(original.direction,'both');
  const cue = recordTemplate('storyboard_cues',{kind:'location'}); assert.ok(!('text' in cue)); assert.equal(cue.location,null);
  const schedule = recordTemplate('actor_schedules',{actor:'actor'}); assert.equal(list(object(schedule.conditions).items).length,3);
});
