import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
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
  return {store,bridge,close() {store.close(); rmSync(root,{recursive:true,force:true});}};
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
