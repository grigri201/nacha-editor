import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';
import React,{act} from 'react';

export const dom=new JSDOM('<div id="root"></div>',{url:'http://dsh.local/solo-trpg-storyboard/panel.html',pretendToBeVisual:true});
for(const key of ['window','document','HTMLElement','HTMLInputElement','HTMLTextAreaElement','HTMLSelectElement','HTMLDialogElement','Event','MouseEvent','KeyboardEvent','navigator'])Object.defineProperty(globalThis,key,{value:(dom.window as any)[key],configurable:true});
Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true,ResizeObserver:class{observe(){}disconnect(){}}});
dom.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};dom.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
dom.window.Element.prototype.setPointerCapture=function(){};
dom.window.HTMLElement.prototype.getBoundingClientRect=function(){const width=this.classList.contains('sb-timeline-scroll')?700:1280;return {x:0,y:0,left:0,top:0,right:width,bottom:800,width,height:800,toJSON(){return {};}};};
const {createRoot}=await import('react-dom/client');
export const mount=document.getElementById('root')!;
const root=createRoot(mount);
export const q=(selector:string)=>{const el=mount.querySelector(selector);assert.ok(el,selector);return el;};
export const aria=(label:string)=>q(`[aria-label="${label}"]`);
export const storage=(kind:string)=>q(`[data-sb-storage="${kind}"]`);
export function button(text:string){const el=[...mount.querySelectorAll('button')].find(b=>b.textContent?.trim()===text);assert.ok(el,text);return el;}
export function field(text:string){const el=[...mount.querySelectorAll('label.field')].find(l=>l.querySelector('span')?.textContent===text)?.querySelector('input,textarea,select');assert.ok(el,text);return el;}
export async function render(node:React.ReactNode){await act(async()=>root.render(node));}
export async function click(el:Element){await act(async()=>(el as HTMLElement).click());}
export async function input(el:Element,value:string){await act(async()=>{const proto=el.tagName==='TEXTAREA'?dom.window.HTMLTextAreaElement.prototype:el.tagName==='SELECT'?dom.window.HTMLSelectElement.prototype:dom.window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,value);el.dispatchEvent(new dom.window.Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));});}
export async function key(el:Element,key:string,options:KeyboardEventInit={}){await act(async()=>el.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options})));}
export async function pointer(el:Element,type:string,x:number,y:number){await act(async()=>{const event=new dom.window.MouseEvent(type,{clientX:x,clientY:y,button:0,bubbles:true,cancelable:true});Object.defineProperty(event,'pointerId',{value:1});el.dispatchEvent(event);});}
export async function tick(ms=510){await act(async()=>new Promise(ok=>setTimeout(ok,ms)));}
export async function seek(minute:number){await click(q('.sb-current-time'));await input(field('距本幕起点的分钟数'),String(minute));await click(button('定位'));}
