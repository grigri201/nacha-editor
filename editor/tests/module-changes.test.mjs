import {test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {aria,button,click,field,input,q,render,seek,storage,tick} from './fixtures/storyboard-panel.tsx';
import {nativeEditor} from './fixtures/native-editor.mjs';
import {moduleCreationFixture} from './fixtures/module-creation.ts';
import {installModuleStreams} from './fixtures/module-change-stream.ts';
import {deferred} from './fixtures/workspace.ts';
const {default:App}=await import('../src/App.tsx');

async function editorPanel(t) {
 const editor=await nativeEditor(t);
 const stream=installModuleStreams(t);
 const requests={reads:0,writes:0};
 t.mock.method(globalThis,'fetch',(input,init)=>{
  const path=input.replace('/solo-trpg-storyboard','');
  if(/^\/api\/modules\/[^/?]+$/.test(path)){if(init?.method==='PUT')requests.writes++;else requests.reads++;}
  return editor.fetchEditor('http://nacha.internal'+path,init);
 });
 window.history.replaceState(null,'','/solo-trpg-storyboard/panel.html');
 t.after(async()=>{await render(null);window.history.replaceState(null,'','/solo-trpg-storyboard/panel.html');});
 return {...editor,stream,requests};
}

test('聊天保存后目录和当前故事板自动同步，保留游标、未提交的输入并在重连时补齐修改',{timeout:10000},async t=>{
  const {call,error,stream,requests}=await editorPanel(t);
  await render(React.createElement(App));
  await act(async()=>{await stream(null).deliver();});
  const created=await call('editor_create_module',moduleCreationFixture);
  const id=String(created.document.id);
  await act(async()=>{await stream(null).deliver();});
  await click(aria('打开模组 '+moduleCreationFixture.title));
  const board=stream(id);
  const receive=async revision=>act(async()=>{assert.equal(await stream(id).deliver(),revision);});
  await receive(created.revision);
  const {view}=await call('editor_read_storyboard_view',{module_id:id});
  const phase=await call('editor_edit_storyboard',{view,action:'phase',text:'合成同步幕'});
  const before=requests.reads;
  await receive(phase.revision);
  assert.equal(requests.reads,before+1);
  assert.match(q('.sb-phase.active button').textContent,/合成同步幕$/);
  await seek(17);
  const originalCanvas=q('.sb-world');

  // An edit to a different draft and a rejected write must enqueue no frame on this stream.
  await call('editor_create_module',{...moduleCreationFixture,title:'另一份合成草稿'});
  const rename=(title,revision)=>call('editor_apply_changes',{module_id:id,expected_revision:revision,operations:[{op:'set_module',fields:{title}}]});
  await error('editor_apply_changes',{module_id:id,expected_revision:created.revision,operations:[]},/409/);
  const renamed=await rename('聊天改名',phase.revision);
  await receive(renamed.revision);
  assert.equal(q('.editor-chrome h1').textContent,'聊天改名');
  assert.equal(q('.sb-world'),originalCanvas);
  assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'17');

  await click(storage('actor'));await click(button('新增角色'));await input(field('名称'),'尚未提交的输入');
  const undone=await call('editor_undo',{module_id:id,expected_revision:renamed.revision});
  await receive(undone.revision);
  assert.equal(field('名称').value,'尚未提交的输入');
  assert.match(q('.buffer-warning').textContent,/会自动同步/);
  await click(button('取消'));await tick();
  assert.equal(q('.editor-chrome h1').textContent,moduleCreationFixture.title);
  const redone=await call('editor_redo',{module_id:id,expected_revision:undone.revision});
  // Drop the queued redo event. The reconnect handshake must catch up by itself.
  board.disconnect();
  await t.waitFor(()=>assert.notEqual(stream(id),board),{timeout:4500,interval:30});
  await receive(redone.revision);
  assert.equal(q('.editor-chrome h1').textContent,'聊天改名');
  assert.equal(requests.writes,0);
});

