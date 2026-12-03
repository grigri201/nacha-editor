import {test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
import {PreviewRepairs} from '../player/PreviewRepairs';
import {repairReport} from '../server/preview-repairs';
import {savedRun} from 'solo-source/apps/web-ui/tests/fixtures/saved-runs';

test('the preview lobby shows verified issues and supports copying on LAN HTTP',async t=>{
  const dom=new JSDOM('<div id="root"></div>',{url:'http://192.0.2.1'});
  for(const key of ['window','document','navigator'] as const)
    Object.defineProperty(globalThis,key,{configurable:true,value:key==='window'?dom.window:dom.window[key]});
  Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
  const {createRoot}=await import('react-dom/client');
  const root=createRoot(document.getElementById('root')!);
  t.after(async()=>{await act(async()=>root.unmount());dom.window.close();});
  const render=(key:number)=>act(async()=>root.render(<PreviewRepairs key={key} title={savedRun.title}/>));
  const report=document.createElement('script');
  report.type='application/json';report.id='nacha-preview-repairs';
  report.textContent=JSON.stringify(repairReport([{path:'/start/actor',code:'MISSING_REFERENCE'},{path:'/start/location',code:'DRAFT_REFERENCE'}]));
  document.head.append(report);
  await render(0);
  assert.equal(document.querySelector('textarea'),null);
  const epoch=document.createElement('meta');epoch.name='nacha-preview';epoch.content='fixture';document.head.append(epoch);
  await render(1);
  assert.equal(document.querySelectorAll('section li').length,2);
  const field=document.querySelector('textarea')!,button=document.querySelector('button')!;
  assert.ok(field.readOnly && ['/start/actor','/start/location',savedRun.title].every(value=>field.value.includes(value)));
  await act(async()=>button.click());
  assert.match(document.querySelector('[role="status"]')!.textContent!,/已选中/);
  assert.equal(field.selectionEnd-field.selectionStart,field.value.length);
  let copied='';
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async(text:string)=>{copied=text;}}});
  await act(async()=>button.click());
  assert.equal(copied,field.value);
  assert.match(document.querySelector('[role="status"]')!.textContent!,/已复制/);
  report.remove();await render(2);
  assert.equal(document.querySelector('section'),null);
});
