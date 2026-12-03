import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openEditorStore} from '../../server-ts/local.js';
import {ManagedFiles} from '../../server-ts/files.js';
import {recordTemplate} from '../../server-ts/document-edits.js';
import {list,object} from '../../../packages/contracts/json-data.js';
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
    assert.ok(freeze().notes.some(note=>note.includes('/endings/1/priority') && note.includes('探索完成')));
    assert.equal(ready.priority,undefined);
    ready.priority=7;
    const snapshot=freeze(),endings=JSON.parse(snapshot.module).endings;
    assert.deepEqual(snapshot.endings,{skipped:['待编写'],playable:1});
    assert.equal(endings.length,1);
    assert.equal(endings[0].priority,7);
    assert.equal(endings[0].description,'public');
  }finally{store.close();}
});
test('preview supplies missing exits and defers unplaced holders with their contents on the snapshot only',()=>{
  const store=openEditorStore(':memory:');
  try{
    const {doc,actor}=publicationDocument();
    object(actor.initial).attributes={str:65};
    const phase=recordTemplate('phases',{summary:'概要',body:'正文'});
    doc.phases=[phase];object(doc.start).phase=phase.id!;
    const box=recordTemplate('entities',{kind:'container',key:'box'});
    const bag=recordTemplate('entities',{kind:'container',key:'bag',initial:{holder:box.id!}});
    const item=recordTemplate('entities',{key:'item',initial:{holder:bag.id!,quantity:2}});
    list(doc.entities).push(box,bag,item);
    const before=revision(doc),snapshot=previewSnapshot(doc,store,new ManagedFiles(store,'.'));
    const pkg=JSON.parse(snapshot.module);
    assert.deepEqual(snapshot.adjustments,{manualExits:1,unplaced:1,dependents:2,placeholderActors:1});
    const actorStats=pkg.entities.find((e:{kind:string})=>e.kind==='actor').initial.attributes;
    assert.deepEqual(actorStats,{str:65,con:50,siz:50,dex:50,app:50,int:50,pow:50,edu:50});
    assert.deepEqual(pkg.phases[0].exit,{condition:{predicate:'always'}});
    assert.deepEqual(pkg.entities.slice(-3).map((r:{initial:unknown})=>r.initial),[
      {spawn:false},{holder:'box',spawn:false},{holder:'bag',quantity:2,spawn:false}
    ]);
    assert.equal(revision(doc),before);
    assert.ok(store.validate(doc).issues.some(i=>i.code==='INITIAL_PLACEMENT_REQUIRED'));
  }finally{store.close();}
});
test('disposing the workspace while the listener is starting closes it once',async()=>{
  let ready!:()=>void,started!:()=>void,closed=0;
  const entered=new Promise<void>(resolve=>{started=resolve;});
  const held=new Promise<void>(resolve=>{ready=resolve;});
  const previews=new ModulePreviews(async()=>({lanAddresses:()=>[],async startPreview(){
    started();await held;return {url:'fixture',async close(){closed++;}};
  }}));
  const snapshot={repairIssues:[],notes:[],basicMode:false,adjustments:{manualExits:0,unplaced:0},endings:{playable:0,skipped:[]},module:'',catalog:'',files:new Map(),scenes:[]};
  const start=previews.start('draft',17832,'fixture',()=>snapshot);
  await entered;
  await assert.rejects(previews.start('draft',17832,'fixture',()=>snapshot));
  previews.dispose();ready();
  await assert.rejects(start,/工作区已关闭/);
  assert.equal(closed,1);
});

test('missing start and invalid references are isolated from independent draft content',()=>{
  const store=openEditorStore(':memory:');
  try{
    const {doc}=publicationDocument();delete object(doc.start).actor;
    list(doc.actions).push(recordTemplate('actions',{name:'错误引用',subject:'00000000-0000-4000-8000-000000000001'}));
    const before=revision(doc),snapshot=previewSnapshot(doc,store,new ManagedFiles(store,'.')),pkg=JSON.parse(snapshot.module);
    assert.equal(revision(doc),before);
    assert.ok(pkg.entities.some((entity:{key:string})=>entity.key===pkg.start.actor));
    assert.deepEqual(pkg.actions.map((r:{key:string})=>r.key),['inspect']);
    assert.ok(snapshot.notes.some(note=>note.includes('错误引用')));
  }finally{store.close();}
});

test('a structurally unusable draft retains only its public opening in the basic game',()=>{
  const store=openEditorStore(':memory:');
  try{
    const {doc}=publicationDocument();doc.rule_id='invalid';doc.opening='公开开场';
    doc.start={actor:'7a223e5e-3de0-4881-83f4-a2a1a0f04ac2',location:'5791bfca-922a-4adc-bee0-5ac1d6e1c8f9'};
    const snapshot=previewSnapshot(doc,store,new ManagedFiles(store,'.'));
    assert.equal(snapshot.basicMode,true);
    for(const issue of [{path:'/',code:'MODULE_FORMAT'},{path:'/start/actor',code:'DRAFT_REFERENCE'},{path:'/start/location',code:'DRAFT_REFERENCE'}])
      assert.ok(snapshot.repairIssues.some(({path,code})=>path===issue.path && code===issue.code));
    assert.ok(snapshot.notes.some(note=>note.includes('基础试玩')));
    assert.equal(JSON.parse(snapshot.module).opening,doc.opening);
    assert.ok(!snapshot.module.includes('作者真相'));
  }finally{store.close();}
});
