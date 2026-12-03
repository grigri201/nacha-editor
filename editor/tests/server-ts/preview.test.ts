import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openEditorStore} from '../../server-ts/local.js';
import {ManagedFiles} from '../../server-ts/files.js';
import {recordTemplate} from '../../server-ts/document-edits.js';
import {object} from '../../../packages/contracts/json-data.js';
import {Invalid} from '../../server-ts/document.js';
import {revision} from '../../server-ts/store.js';
import {previewSnapshot,ModulePreviews} from '../../server-ts/preview.js';
import {publicationDocument} from '../fixtures/preview-publication.js';

test('a validated snapshot freezes the saved draft before the editor keeps working',()=>{
  const store=openEditorStore(':memory:');
  try{
    const {doc}=publicationDocument(),files=new ManagedFiles(store,'.');
    const before=revision(doc),snapshot=previewSnapshot(doc,store,files);
    assert.equal(revision(doc),before);
    doc.title='修改后的标题';
    const pkg=JSON.parse(snapshot.module);
    assert.equal(pkg.title,'合成发布');
    assert.equal(pkg.start.actor,'player');
    assert.equal(pkg.rule_id,'rule-coc7');
    assert.equal(pkg.actions[0].key,'inspect');
    assert.equal(JSON.parse(snapshot.catalog).rule_id,pkg.rule_id);
  }finally{store.close();}
});
test('preview omits unconfigured endings and preserves the draft and its diagnostic indices',()=>{
  const store=openEditorStore(':memory:');
  try{
    const {doc,body}=publicationDocument(),files=new ManagedFiles(store,'.');
    const phase=recordTemplate('phases',{name:'第一幕',summary:'概要',body:'场景',exit:{condition:{predicate:'always'}}});
    doc.phases=[phase];object(doc.start).phase=phase.id!;
    const freeze=()=>previewSnapshot(doc,store,files);
    assert.deepEqual(freeze().endings,{skipped:[],playable:0});
    assert.ok(store.validate(doc).issues.some(i=>i.path==='/phases/0/exit'));
    const pending=recordTemplate('endings',{name:'待编写'});
    doc.endings=[pending];
    const before=revision(doc);
    assert.deepEqual(JSON.parse(freeze().module).endings,[]);
    assert.deepEqual(freeze().endings,{skipped:['待编写'],playable:0});
    assert.equal(revision(doc),before);
    assert.ok(store.validate(doc).issues.some(i=>i.path==='/endings/0/conditions'));
    const ready=recordTemplate('endings',{name:'探索完成',conditions:[{group:1,condition:{predicate:'always'}}],description_ref:body.id!,epilogue_ref:body.id!});
    doc.endings=[pending,ready];
    assert.throws(freeze,(error:unknown)=>error instanceof Invalid && error.path==='/endings/1/priority' && error.message.includes('探索完成'));
    ready.priority=7;
    const snapshot=freeze(),endings=JSON.parse(snapshot.module).endings;
    assert.deepEqual(snapshot.endings,{skipped:['待编写'],playable:1});
    assert.equal(endings.length,1);
    assert.equal(endings[0].priority,7);
    assert.equal(endings[0].description,'public');
  }finally{store.close();}
});
test('disposing the workspace while the listener is starting closes it once',async()=>{
  let ready!:()=>void,started!:()=>void,closed=0;
  const entered=new Promise<void>(resolve=>{started=resolve;});
  const held=new Promise<void>(resolve=>{ready=resolve;});
  const previews=new ModulePreviews(async()=>({lanAddresses:()=>[],async startPreview(){
    started();await held;return {url:'fixture',async close(){closed++;}};
  }}));
  const snapshot={endings:{playable:0,skipped:[]},module:'',catalog:'',files:new Map(),scenes:[]};
  const start=previews.start('draft',17832,'fixture',()=>snapshot);
  await entered;
  await assert.rejects(previews.start('draft',17832,'fixture',()=>snapshot));
  previews.dispose();ready();
  await assert.rejects(start,/工作区已关闭/);
  assert.equal(closed,1);
});
