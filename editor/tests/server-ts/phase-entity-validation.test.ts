import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePhase,validatePhaseAssociations } from '../../server-ts/phase-validation.js';
import { validateEntity } from '../../server-ts/entity-validation.js';
import { ValidationContext } from '../../server-ts/validation-context.js';
import { PlanValidation } from '../../server-ts/plan-validation.js';
import { recordTemplate } from '../../server-ts/document-edits.js';
import { editDocument } from '../fixtures/edit-document.js';
import { effectMetadata } from '../fixtures/effect-metadata.js';
import { object,list } from '../../../packages/contracts/json-data.js';
const catalog = {spells:[{key:'synthetic-spell'}],equipment:[{key:'synthetic-equipment'}],vehicles:[]};
test('phase drafts preserve explicit blank overrides and reject inherited bodies or duplicate scopes',() => {
  const {doc} = editDocument(),phase = recordTemplate('phases'); doc.phases = [phase];
  const ctx = new ValidationContext(doc),location = object(list(doc.entities)[0]);
  location.phase_descriptions = [{phase:phase.id!,mode:'override',description:''}]; validatePhaseAssociations(ctx,'entities',location,'/location');
  object(list(location.phase_descriptions)[0]).mode = 'inherit'; assert.throws(() => validatePhaseAssociations(ctx,'entities',location,'/location'),/不能另存正文/);
  location.phase_descriptions = []; location.phase_scope = {mode:'selected',phase_ids:[]}; validatePhaseAssociations(ctx,'entities',location,'/location'); assert.equal(ctx.issues.at(-1)!.message,'待选择关联阶段');
  location.phase_scope = {mode:'selected',phase_ids:[phase.id!,phase.id!]}; assert.throws(() => validatePhaseAssociations(ctx,'entities',location,'/location'),/不重复/);
});
test('phase exit and interlude configuration keep missing settings separate from invalid values',() => {
  const {doc} = editDocument(),phase = recordTemplate('phases'); doc.phases = [phase]; const ctx = new ValidationContext(doc);
  const metadata = {...effectMetadata,effects:{...effectMetadata.effects,time:[{name:'minutes',required:true}]}}; const v = new PlanValidation(ctx,metadata);
  validatePhase(v,phase,'/phase'); assert.ok(ctx.issues.some(i => i.path === '/phase/exit'));
  phase.type = 'interlude'; phase.interlude = {elapsed:{minutes:525600},effects:[]}; phase.exit = {condition:{predicate:'always'},blocked:'{{actor_name}}'}; validatePhase(v,phase,'/phase');
  phase.interlude = {elapsed:{minutes:525601}}; assert.throws(() => validatePhase(v,phase,'/phase'),/525600/);
  phase.interlude = null; phase.body_ref = null; assert.throws(() => validatePhase(v,phase,'/phase'),/只能保留一种/);
});
test('entity drafts validate health, initial state transitions, numeric boundaries and catalog bindings',() => {
  const {doc,source} = editDocument(),ctx = new ValidationContext(doc),v = new PlanValidation(ctx,effectMetadata),edges = new Map<string,string>();
  source.initial = {attributes:{app:null,edu:null},human:false,skills:{synthetic:10000},states:{ready:true},quantity:1}; source.states = [{key:'ready',values:[true,false],transitions:[[true,false]]}];
  validateEntity(v,source,'/actor',edges,catalog);
  object(source.initial).human = true; assert.throws(() => validateEntity(v,source,'/actor',edges,catalog),/NPC 属性/); object(source.initial).human = false;
  object(source.initial).states = {ready:'unknown'}; assert.throws(() => validateEntity(v,source,'/actor',edges,catalog),/已声明状态/); object(source.initial).states = {ready:true};
  source.properties = {armor:1}; validateEntity(v,source,'/actor',edges,catalog); assert.ok(ctx.issues.some(i => i.message.includes('core.actor')));
  source.equipment = 'missing'; assert.throws(() => validateEntity(v,source,'/actor',edges,catalog),/目录绑定/);
  source.equipment = 'synthetic-equipment'; object(source.initial).known_spells = [{spell_id:'synthetic-spell',mastery_state:'mastered'}]; validateEntity(v,source,'/actor',edges,catalog);
});
