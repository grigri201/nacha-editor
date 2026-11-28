import test from 'node:test';
import assert from 'node:assert/strict';
import { documentValidator } from '../../server-ts/model.js';
import { Store,revision } from '../../server-ts/store.js';
import { newModule,copy } from '../../server-ts/document.js';
import { recordTemplate } from '../../server-ts/document-edits.js';
import { authoringCatalog } from '../fixtures/authoring-catalog.js';
import { object,list,text } from '../../../packages/contracts/json-data.js';
const validate = documentValidator(() => authoringCatalog);
test('complete draft validator composes with SQLite and rejects invalid changes atomically',() => {
  const s = new Store(':memory:',validate);
  try {
    const doc = s.create('完整校验','','地点'),id = text(doc.id),before = revision(doc),actor = recordTemplate('entities',{kind:'actor',initial:{location:object(list(doc.entities)[0]).id!}});
    list(doc.entities).push(actor); const saved = s.save(id,doc,before); assert.equal(revision(s.load(id)),saved.revision);
    const bad = copy(doc); object(list(bad.entities)[1]).kind = 'item'; assert.throws(() => s.save(id,bad,saved.revision),/既有身份/); assert.equal(revision(s.load(id)),saved.revision);
    const container = recordTemplate('entities',{kind:'container',initial:{holder:actor.id!}}); list(doc.entities).push(container); object(object(list(doc.entities)[1]).initial).holder = container.id!;
    assert.throws(() => s.save(id,doc,saved.revision),/循环/); assert.equal(revision(s.load(id)),saved.revision);
  } finally {s.close();}
});
test('complete validator enforces dialogue ownership, check origins and answer-body consistency',() => {
  const doc = newModule('关联校验','','地点'),actor = recordTemplate('entities',{kind:'actor'}),other = recordTemplate('entities',{kind:'actor'}); list(doc.entities).push(actor,other);
  const keyword = recordTemplate('keywords',{actor:actor.id!}),answer = recordTemplate('answers',{actor:other.id!,body:'原回答'}); doc.keywords = [keyword]; doc.answers = [answer]; doc.dialogue_links = [recordTemplate('dialogue_links',{keyword:keyword.id!,answer:answer.id!})];
  assert.throws(() => validate(doc),/不能跨对象/); answer.actor = actor.id!;
  const check = recordTemplate('checks',{source:{type:'answer',answer:answer.id!},trigger:'answer',node:{key:'check',check:{kind:'skill',skill:'synthetic'},branches:{success:{text:'不同正文'},failure:{},fumble:{}}}}); doc.checks = [check];
  assert.ok(validate(doc).issues.some(i => i.path === '/checks/0/node/branches/success'));
  check.trigger = 'observe'; assert.throws(() => validate(doc),/不符合来源/);
});
test('final validation rejects duplicate priorities and reports inconsistent phase order',() => {
  const doc = newModule('阶段校验','','地点'),phase = recordTemplate('phases',{exit:{condition:{predicate:'phase',phase:null,status:'completed'}}}); object(object(phase.exit).condition).phase = phase.id!; doc.phases = [phase]; object(doc.start).phase = phase.id!;
  assert.ok(validate(doc).issues.some(i => i.message.includes('阶段顺序矛盾')));
  doc.endings = [recordTemplate('endings',{priority:1}),recordTemplate('endings',{priority:1})]; assert.throws(() => validate(doc),/互不重复/);
});
