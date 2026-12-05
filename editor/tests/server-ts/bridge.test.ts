import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync,mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EditorBridge } from '../../server-ts/bridge.js';
import { createApp } from '../../server-ts/app.js';
import { openEditorStore } from '../../server-ts/local.js';
import { object,list,text } from '../../../packages/contracts/json-data.js';
function fixture() {
  const store = openEditorStore(':memory:'),root = mkdtempSync(join(tmpdir(),'editor-bridge-')),app = createApp(store,root),origin = 'http://nacha.internal';
  const fetcher:typeof fetch = async (input,init) => app.fetch(new Request(input,init));
  const bridge = new EditorBridge(origin,fetcher);
  return {store,bridge,root,close() {store.close(); rmSync(root,{recursive:true,force:true});}};
}
test('Native editing bridge applies atomic edits with bounded undo/redo and refuses external changes',async () => {
  const f = fixture(); try {
    const doc = object(await f.bridge.request('POST','/modules',{json:{title:'合成桥接',location:'地点'}})),id = text(doc.id),snapshot = await f.bridge.read(id);
    const edited = await f.bridge.edit(id,text(snapshot.revision),[{op:'set_module',fields:{summary:'修改'}}]); assert.equal(edited.module_id,id);
    const undone = await f.bridge.restore(id,text(edited.revision)); assert.equal(object((await f.bridge.read(id)).document).summary,'');
    const redone = await f.bridge.restore(id,text(undone.revision),true); assert.equal(object((await f.bridge.read(id)).document).summary,'修改');
    const external = f.store.load(id); external.summary = '其他客户端'; const saved = f.store.save(id,external);
    await assert.rejects(() => f.bridge.restore(id,saved.revision),/其他客户端/); assert.equal(f.store.load(id).summary,'其他客户端');
    await assert.rejects(() => f.bridge.edit(id,text(redone.revision),[{op:'set_module',fields:{summary:'stale'}}]),/409/);
  } finally {f.close();}
});
test('Native editing bridge serializes concurrent writes and preserves history after a rejected edit',async () => {
  const f = fixture(); try {
    const doc = object(await f.bridge.request('POST','/modules',{json:{title:'并发',location:'地点'}})),id = text(doc.id),rev = text((await f.bridge.read(id)).revision);
    const results = await Promise.allSettled([f.bridge.edit(id,rev,[{op:'set_module',fields:{summary:'first'}}]),f.bridge.edit(id,rev,[{op:'set_module',fields:{summary:'second'}}])]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length,1); assert.equal(Array.from(f.bridge.history.values())[0]!.past.length,1);
    let current = text((await f.bridge.read(id)).revision);
    for (let i=0;i<23;i++) current = text((await f.bridge.edit(id,current,[{op:'set_module',fields:{summary:'edit '+i}}])).revision);
    assert.equal(Array.from(f.bridge.history.values())[0]!.past.length,20);
  } finally {f.close();}
});
test('旧稿的地点真相可在编辑器存储上撤销和重做，旧客户端省略标记时保留分类',async()=>{
  const f=fixture();
  try {
    const doc=f.store.create('合成真相','','合成地点'),id=text(doc.id),place=object(list(doc.entities)[0]);
    const snapshot=await f.bridge.read(id);
    const edit=await f.bridge.edit(id,text(snapshot.revision),[{op:'patch_record',collection:'entities',id:text(place.id),fields:{description_is_truth:true}}]);
    const role=()=>object(list(f.store.load(id).entities)[0]).description_is_truth;
    assert.equal(role(),true);
    const undone=await f.bridge.restore(id,text(edit.revision));assert.equal(role(),false);
    await f.bridge.restore(id,text(undone.revision),true);assert.equal(role(),true);
    const older=f.store.load(id);delete object(list(older.entities)[0]).description_is_truth;f.store.save(id,older);
    assert.equal(role(),true);
  } finally {f.close();}
});
test('bridge deleteModule verifies exact title and revision, cleans disk files and history, and replace guards deletions',async()=>{
  const f=fixture();
  try {
    const doc=f.store.create('待删桥接模组','','起始地点'),id=text(doc.id);
    const snapshot=await f.bridge.read(id),rev=text(snapshot.revision);
    const added=await f.bridge.edit(id,rev,[{op:'put_record',collection:'notes',record:{id:'11111111-1111-4111-8111-111111111111',name:'笔记',body:'内容'}}]);
    const withoutNote=f.store.load(id);
    withoutNote.notes=[];
    await assert.rejects(()=>f.bridge.replace(id,text(added.revision),withoutNote,false),/手动确认/);
    const replaced=await f.bridge.replace(id,text(added.revision),withoutNote,true);
    assert.equal(list(f.store.load(id).notes).length,0);
    const upload=await f.bridge.raw('POST','/modules/'+id+'/images',{headers:{'x-file-name':'pixel.png'},content:new Uint8Array([137,80,78,71,13,10,26,10,0])});
    assert.equal(upload.status,200);
    const moduleDir=join(f.root,'editor-'+id);
    assert.equal(existsSync(moduleDir),true);
    await assert.rejects(()=>f.bridge.deleteModule(id,text(added.revision),'待删桥接模组'),/409/);
    await assert.rejects(()=>f.bridge.deleteModule(id,text(replaced.revision),'待删桥接'),/名称不匹配/);
    const deleted=await f.bridge.deleteModule(id,text(replaced.revision),'待删桥接模组');
    assert.equal(deleted.deleted,true);
    assert.equal(deleted.module_id,id);
    assert.equal(existsSync(moduleDir),false);
    assert.equal(f.bridge.history.size,0);
    await assert.rejects(()=>f.bridge.read(id),/404/);
  } finally {f.close();}
});
