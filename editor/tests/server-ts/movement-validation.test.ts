import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlacement,validatePath,validateSchedule } from '../../server-ts/movement-validation.js';
import { ValidationContext } from '../../server-ts/validation-context.js';
import { recordTemplate } from '../../server-ts/document-edits.js';
import { editDocument } from '../fixtures/edit-document.js';
import { list,object } from '../../../packages/contracts/json-data.js';
test('movement draft validation preserves directed links, duplicate placement rejection and schedule warnings',() => {
  const {doc,source} = editDocument(),from = object(list(doc.entities)[0]),to = recordTemplate('entities',{kind:'location'}); list(doc.entities).push(to);
  const path = recordTemplate('paths',{from:from.id!,to:to.id!,direction:'one'}); doc.paths = [path]; const ctx = new ValidationContext(doc);
  validatePath(ctx,path,'/path'); const placement = {location:from.id!,entity:source.id!},pairs = new Set<string>(); validatePlacement(ctx,placement,'/placement',pairs); assert.throws(() => validatePlacement(ctx,placement,'/placement',pairs),/重复/);
  const schedule = recordTemplate('actor_schedules',{name:'合成行程',actor:source.id!,from:to.id!,to:from.id!,trigger:{kind:'time',at:{day:1,minute_of_day:0}},enabled:true});
  validateSchedule(ctx,schedule,'/schedule',480); assert.ok(ctx.issues.some(i => i.message.includes('早于开局'))); assert.ok(ctx.issues.some(i => i.message.includes('缺少直接通路')));
  object(list(ctx.doc.paths)[0]).direction = 'both'; const before = ctx.issues.length; validateSchedule(ctx,schedule,'/schedule',0); assert.equal(ctx.issues.length,before);
  schedule.trigger = {kind:'time',at:{day:1,minute_of_day:0},event:null}; assert.throws(() => validateSchedule(ctx,schedule,'/schedule',0),/触发字段/);
});

test('信息和行动地点关联按引用种类校验、去重并保留多个地点',()=>{
  const {doc,source}=editDocument(),first=object(list(doc.entities)[0]),second=recordTemplate('entities',{kind:'location'});
  const info=recordTemplate('information'),action=recordTemplate('actions');doc.information=[info];doc.actions=[action];list(doc.entities).push(second);
  const ctx=new ValidationContext(doc),pairs=new Set<string>();
  const placement=recordTemplate('placements',{information:info.id!,location:first.id!});
  assert.equal(placement.entity,undefined);
  validatePlacement(ctx,placement,'/placements/0',pairs);
  validatePlacement(ctx,{...placement,location:second.id!},'/placements/1',pairs);
  assert.ok(ctx.refs.some(r=>r.target===info.id&&r.path.endsWith('/information')));
  assert.throws(()=>validatePlacement(ctx,placement,'/placements/2',pairs),/重复/);
  assert.throws(()=>validatePlacement(ctx,{...placement,entity:source.id!},'/placements/2',pairs));
  assert.throws(()=>validatePlacement(ctx,{...placement,information:source.id!},'/placements/2',pairs));
  const actionPlace=recordTemplate('placements',{action:action.id!,location:first.id!});
  validatePlacement(ctx,actionPlace,'/placements/3',pairs);
  assert.ok(ctx.refs.some(r=>r.target===action.id&&r.path.endsWith('/action')));
  assert.throws(()=>validatePlacement(ctx,{...actionPlace,action:info.id!},'/placements/4',pairs));
  assert.throws(()=>validatePlacement(ctx,{...actionPlace,information:info.id!},'/placements/4',pairs));
});