test('并发保存会合并不同字段，同字段冲突保留输入和已提交的草稿',{timeout:10000},async t=>{
  const {call,stream,requests}=await editorPanel(t);
  const created=await call('editor_create_module',moduleCreationFixture),id=created.document.id;
  const {view}=await call('editor_read_storyboard_view',{module_id:id});
  const phase=await call('editor_edit_storyboard',{view,action:'phase',text:'合成幕'});
  window.history.replaceState(null,'','#/modules/'+id+'/storyboard');
  await render(React.createElement(App));
  const receive=async revision=>act(async()=>{assert.equal(await stream(id).deliver(),revision);});
  await receive(phase.revision);
  await click(q('.sb-phase.active button'));
  await input(field('幕名称'),'本地幕名');
  const renamed=await call('editor_apply_changes',{module_id:id,expected_revision:phase.revision,
    operations:[{op:'set_module',fields:{title:'聊天模组名'}}]});
  await receive(renamed.revision);
  await act(()=>t.waitFor(async()=>assert.equal((await call('editor_read_module',{module_id:id})).document.phases[0].name,'本地幕名'),{timeout:3500,interval:25}));
  assert.equal(q('.editor-chrome h1').textContent,'聊天模组名');
  const merged=await call('editor_read_module',{module_id:id});
  await receive(merged.revision);
  assert.equal(aria('撤销（⌘/Ctrl+Z）').disabled,false);

  await input(field('幕名称'),'本地未保存的名称');
  const conflicting=await call('editor_apply_changes',{module_id:id,expected_revision:merged.revision,
    operations:[{op:'patch_record',collection:'phases',id:merged.document.phases[0].id,fields:{name:'聊天幕名'}}]});
  const before=requests.reads;
  await receive(conflicting.revision);
  await act(()=>t.waitFor(()=>assert.ok(requests.reads>before),{timeout:3500,interval:25}));
  assert.match(q('.save-error').textContent,/同一字段/);
  assert.equal(field('幕名称').value,'本地未保存的名称');
  assert.equal((await call('editor_read_module',{module_id:id})).document.phases[0].name,'聊天幕名');
});

test('连续修改时，较慢的旧回包不能覆盖最新故事板',{timeout:5000},async t=>{
  const {call,stream}=await editorPanel(t);
  const created=await call('editor_create_module',moduleCreationFixture),id=created.document.id;
  window.history.replaceState(null,'','#/modules/'+id+'/storyboard');
  await render(React.createElement(App));
  const board=stream(id);
  await act(async()=>{await board.deliver();});
  const pending=deferred(),release=deferred(),fetchPanel=globalThis.fetch;
  let hold=true;
  t.mock.method(globalThis,'fetch',async(path,init)=>{
    const result=await fetchPanel(path,init);
    if(hold&&path.endsWith('/modules/'+id)){hold=false;pending.resolve();await release.promise;}
    return result;
  });
  const rename=(title,expected_revision)=>call('editor_apply_changes',{module_id:id,expected_revision,operations:[{op:'set_module',fields:{title}}]});
  const first=await rename('较早的修改',created.revision);
  await act(async()=>{await board.deliver();await pending.promise;});
  const latest=await rename('最新的修改',first.revision);
  await act(async()=>{assert.equal(await board.deliver(),latest.revision);});
  assert.equal(q('.editor-chrome h1').textContent,'最新的修改');
  await act(async()=>release.resolve());
  assert.equal(q('.editor-chrome h1').textContent,'最新的修改');
});

test('通过工具删除当前已打开的模组后，故事板收到通知并返回模组目录',{timeout:5000},async t=>{
  const {call,stream}=await editorPanel(t);
  const created=await call('editor_create_module',moduleCreationFixture),id=created.document.id;
  window.history.replaceState(null,'','#/modules/'+id+'/storyboard');
  await render(React.createElement(App));
  await act(async()=>{assert.equal(await stream(id).deliver(),created.revision);});
  assert.equal(q('.editor-chrome h1').textContent,moduleCreationFixture.title);
  await call('editor_delete_module',{module_id:id,expected_revision:created.revision,confirm_title:moduleCreationFixture.title,user_confirmed:true});
  await act(async()=>{assert.equal(await stream(id).deliver(),'deleted');});
  assert.ok(q('.module-home'));
  assert.match(q('.toast').textContent??'',new RegExp(moduleCreationFixture.title+'.*已被删除'));
});

test('module-changes SSE 发送保活心跳，且客户端断开后不影响后续保存广播',{timeout:5000},async()=>{
  const {Store}=await import('../server-ts/store.ts');
  const {documentValidator}=await import('../server-ts/model.ts');
  const {authoringCatalog}=await import('../server-ts/catalog.ts');
  const {createApp}=await import('../server-ts/app.ts');
  const {mkdtempSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const dir=mkdtempSync(join(tmpdir(),'nacha-sse-'));
  const store=new Store(':memory:',documentValidator(authoringCatalog));
  const stop=new AbortController();
  try{
    const app=createApp(store,dir,{shutdown:stop.signal,sseHeartbeatMs:25});
    const abort=new AbortController();
    const res=await app.fetch(new Request('http://nacha.internal/api/module-changes',{signal:abort.signal}));
    assert.equal(res.status,200);
    assert.equal(res.headers.get('content-type'),'text/event-stream');
    const reader=res.body.getReader();
    const first=new TextDecoder().decode((await reader.read()).value);
    assert.equal(first,'data: list\n\n');
    const keepalive=new TextDecoder().decode((await reader.read()).value);
    assert.equal(keepalive,': keepalive\n\n');
    abort.abort();
    assert.equal((await reader.read()).done,true);
    const created=await app.fetch(new Request('http://nacha.internal/api/modules',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({title:'保活测试',location:'起始地点'}),
    }));
    assert.equal(created.status,200);
  }finally{
    stop.abort();
    store.close();
    rmSync(dir,{recursive:true,force:true});
  }
});
