import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import React,{act} from 'react';
import {fixture} from './fixtures/workspace';
import {Context,type EditorContext} from '../src/context';
const dom=new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>',{url:'http://nacha.internal'});
for(const key of ['window','document','HTMLElement','HTMLInputElement','HTMLTextAreaElement','HTMLSelectElement','HTMLDialogElement','Event','MouseEvent','KeyboardEvent','navigator'])Object.defineProperty(globalThis,key,{value:(dom.window as any)[key],configurable:true});
Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true,ResizeObserver:class{observe(){}disconnect(){}}});
dom.window.HTMLElement.prototype.setPointerCapture=function(){};
dom.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};dom.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
const {createRoot}=await import('react-dom/client');
const {JsonEditor,Markdown}=await import('../src/controls');
const mount=document.getElementById('root')!;const root=createRoot(mount);
const buffer=new Set<string>();
function Harness({children}:React.PropsWithChildren){
 const ctx={d:fixture(),setBuffer:(id:string,dirty:boolean)=>{if(dirty)buffer.add(id);else buffer.delete(id);}} as EditorContext;
 return <Context.Provider value={ctx}>{children}</Context.Provider>;
}
async function render(node:React.ReactNode){await act(async()=>root.render(node));}
async function input(el:Element|null,value:string){assert.ok(el);await act(async()=>{const prototype=el instanceof dom.window.HTMLTextAreaElement?dom.window.HTMLTextAreaElement.prototype:el instanceof dom.window.HTMLSelectElement?dom.window.HTMLSelectElement.prototype:dom.window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value')!.set!.call(el,value);el.dispatchEvent(new dom.window.Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));});}
test('JSON 缓冲保留错误，拒绝错误结构，修正后才写语义数据',async()=>{
 buffer.clear();let calls:any[]=[];await render(<Harness key="json"><JsonEditor value={{id:'stable',name:'原值',optional:1}} onChange={v=>calls.push(v)}/></Harness>);
 await input(mount.querySelector('textarea'),'{bad');assert.equal(calls.length,0);assert.equal(buffer.size,1);assert.match(mount.textContent||'',/JSON|SyntaxError/);
 await input(mount.querySelector('textarea'),'[]');assert.equal(calls.length,0);assert.equal(buffer.size,1);
 await input(mount.querySelector('textarea'),' {"id":"stable","name":"修正"}');assert.deepEqual(calls.at(-1),{id:'stable',name:'修正'});assert.equal(buffer.size,0);
 await input(mount.querySelector('textarea'),'{"id":"stable","name":"修正","optional":9223372036854775807}');assert.equal(calls.at(-1).optional,9223372036854775807n);
 await render(<Harness key="free-json"><JsonEditor value={{}} onChange={v=>calls.push(v)}/></Harness>);
 const saved=calls.length;await input(mount.querySelector('textarea'),'1.0');assert.equal(calls.length,saved);assert.match(mount.textContent||'',/须保持 JSON 对象或数组/);
});
test('Markdown 不执行脚本，不加载外部图片或 javascript 链接',async()=>{
 await render(<Harness key="markdown"><Markdown text={'<script>alert(1)</script>\n\n[link](javascript:alert(1))\n\n![外部](https://example.invalid/private.png)'}/></Harness>);
 assert.equal(mount.querySelector('script'),null);assert.equal(mount.querySelector('img'),null);assert.ok(!mount.querySelector('a')?.getAttribute('href')?.startsWith('javascript:'));await render(null);
});
test('api 错误提示兼容 message、error、detail 与状态码',async()=>{
 const {api,ApiError}=await import('../src/api');
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>Response.json({path:'/id',message:'模组不存在'},{status:404});
  await assert.rejects(()=>api('/modules/missing'),err=>err instanceof ApiError&&err.status===404&&err.message==='/id · 模组不存在');
  globalThis.fetch=async()=>Response.json({error:'需要 DSH 桌面会话'},{status:403});
  await assert.rejects(()=>api('/modules/x'),err=>err instanceof ApiError&&err.status===403&&err.message==='需要 DSH 桌面会话 (403)');
  globalThis.fetch=async()=>Response.json({detail:'Method Not Allowed'},{status:405});
  await assert.rejects(()=>api('/modules/x',{method:'DELETE'}),err=>err instanceof ApiError&&err.status===405&&/405 Method Not Allowed.*重启 DSH/.test(err.message));
  globalThis.fetch=async()=>Response.json({detail:'Not Found'},{status:404});
  await assert.rejects(()=>api('/modules/x'),err=>err instanceof ApiError&&err.status===404&&err.message==='Not Found (404)');
  globalThis.fetch=async()=>new Response('Internal Server Error',{status:500});
  await assert.rejects(()=>api('/modules/x'),err=>err instanceof ApiError&&err.status===500&&err.message==='请求失败 (500)');
 }finally{globalThis.fetch=original;}
});
