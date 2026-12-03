import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openEditorStore} from '../../server-ts/local.js';
import {ManagedFiles} from '../../server-ts/files.js';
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
test('disposing the workspace while the listener is starting closes it once',async()=>{
  let ready!:()=>void,started!:()=>void,closed=0;
  const entered=new Promise<void>(resolve=>{started=resolve;});
  const held=new Promise<void>(resolve=>{ready=resolve;});
  const previews=new ModulePreviews(async()=>({lanAddresses:()=>[],async startPreview(){
    started();await held;return {url:'fixture',async close(){closed++;}};
  }}));
  const snapshot={module:'',catalog:'',files:new Map(),scenes:[]};
  const start=previews.start('draft',17832,'fixture',()=>snapshot);
  await entered;
  await assert.rejects(previews.start('draft',17832,'fixture',()=>snapshot));
  previews.dispose();ready();
  await assert.rejects(start,/工作区已关闭/);
  assert.equal(closed,1);
});
