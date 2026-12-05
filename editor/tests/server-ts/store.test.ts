import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Store,revision,APP_ID } from '../../server-ts/store.js';
import { copy } from '../../server-ts/document.js';
import { storeValidator } from '../fixtures/store-validator.js';
import { text,list,object } from '../../../packages/contracts/json-data.js';
import { JsonFloat } from '../../../packages/contracts/codec.js';
test('editor storage preserves revision and rich JSON through SQLite and rejects stale writes',() => {
  const s = new Store(':memory:',storeValidator,() => 12345);
  try {
    const doc = s.create(' 合成文档 ','摘要',' 地点 '),id = text(doc.id),rev = revision(doc);
    assert.equal(revision(s.load(id)),rev); const edited = copy(doc); edited.summary = '新摘要'; object(edited.rule_config).synthetic = [9007199254740993n,new JsonFloat(-0)];
    const saved = s.save(id,edited,rev); assert.equal(saved.saved_at,12345); assert.equal(revision(s.load(id)),saved.revision);
    assert.throws(() => s.save(id,doc,rev),{path:'/revision',status:409}); assert.equal(s.listing()[0]!.summary,'新摘要');
    assert.equal(object(s.load(id).rule_config).synthetic instanceof Array,true);
  } finally {s.close();}
});
test('editor validation failures and deferred-reference failures both roll back all writes',() => {
  const s = new Store(':memory:',storeValidator);
  try {
    const doc = s.create('原文档','','地点'),id = text(doc.id),before = revision(doc),bad = copy(doc); bad.title = 'reject';
    assert.throws(() => s.save(id,bad)); assert.equal(revision(s.load(id)),before);
    bad.title = '暂存后失败'; bad.sources = [{id:'source',target:'missing'}];
    assert.throws(() => s.save(id,bad)); assert.equal(revision(s.load(id)),before);
    assert.throws(() => s.transaction(() => Promise.resolve('not allowed')),/synchronous/); assert.equal(revision(s.load(id)),before);
  } finally {s.close();}
});
test('managed files belong to their module and portrait/page requirements remain enforced',() => {
  const s = new Store(':memory:',storeValidator);
  try {
    const doc = s.create('合成文件','','地点'),other = s.create('其他文档','','地点'),id = text(doc.id);
    s.transaction(c => c.prepare('INSERT INTO files VALUES(?,?,?,?,?,?,?,?)').run(text(other.id),'other-file','x','image/png',1,'hash','[]','ready'));
    doc.assets = [{id:'asset',file_id:'other-file'}]; assert.throws(() => s.save(id,doc),{path:'/assets'});
    s.transaction(c => c.prepare('INSERT INTO files VALUES(?,?,?,?,?,?,?,?)').run(id,'pdf','doc','application/pdf',1,'hash','["one"]','ready'));
    doc.assets = [{id:'asset',file_id:'pdf'}]; object(list(doc.entities)[0]).portrait_asset = 'asset'; assert.throws(() => s.save(id,doc),/头像/);
    delete object(list(doc.entities)[0]).portrait_asset;
    doc.information=[{id:'info',image_asset:'asset'}];assert.throws(()=>s.save(id,doc),/信息配图/);
    doc.information=[];doc.actions=[{id:'action',image_asset:'asset'}];assert.throws(()=>s.save(id,doc),/行动配图/);
    doc.actions=[];doc.sources = [{id:'source',asset:'asset',page:2}]; assert.throws(() => s.save(id,doc),/页数/);
    object(list(doc.sources)[0]).page = 1; s.save(id,doc); assert.deepEqual(s.files(id)[0]!.pages,['one']);
  } finally {s.close();}
});
test('editor database identity/version checks preserve foreign databases and existing editor records',() => {
  const directory = mkdtempSync(join(tmpdir(),'editor-store-'));
  try {
    const path = join(directory,'editor.sqlite'),s = new Store(path,storeValidator),doc = s.create('持久文档','','地点'); s.close();
    const reopened = new Store(path,storeValidator); assert.equal(revision(reopened.load(text(doc.id))),revision(doc)); reopened.close();
    const foreign = join(directory,'foreign.sqlite'),db = new DatabaseSync(foreign); db.exec('CREATE TABLE protected(value TEXT); INSERT INTO protected VALUES (\'keep\')'); db.close();
    assert.throws(() => new Store(foreign,storeValidator),/非 Editor/); const read = new DatabaseSync(foreign); assert.equal(read.prepare('SELECT value FROM protected').get()!.value,'keep'); read.close();
    const future = join(directory,'future.sqlite'),futureDb = new DatabaseSync(future); futureDb.exec(`PRAGMA application_id=${APP_ID}; PRAGMA user_version=2`); futureDb.close(); assert.throws(() => new Store(future,storeValidator),/版本高于/);
  } finally {rmSync(directory,{recursive:true,force:true});}
});
test('store delete removes module, records, refs, and files atomically with revision check',() => {
  const s = new Store(':memory:',storeValidator);
  try {
    const target = s.create('待删除模组','','起始地点'),keep = s.create('保留模组','','其他地点');
    const id = text(target.id),rev = revision(target);
    s.transaction(c => c.prepare('INSERT INTO files VALUES(?,?,?,?,?,?,?,?)').run(id,'file-1','pic.png','image/png',1,'hash','[]','image'));
    assert.throws(() => s.delete(id,'stale-revision'),{path:'/revision',status:409});
    assert.deepEqual(s.delete(id,rev),{id,title:'待删除模组'});
    assert.throws(() => s.load(id),{path:'/id',status:404});
    assert.throws(() => s.delete(id),{path:'/id',status:404});
    assert.deepEqual(s.files(id),[]);
    assert.deepEqual(s.listing().map(m => m.id),[keep.id]);
  } finally {s.close();}
});
