import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import React,{act} from 'react';
import {storyboardActorStatsFixture,storyboardAnswerOutcomesFixture,storyboardMarkedFixture,storyboardTimingFixture,storyboardDialogueFixture,storyboardFixture,storyboardPathOutcomesFixture,storyboardPathRulesFixture,storyboardPathsFixture,storyboardPlaybackFixture,storyboardRingFixture} from './fixtures/storyboard';
import {phaseCatalog as catalog} from './fixtures/phases';
import {copy} from '../src/model';
import {parseDraft,stringifyDraft} from '../src/draft-json';
import {condition,packagePlan} from '../../packages/contracts/contracts';

import {dom,mount,q,aria,storage,button,field,render,click,input,key,pointer,tick,seek} from './fixtures/storyboard-panel';
import {storyboardLinkRulesFixture,storyboardObjectsFixture} from './fixtures/storyboard';
const {default:App}=await import('../src/App');
let hit:Element|null=null;document.elementFromPoint=()=>hit!;

async function workspace(run:(s:ReturnType<typeof state>)=>Promise<void>,supported=true,page:string|null='storyboard',fixture=storyboardFixture){
 let pdfFontsReady=false;
 const s=state();s.doc=fixture();const original=globalThis.fetch;
 globalThis.fetch=async(url:any,init?:RequestInit)=>{const path=String(url);
  if(path==='/solo-trpg-storyboard/api/pdf-fonts'){
   if(init?.method==='POST')pdfFontsReady=true;
   return Response.json({ready:pdfFontsReady,missingBytes:pdfFontsReady?0:56600000,directory:'/fonts'});
  }
  if(path==='/solo-trpg-storyboard/api/catalog')return Response.json(catalog);
  if(path==='/solo-trpg-storyboard/api/modules')return Response.json(s.deleted?[]:[{id:s.doc.id,title:s.doc.title,updated:0}]);
  if(path===`/solo-trpg-storyboard/api/modules/${s.doc.id}`){if(init?.method==='DELETE'){if(s.fail)return Response.json({message:'合成删除失败'},{status:503});s.deleted=true;return Response.json({deleted:true,id:s.doc.id,title:s.doc.title});}if(init?.method==='PUT'){s.attempts++;if(s.fail)return Response.json({message:'合成保存失败'},{status:503});if(new Headers(init.headers).get('If-Match')!==`"${s.rev}"`)return Response.json({message:'其他客户端修改'},{status:409});s.doc=parseDraft(String(init.body)) as typeof s.doc;s.rev++;s.writes++;return Response.json({revision:String(s.rev),issues:[]});}return new Response(stringifyDraft({document:s.doc,revision:String(s.rev),issues:[],files:s.doc.assets.map(a=>({id:a.file_id,mime:a.mime})),capabilities:supported?['storyboard','storyboard_encounters','storyboard_truth']:[]}));}
  if(path.includes('/search'))return Response.json(s.doc.storyboard_cues.filter(c=>c.kind==='action').map(c=>({collection:'storyboard_cues',id:c.id,title:c.text,path:'/text'})));
  throw Error(path);
 };
 try{window.history.replaceState(null,'','/solo-trpg-storyboard/panel.html#/modules/'+s.doc.id+(page===null?'':'/'+page));await render(<App key={s.doc.id}/>);await tick(0);await run(s);}finally{await render(null);hit=null;globalThis.fetch=original;window.history.replaceState(null,'','/solo-trpg-storyboard/panel.html');}
}
function canvasView(){
 const transform=(q('.sb-world') as HTMLElement).style.transform;
 const match=/translate\(([-.\d]+)px, ([-.\d]+)px\) scale\(([.\d]+)\)/.exec(transform);
 assert.ok(match,transform);
 return {x:Number(match[1]),y:Number(match[2]),scale:Number(match[3])};
}
function state(){return {doc:storyboardFixture(),rev:1,writes:0,attempts:0,fail:false,deleted:false};}

test('地点连线标明操作、发现与到场所需的检定，只显示当前地点、幕和线路的条件',async()=>workspace(async s=>{
 const [a,reader,visitor,item,b]=s.doc.entities;
 const box=s.doc.entities.find(e=>e.name==='合成容器')!,sample=s.doc.entities.find(e=>e.name==='合成样本')!;
 const edge=(id:string,loc:string,kind='object')=>q(`path[data-${kind}="${id}"][data-location="${loc}"]`);
 const caption=(id:string,loc:string,kind='object')=>edge(id,loc,kind).closest('g')?.querySelector('text')?.textContent??'';
 assert.match(caption(box.id,a.id),/合成读数.*困难敏捷检定/);
 assert.equal(edge(box.id,b.id).classList.contains('conditional'),false);
 assert.equal(edge(item.id,a.id).classList.contains('conditional'),false);
 assert.match(caption(item.id,b.id),/极难聆听检定/);
 assert.match(caption(sample.id,a.id),/出现.*困难敏捷检定成功/);
 assert.match(caption(s.doc.information[0].id,a.id),/发现.*困难敏捷检定成功/);
 assert.match(caption(s.doc.information[0].id,a.id),/持有物品 × 2/);
 assert.match(caption(visitor.id,a.id,'actor'),/出现（合成读数）.*困难敏捷检定（任一结果）/);
 assert.match(caption(reader.id,a.id,'actor'),/合成询问.*常规智力检定/);
 const line=edge(box.id,a.id).closest('g')!;
 await key(line,'Enter');
 const dialog=document.querySelector('dialog[open]')!;
 assert.match(dialog.textContent??'',/合成读数.*敏捷.*困难难度.*持有物品 × 2/);
 await click(dialog.querySelector('button')!);
 assert.equal(document.querySelector('dialog[open]'),null);
 const coordinates=line.querySelector('text')!.getAttribute('x');
 await key(aria('容器：合成容器'),'ArrowRight');
 assert.notEqual(line.querySelector('text')!.getAttribute('x'),coordinates);
 await seek(90);assert.match(caption(reader.id,b.id,'actor'),/线路.*极难聆听检定未通过/);
 await seek(120);assert.equal(mount.querySelector('path[data-actor="'+reader.id+'"]'),null);
 await click(aria('第 2 幕：合成幕 B'));
 assert.equal(mount.querySelector('path[data-actor="'+visitor.id+'"]'),null);
 assert.equal(mount.querySelector('path[data-object="'+sample.id+'"]'),null);
 assert.equal(edge(box.id,a.id).classList.contains('conditional'),false);
 assert.equal(s.attempts,0);
},true,'storyboard',storyboardLinkRulesFixture));

test('交互对象使用六边形图片卡，各地点共用同一卡片，随幕过滤并可手动连线',async()=>workspace(async s=>{
 const [a,,,item,b]=s.doc.entities,info=s.doc.information[0];
 const edges=(id:string)=>[...mount.querySelectorAll('.sb-object-connections path[data-object="'+id+'"]')];
 assert.equal(mount.querySelectorAll('.sb-object').length,4);
 assert.deepEqual(edges(item.id).map(e=>e.getAttribute('data-location')).sort(),[a.id,b.id].sort());
 assert.deepEqual(edges(info.id).map(e=>e.getAttribute('data-location')),[a.id]);
 const action=s.doc.actions.find(r=>r.name==='合成读数')!;
 assert.equal(edges(action.id).length,0);assert.equal(mount.querySelector('[data-sb-node="'+action.id+'"]'),null);
 assert.deepEqual(edges(action.subject).map(e=>e.getAttribute('data-location')).sort(),[a.id,b.id].sort());
 await click(aria('容器：合成容器'));assert.match(aria('对象操作').textContent??'',/操作 · 2.*合成读数.*合成复位/);
 await click(q('.sb-object-operations li summary'));assert.match(aria('操作步骤').textContent??'',/读取刻度.*敏捷.*困难难度/);
 await click(aria('物件：合成物件'));assert.match(aria('对象操作').textContent??'',/调整刻度.*读数归零/);
 await click(aria('物品：物品'));assert.match(aria('对象操作').textContent??'',/观察.*合成地点 B/);
 await click(aria('关闭对象详情'));
 for(const name of ['物品：物品','信息：合成记录'])assert.match(aria(name).querySelector('img')?.src??'',/object-image$/);
 const card=aria('信息：合成记录');
 await act(async()=>card.querySelector('img')!.dispatchEvent(new dom.window.Event('error')));
 assert.ok(card.querySelector('svg'));assert.ok(aria('容器：合成容器').querySelector('svg'));
 const before=edges(item.id)[0].getAttribute('d');
 await key(aria('地点：合成地点 A'),'ArrowUp');
 assert.notEqual(edges(item.id)[0].getAttribute('d'),before);
 await key(q('.sb-canvas'),'z',{ctrlKey:true});await tick();
 await click(card);assert.match(aria('交互对象详情').textContent??'',/公开记录/);
 await click(aria('关闭对象详情'));
 const canvas=q('.sb-canvas');
 await pointer(aria('关联地点 合成记录'),'pointerdown',0,0);
 hit=aria('地点：合成地点 B');await pointer(canvas,'pointermove',200,100);await pointer(canvas,'pointerup',200,100);await tick();
 assert.ok(s.doc.placements.some(p=>p.information===info.id&&p.location===b.id));
 assert.equal(edges(info.id).length,2);assert.equal(s.doc.routes.length,1);
 await click(aria('地点：合成地点 A'));await click(button('收起本幕'));await tick();
 assert.deepEqual(edges(item.id).map(e=>e.getAttribute('data-location')),[b.id]);
 assert.deepEqual(edges(info.id).map(e=>e.getAttribute('data-location')),[b.id]);
 await key(q('.sb-canvas'),'z',{ctrlKey:true});await tick();assert.equal(edges(info.id).length,2);
 await click(aria('第 2 幕：合成幕 B'));
 await click(aria('容器：合成容器'));assert.match(aria('对象操作').textContent??'',/合成复位/);
 assert.doesNotMatch(aria('对象操作').textContent??'',/合成读数/);
 assert.deepEqual(edges(action.subject).map(e=>e.getAttribute('data-location')),[a.id]);
 assert.deepEqual(edges(info.id).map(e=>e.getAttribute('data-location')),[b.id]);
 assert.equal(mount.querySelector('[aria-label="物件：合成物件"]'),null);
 await click(aria('地点：合成地点 B'));assert.match(aria('场景交互对象').textContent??'',/合成记录/);
 await click(button('合成记录'));await click(aria('解除地点关联 合成地点 B'));await click(button('确认删除'));await tick();
 assert.equal(edges(info.id).length,0);
 await key(q('.sb-canvas'),'z',{ctrlKey:true});await tick();assert.equal(edges(info.id).length,1);
},true,'storyboard',storyboardObjectsFixture));

test('地点旧操作可以归到实体，新建操作沿用该实体，重开仍共用一张卡',async()=>workspace(async s=>{
 const owner=s.doc.entities.find(e=>e.name==='合成容器')!;
 const original=copy(s.doc.actions.find(a=>a.name==='合成校准')!);
 await click(aria('地点：合成地点 A'));
 assert.match(aria('场景交互对象').textContent??'',/待关联对象的操作 · 1.*合成校准/);
 await click(button('合成容器'));
 await click(q('.sb-object-operations>details>summary'));
 await input(aria('选择要添加的操作'),original.id);await click(button('关联操作'));await tick();
 assert.deepEqual(s.doc.actions.find(a=>a.id===original.id),{...original,subject:owner.id});
 await input(aria('选择要添加的操作'),'new');await input(field('操作名称'),'合成归档');await input(field('操作正文'),'刻度已记录。');
 await click(button('创建操作'));await tick();
 const action=s.doc.actions.find(a=>a.name==='合成归档')!;assert.equal(action.subject,owner.id);
 assert.equal(action.plan.steps[0].branches.automatic.text,'刻度已记录。');
 await render(null);await render(<App key={s.doc.id}/>);await tick(0);
 assert.equal(mount.querySelectorAll('.sb-object').length,4);
 await click(aria('容器：合成容器'));assert.match(aria('对象操作').textContent??'',/操作 · 4.*合成校准.*合成归档/);
 await click(aria('地点：合成地点 A'));assert.doesNotMatch(aria('场景交互对象').textContent??'',/合成校准|待关联对象的操作/);
},true,'storyboard',storyboardObjectsFixture));

test('从地点新建信息会一起保存正文和关联，重开后仍显示，物件也可从已有对象中选择',async()=>workspace(async s=>{
 const place=s.doc.entities[4];
 await click(aria('地点：合成地点 B'));await click(q('.sb-location-objects summary'));
 await input(aria('选择交互对象'),'new');await input(field('对象类型'),'information');
 await input(field('对象名称'),'合成线索');await input(field('信息正文'),'合成公开正文。');
 await click(button('创建并关联'));await tick();
 assert.equal(s.writes,1);const info=s.doc.information.find(o=>o.name==='合成线索')!;
 assert.ok(s.doc.placements.some(o=>o.information===info.id&&o.location===place.id));
 assert.equal(s.doc.texts.find(t=>t.id===info.text)?.body,'合成公开正文。');
 await render(null);await render(<App key={s.doc.id}/>);await tick(0);
 assert.ok(aria('信息：合成线索').querySelector('svg'));
 await click(aria('地点：合成地点 B'));await click(q('.sb-location-objects summary'));
 await input(aria('选择交互对象'),s.doc.entities[3].id);await click(button('关联到此地点'));await tick();
 assert.equal(mount.querySelectorAll('.sb-object-connections path[data-object="'+s.doc.entities[3].id+'"]').length,2);
 assert.equal(mount.querySelectorAll('[aria-label="物品：物品"]').length,1);
}));

test('时间轴隐藏打点入口与已有标记，定位和切幕保留时间点',async()=>workspace(async s=>{
 for(const name of ['Config','新建一幕'])assert.equal(aria(name).textContent,'');
 const markers=copy(s.doc.storyboard_markers);
 assert.ok(markers.length>0);
 await seek(60);
 assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'60');
 assert.equal(mount.querySelector('[aria-label="打点"],[title="标记当前时刻"],.sb-time-marker-group'),null);
 assert.equal(q('.sb-ruler').querySelector('button'),null);
 await click(aria('第 2 幕：合成幕 B'));await click(aria('第 1 幕：合成幕 A'));
 assert.deepEqual(s.doc.storyboard_markers,markers);
 assert.equal(s.attempts,0);
},true,'storyboard',storyboardMarkedFixture));

test('幕列表的箭头随可见范围变化，滚动时仍能新建一幕',async()=>{
 const OriginalObserver=globalThis.ResizeObserver;
 const phaseObservers=new Set<()=>void>();
 globalThis.ResizeObserver=class{
  constructor(private callback:()=>void){}
  observe(target:Element){if(target.matches('.sb-phase-area,.sb-phase-track,.sb-phase-viewport'))phaseObservers.add(this.callback);}
  unobserve(){}
  disconnect(){phaseObservers.delete(this.callback);}
 } as unknown as typeof ResizeObserver;
 try{await workspace(async s=>{
  const list=q('.sb-phase-viewport') as HTMLElement;
  const area=q('.sb-phase-area');
  const track=q('.sb-phase-track');
  const left=aria('向左滚动幕列表'),right=aria('向右滚动幕列表');
  const add=aria('新建一幕');
  assert.equal(area.contains(add),false);
  assert.ok(left.hasAttribute('hidden')&&right.hasAttribute('hidden'));
  Object.defineProperty(track,'offsetWidth',{value:700});
  Object.defineProperty(area,'clientWidth',{value:328});
  Object.defineProperties(list,{clientWidth:{value:280},scrollWidth:{value:700}});
  const resizePhaseList=()=>{for(const callback of phaseObservers)callback();};
  await act(async()=>resizePhaseList());
  assert.ok(left.hasAttribute('hidden'));assert.ok(!right.hasAttribute('hidden'));
  list.scrollBy=((options:ScrollToOptions)=>{
   list.scrollLeft=Math.max(0,Math.min(420,list.scrollLeft+(options.left??0)));
   list.dispatchEvent(new Event('scroll'));
  }) as typeof list.scrollBy;
  await click(right);assert.ok(!left.hasAttribute('hidden')&&!right.hasAttribute('hidden'));
  await click(right);assert.ok(!left.hasAttribute('hidden')&&right.hasAttribute('hidden'));
  await click(left);assert.ok(!right.hasAttribute('hidden'));
  await click(add);assert.equal(q('dialog h2').textContent,'新建一幕');assert.equal(s.writes,0);
 });}finally{globalThis.ResizeObserver=OriginalObserver;}
});

test('插件的模组列表、幕定位与前进后退共享同一面板',async()=>workspace(async s=>{
 const travel=async(delta:number)=>act(async()=>{
  const popped=new Promise<void>(resolve=>window.addEventListener('popstate',()=>resolve(),{once:true}));
  window.history.go(delta);await popped;
 });
 const title=q('.editor-chrome h1');
 assert.equal(title.textContent,s.doc.title);
 assert.ok(title.nextElementSibling?.contains(aria('Config')));
 assert.ok(title.nextElementSibling?.nextElementSibling===aria('返回模组列表'));
 assert.equal(aria('返回模组列表').textContent,'');
 assert.equal(aria('返回模组列表').getAttribute('title'),'返回模组列表');
 assert.equal(mount.querySelector('[aria-label="展开或收起工具"]'),null);
 await click(aria('第 2 幕：合成幕 B'));
 await click(aria('返回模组列表'));
 assert.equal(window.location.hash,'');assert.ok(q('.module-grid'));
 await travel(-1);assert.equal(aria('第 2 幕：合成幕 B').getAttribute('aria-current'),'step');
 await travel(-1);assert.equal(aria('第 1 幕：合成幕 A').getAttribute('aria-current'),'step');
 await travel(2);assert.ok(q('.module-grid'));
 await click(q('.module-card'));assert.ok(q('.sb-root'));
 assert.equal(window.location.pathname,'/solo-trpg-storyboard/panel.html');assert.equal(s.writes,0);
},true,'dialogue'));

test('标题右侧的 Config 可切换主题与宠物，重开记住选择且不修改模组',async()=>workspace(async s=>{
 const theme=()=>document.documentElement.dataset.editorTheme;
 const picker=()=>q('#editor-commands select');
 const host=new JSDOM('<iframe></iframe>');
 const frame=host.window.document.querySelector('iframe')!;
 const original=Object.getOwnPropertyDescriptor(window,'frameElement');
 Object.defineProperty(window,'frameElement',{value:frame,configurable:true});
 try{
  assert.equal(theme(),'coc');
  await click(aria('Config'));
  const petPicker=()=>q('#editor-commands select[name="pet"]') as HTMLSelectElement;
  assert.equal(petPicker().value,'blue-whale');
  await input(petPicker(),'quill');
  frame.style.setProperty('--dsw-alias-bg-base','#192633');
  host.window.document.body.setAttribute('data-ds-dark-theme','');
  await input(picker(),'dsh');
  assert.equal(theme(),'dsh');
  assert.equal(document.documentElement.style.getPropertyValue('--dsw-alias-bg-base'),'#192633');
  assert.equal(document.documentElement.style.colorScheme,'dark');
  await act(async()=>host.window.document.body.removeAttribute('data-ds-dark-theme'));
  assert.equal(document.documentElement.style.colorScheme,'light');
  await render(null);await render(<App/>);await tick(0);
  assert.equal(theme(),'dsh');
  assert.equal(petPicker().value,'quill');
  await input(petPicker(),'blue-whale');
  await click(aria('Config'));await input(picker(),'coc');
  assert.equal(theme(),'coc');
  assert.equal(document.documentElement.style.getPropertyValue('--dsw-alias-bg-base'),'');
  assert.equal(s.attempts,0);
 }finally{
  if(original)Object.defineProperty(window,'frameElement',original);
  else Reflect.deleteProperty(window,'frameElement');
  host.window.close();
 }
}));

test('首页顶栏仅显示配置齿轮，与故事板共用菜单并记住主题和宠物',async()=>workspace(async s=>{
 const menuButtons=()=>Array.from(q('#editor-commands > .row').querySelectorAll('button'),b=>b.getAttribute('aria-label'));
 const boardMenu=menuButtons();
 assert.ok(q('#editor-commands .editor-commands-danger button.btn.danger'));
 function checkHomeHeader(){
  const header=q('.home-masthead').cloneNode(true) as HTMLElement;
  header.querySelector('#editor-commands[hidden]')?.remove();
  assert.equal(header.textContent?.trim(),'');
  assert.deepEqual(Array.from(header.querySelectorAll('button'),b=>b.getAttribute('aria-label')),['Config']);
  assert.ok(q('.home-main').contains(button('创建模组')));
 }
 const theme=()=>q('#editor-commands select') as HTMLSelectElement;
 const pet=()=>q('#editor-commands select[name="pet"]') as HTMLSelectElement;
 await click(aria('返回模组列表'));
 checkHomeHeader();
 assert.deepEqual(menuButtons(),boardMenu);
 assert.equal(mount.querySelector('#editor-commands .editor-commands-danger'),null);
 const book=aria('打开模组 '+s.doc.title);
 assert.ok(book.querySelector('.module-book > svg[aria-hidden="true"]'));
 assert.equal(book.querySelector('.module-title')?.textContent,s.doc.title);
 assert.equal(mount.querySelector('.module-home img'),null);
 assert.doesNotMatch(q('.module-home').textContent??'',/模组编辑器/);
 for(const label of ['模组配图预览','撤销（⌘/Ctrl+Z）','重做（⌘/Ctrl+Shift+Z）'])
  assert.ok((aria(label) as HTMLButtonElement).disabled,label);
 assert.equal((aria('刷新模组') as HTMLButtonElement).disabled,false);
 assert.equal(aria('Config').getAttribute('aria-expanded'),'false');
 await click(aria('Config'));
 assert.equal(theme().value,'coc');
 await input(theme(),'dsh');await input(pet(),'quill');
 const dshCard=q('.home-workspace .module-card');
 assert.equal(dshCard.querySelector('.module-book'),null);
 assert.equal(dshCard.querySelector('.module-title')?.textContent,s.doc.title);
 assert.ok(dshCard.querySelector('time[datetime]'));
 await render(null);await render(<App/>);await tick(0);
 checkHomeHeader();
 await click(aria('Config'));
 assert.equal(theme().value,'dsh');assert.equal(pet().value,'quill');
 await key(pet(),'Escape');
 assert.equal(document.activeElement,aria('Config'));
 await click(button('创建模组'));
 assert.ok(q('dialog[open]'));await click(aria('关闭对话框'));
 await click(aria('打开模组 '+s.doc.title));
 await click(aria('Config'));
 assert.equal(theme().value,'dsh');assert.equal(pet().value,'quill');
 assert.equal((aria('模组配图预览') as HTMLButtonElement).disabled,false);
 await input(theme(),'coc');await input(pet(),'blue-whale');
 await click(aria('返回模组列表'));
 assert.equal(q('.home-archive .module-book .module-title').textContent,s.doc.title);
 await click(aria('Config'));
 assert.equal(theme().value,'coc');assert.equal(pet().value,'blue-whale');
 assert.equal(s.attempts,0);
}));

test('未设终点的时间轴支持定位、拖移和切幕恢复，只改变会话视图',async()=>workspace(async s=>{
 const before=copy(s.doc),card=q('.sb-actor'),position=card.getAttribute('style');
 assert.equal(mount.querySelector('[aria-label="平移时间轴"]'),null);assert.equal(mount.querySelector('[aria-label="定位当前时刻"]'),null);
 await click(aria('Config'));assert.ok(!q('#editor-commands').hasAttribute('hidden'));await key(q('.sb-root'),'Escape');assert.ok(q('#editor-commands').hasAttribute('hidden'));assert.equal(document.activeElement,aria('Config'));
 assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'0');assert.ok(!card.textContent?.includes('合成行动 A'));
 await click(card);await seek(90);assert.match(aria('角色详细信息').textContent||'',/合成行动 A/);assert.match(q('.sb-current-time').textContent||'',/00:30.*\+1h30m/);const at90=q('.sb-connections path').getAttribute('d');
 await seek(59);assert.ok(!aria('角色详细信息').textContent?.includes('合成行动 A'));await click(aria('关闭记录编辑'));assert.notEqual(q('.sb-connections path').getAttribute('d'),at90);
 await seek(120);assert.equal(mount.querySelectorAll('.sb-connections path').length,0);assert.notEqual(card.getAttribute('style'),position);assert.equal((card as HTMLElement).style.left,'200px');
 assert.equal(mount.querySelector('[aria-label="时间轴粒度"]'),null);assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'120');
 const ticks=[...mount.querySelectorAll('.sb-time-tick')].map(t=>t.textContent);
 await pointer(q('.sb-ruler'),'pointerdown',350,0);await pointer(q('.sb-ruler'),'pointermove',280,0);await pointer(q('.sb-ruler'),'pointerup',280,0);assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'120');assert.notDeepEqual([...mount.querySelectorAll('.sb-time-tick')].map(t=>t.textContent),ticks);
 await pointer(q('.sb-ruler'),'pointerdown',350,0);await pointer(q('.sb-ruler'),'pointerup',350,0);assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'134');
 await pointer(q('.sb-ruler'),'pointerdown',350,0);await pointer(q('.sb-ruler'),'pointermove',-1050,0);await pointer(q('.sb-ruler'),'pointerup',-1050,0);assert.equal(mount.querySelector('.sb-offscreen-time,[role=slider]'),null);await seek(134);assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'134');
 await click(aria('第 2 幕：合成幕 B'));assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'0');await key(aria('第 2 幕：合成幕 B'),'ArrowLeft');assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'134');
 await tick();assert.equal(s.writes,0);assert.deepEqual(s.doc,before);
}));

test('拖动仅结束时保存、缩放吸附、取消与切幕无串写，收纳可逆',async()=>workspace(async s=>{
 const actor=s.doc.entities[1].id,node=s.doc.storyboard_nodes.find(n=>n.entity===actor)!;const initial=copy(node.position);
 const drag=()=>aria('移动角色 合成角色 A'),canvas=()=>q('.sb-canvas');
 await seek(120);
 await pointer(drag(),'pointerdown',0,0);await pointer(canvas(),'pointermove',130,10);assert.equal((q('.sb-actor') as HTMLElement).style.left,'330px');await pointer(canvas(),'pointermove',160,20);assert.equal((q('.sb-actor') as HTMLElement).style.left,'360px');assert.equal(s.writes,0);await pointer(canvas(),'pointerup',160,20);await tick();assert.equal(s.writes,1);assert.deepEqual(s.doc.storyboard_nodes.find(n=>n.id===node.id)!.position,{x:400,y:300});
 await key(canvas(),'z',{ctrlKey:true});await tick();assert.deepEqual(s.doc.storyboard_nodes.find(n=>n.id===node.id)!.position,initial);
 await click(aria('缩小画布'));assert.match(button('80%').textContent||'',/80/);await pointer(drag(),'pointerdown',0,0);await pointer(canvas(),'pointermove',52,0);assert.equal((q('.sb-actor') as HTMLElement).style.left,'265px');await pointer(canvas(),'pointerup',52,0);await tick();assert.equal(s.doc.storyboard_nodes.find(n=>n.id===node.id)!.position.x,300);
 const count=s.writes;
 for(const cancellation of ['pointercancel','lostpointercapture','Escape']){await pointer(drag(),'pointerdown',0,0);await pointer(canvas(),'pointermove',200,0);if(cancellation==='Escape')await key(canvas(),'Escape');else await pointer(canvas(),cancellation,200,0);await pointer(canvas(),'pointerup',200,0);}
 await pointer(drag(),'pointerdown',0,0);await pointer(canvas(),'pointermove',200,0);await click(aria('第 2 幕：合成幕 B'));await pointer(canvas(),'pointerup',200,0);await tick();assert.equal(s.writes,count);await click(aria('第 1 幕：合成幕 A'));
 hit=q('[data-sb-storage="actor"]');await pointer(drag(),'pointerdown',0,0);await pointer(canvas(),'pointermove',800,0);assert.ok(hit.classList.contains('drop-active'));await pointer(canvas(),'pointerup',800,0);await tick();assert.equal(s.doc.storyboard_nodes.find(n=>n.id===node.id)!.hidden,true);assert.deepEqual(s.doc.storyboard_nodes.find(n=>n.id===node.id)!.position,{x:300,y:300});
 await click(q('[data-sb-storage="actor"]'));await click(button('放回本幕'));await tick();assert.equal(s.doc.storyboard_nodes.find(n=>n.id===node.id)!.hidden,false);assert.ok(aria('移动角色 合成角色 A'));
}));

test('角色与位置始终平滑吸附，可中断续拖，减少动态效果直接落位',async()=>{
 const raf=window.requestAnimationFrame,caf=window.cancelAnimationFrame,media=window.matchMedia;
 const frames=new Map<number,FrameRequestCallback>();let sequence=0,reduced=false;
 window.requestAnimationFrame=fn=>{frames.set(++sequence,fn);return sequence;};window.cancelAnimationFrame=id=>{frames.delete(id);};
 window.matchMedia=query=>({media:query,matches:reduced,onchange:null,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){},dispatchEvent:()=>true});
 const frame=async(time:number)=>{await act(async()=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(fn=>fn(time));});};
 try{await workspace(async s=>{
  const canvas=()=>q('.sb-canvas'),drag=()=>aria('移动角色 合成角色 A'),actor=s.doc.entities[1].id;
  const point=()=>{const style=(q(`[data-sb-node="${actor}"]`) as HTMLElement).style;return {x:Number.parseFloat(style.left),y:Number.parseFloat(style.top)};};
  await click(aria('恢复百分之百缩放'));
  await seek(120);
  await pointer(drag(),'pointerdown',0,0);await pointer(canvas(),'pointermove',160,20);assert.deepEqual(point(),{x:360,y:320});assert.equal(s.writes,0);
  await pointer(canvas(),'pointerup',160,20);assert.deepEqual(point(),{x:360,y:320});
  await frame(0);await frame(90);assert.ok(point().x>360&&point().x<400&&point().y>300&&point().y<320);
  await frame(180);assert.deepEqual(point(),{x:400,y:300});await tick();assert.equal(s.writes,1);assert.deepEqual(s.doc.storyboard_nodes.find(n=>n.entity===actor)!.position,{x:400,y:300});
  await pointer(drag(),'pointerdown',0,0);await pointer(canvas(),'pointermove',130,20);await pointer(canvas(),'pointerup',130,20);await frame(200);await frame(290);const midway=point();
  await pointer(drag(),'pointerdown',0,0);assert.deepEqual(point(),midway);await pointer(canvas(),'pointermove',20,0);assert.equal(point().x,midway.x+20);const continued=point();await frame(380);assert.deepEqual(point(),continued);await pointer(canvas(),'pointercancel',20,0);await tick();assert.equal(s.writes,2);assert.deepEqual(point(),{x:500,y:300});
  reduced=true;await pointer(drag(),'pointerdown',0,0);await pointer(canvas(),'pointermove',80,30);await pointer(canvas(),'pointerup',80,30);assert.deepEqual(point(),{x:600,y:300});assert.equal(frames.size,0);await tick();
  reduced=false;assert.equal(mount.querySelector('.sb-snap'),null);assert.equal(mount.querySelector('[aria-label="移动所选节点"]'),null);const location=s.doc.entities[0].id;
  await seek(0);const start=point();
  const anchor=()=>{const style=(q(`[data-sb-node="${location}"]`) as HTMLElement).style;return {x:parseFloat(style.left),y:parseFloat(style.top)};};
  const initial=anchor(),dx=-561,dy=-27,target={x:Math.round((initial.x+dx)/100)*100,y:Math.round((initial.y+dy)/100)*100};
  await pointer(aria('地点：合成地点 A'),'pointerdown',0,0);await pointer(canvas(),'pointermove',dx,dy);
  assert.ok(Math.abs(anchor().x-initial.x-dx)<.01&&Math.abs(point().x-start.x-dx)<.01&&Math.abs(point().y-start.y-dy)<.01);
  await pointer(canvas(),'pointerup',dx,dy);assert.ok(frames.size>0);
  await frame(400);const released=anchor();await frame(490);const moving=anchor();await frame(580);
  assert.deepEqual(anchor(),target);assert.ok(Math.abs(moving.x-target.x)<Math.abs(released.x-target.x));
  assert.ok(Math.abs(point().x-start.x-(target.x-initial.x))<.01);
  await tick();assert.deepEqual(s.doc.storyboard_nodes.find(n=>n.entity===location)!.position,target);
 });}finally{window.requestAnimationFrame=raf;window.cancelAnimationFrame=caf;window.matchMedia=media;}
});

test('位置与角色分别收纳，错误目标取消，收纳清除关联且跨刷新不恢复，行动保留',async()=>workspace(async s=>{
 const before=copy(s.doc),phase=s.doc.phases[0].id,actor=s.doc.entities[1].id,location=s.doc.entities[0].id;
 const originalPosition=s.doc.storyboard_nodes.find(n=>n.entity===location)!.position;
 const canvas=()=>q('.sb-canvas');
 const drop=async(handle:Element,kind:string,valid:boolean)=>{hit=storage(kind);await pointer(handle,'pointerdown',0,0);await pointer(canvas(),'pointermove',800,0);assert.equal(hit.classList.contains('drop-active'),valid);await pointer(canvas(),'pointerup',800,0);await tick();};
 assert.equal(q('[data-sb-storage="location"] b').textContent,'位置');assert.equal(q('[data-sb-storage="actor"] b').textContent,'角色');
 await drop(aria('移动角色 合成角色 A'),'location',false);await drop(aria('地点：合成地点 A'),'actor',false);assert.equal(s.writes,0);assert.deepEqual(s.doc,before);
 await seek(60);assert.equal(q('.sb-connections').children.length,1);
 await drop(aria('地点：合成地点 A'),'location',true);
 assert.equal(mount.querySelector('[aria-label="地点：合成地点 A"]'),null);assert.equal(q('.sb-connections').children.length,0);assert.equal(mount.querySelector('.sb-stored-location'),null);assert.ok(!q('.sb-actor').textContent?.includes('不在本幕'));assert.ok(!q('.sb-actor').textContent?.includes('合成行动 A'));
 assert.deepEqual(s.doc.storyboard_nodes.find(n=>n.entity===location)!.position,originalPosition);assert.equal(s.doc.storyboard_cues.find(c=>c.location===location),undefined);assert.deepEqual(s.doc.storyboard_cues.filter(c=>c.kind==='action'),before.storyboard_cues.filter(c=>c.kind==='action'));
 await drop(aria('移动角色 合成角色 A'),'actor',true);
 assert.equal(storage('location').getAttribute('aria-label'),'位置，1 个已收起');assert.equal(storage('actor').getAttribute('aria-label'),'角色，1 位已收起');
 await click(aria('第 2 幕：合成幕 B'));assert.ok(aria('地点：合成地点 A'));assert.ok(aria('移动角色 合成角色 A'));assert.equal(storage('location').getAttribute('aria-label'),'位置，0 个已收起');await click(aria('第 1 幕：合成幕 A'));
 await render(null);await render(<App key="two-storages-reopen"/>);await tick(0);
 assert.equal(storage('location').getAttribute('aria-label'),'位置，1 个已收起');assert.equal(storage('actor').getAttribute('aria-label'),'角色，1 位已收起');
 await click(storage('location'));assert.match(q('.sb-storage-drawer').textContent||'',/合成地点 A/);assert.ok(!q('.sb-storage-drawer').textContent?.includes('合成角色 A'));
 await click(storage('actor'));assert.match(q('.sb-storage-drawer').textContent||'',/合成角色 A/);assert.ok(!q('.sb-storage-drawer').textContent?.includes('合成地点 A'));
 await click(button('放回本幕'));await tick();assert.ok(aria('移动角色 合成角色 A'));assert.equal(q('.sb-connections').children.length,0);
 await click(storage('location'));assert.equal(q('.sb-storage-drawer').getAttribute('aria-label'),'本幕位置');await click(button('放回本幕'));await tick();assert.ok(aria('地点：合成地点 A'));assert.equal(q('.sb-connections').children.length,0);
 await click(aria('关闭位置'));assert.equal(document.activeElement,storage('location'));
 await click(button('合成地点 A'));await click(button('收起本幕'));await tick();assert.equal(storage('location').getAttribute('aria-label'),'位置，1 个已收起');await key(canvas(),'z',{ctrlKey:true});await tick();assert.equal(storage('location').getAttribute('aria-label'),'位置，0 个已收起');
 assert.deepEqual(s.doc.entities,before.entities);assert.deepEqual(s.doc.storyboard_cues.filter(c=>c.kind==='action'),before.storyboard_cues.filter(c=>c.kind==='action'));assert.ok(s.doc.storyboard_cues.filter(c=>c.kind==='location').every(c=>c.location===null));assert.deepEqual(s.doc.storyboard_nodes.find(n=>n.entity===location)!.position,originalPosition);assert.equal(s.doc.storyboard_nodes.find(n=>n.entity===actor)!.hidden,false);assert.equal(s.doc.storyboards.find(b=>b.phase===phase)!.id,before.storyboards[0].id);
}));

test('连线与行动在游标时刻提交；创建取消零写入，保存失败后可重试返回',async()=>workspace(async s=>{
 await seek(75);const actor=s.doc.entities[1].id,node=s.doc.storyboard_nodes.find(n=>n.entity===actor)!;
 hit=aria('地点：合成地点 B');await pointer(aria('关联地点 合成角色 A'),'pointerdown',400,400);await pointer(q('.sb-canvas'),'pointermove',900,500);await pointer(q('.sb-canvas'),'pointerup',900,500);await tick();assert.equal(s.doc.storyboard_cues.find(c=>c.node===node.id&&c.at_minute===75)!.location,s.doc.entities[4].id);
 await click(aria('编辑角色记录 合成角色 A'));await key(q('[role=slider]'),'ArrowRight',{shiftKey:true});assert.equal((field('距本幕起点的分钟数') as HTMLInputElement).value,'95');await input(field('行动'),'新增合成记录');await click(button('记录行动'));await tick();assert.equal(s.doc.storyboard_cues.find(c=>c.text==='新增合成记录')!.at_minute,95);
 await click(button('从此刻解除'));await tick();assert.equal(s.doc.storyboard_cues.find(c=>c.node===node.id&&c.kind==='location'&&c.at_minute===95)!.location,null);await click(aria('关闭记录编辑'));
 assert.deepEqual([...q('.sb-bottom-bar').children].map(el=>el.classList[0]),['sb-timeline','sb-time-toolbar','sb-canvas-controls']);
 assert.equal([...mount.querySelectorAll('button')].some(b=>['本幕设置','新增角色','新增地点'].includes(b.textContent?.trim()||'')),false);
 await click(q('.sb-phase.active button'));assert.equal(q('dialog h2').textContent,'本幕设置');await click(aria('关闭对话框'));
 const count=s.writes;await click(storage('actor'));assert.equal(q('.sb-storage-drawer header + button').textContent,'新增角色');await click(button('新增角色'));await input(field('名称'),'取消的角色');await click(button('取消'));await tick();assert.equal(s.writes,count);assert.ok(!s.doc.entities.some(e=>e.name==='取消的角色'));
 await click(storage('actor'));await click(button('新增角色'));await input(field('名称'),'新增合成角色');s.fail=true;await click(button('创建并返回'));assert.equal((field('名称') as HTMLInputElement).value,'新增合成角色');assert.match(mount.textContent||'',/保存失败/);s.fail=false;await click(button('重试保存并返回'));assert.equal(mount.querySelector('.sb-create'),null);assert.equal(s.doc.entities.filter(e=>e.name==='新增合成角色').length,1);assert.ok(aria('移动角色 新增合成角色'));const created=s.doc.entities.find(e=>e.name==='新增合成角色')!;const position=s.doc.storyboard_nodes.find(n=>n.entity===created.id)!.position;const view=q('.sb-world').getAttribute('style')!;const transform=view.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\) scale\(([\d.]+)\)/)!;assert.ok(transform,view);const scale=Number(transform[3]),left=position.x*scale+Number(transform[1]),top=position.y*scale+Number(transform[2]);assert.ok(left>=100&&left+200*scale<=1180);assert.ok(top>=100&&top+300*scale<=800);
 await render(null);await render(<App key="storyboard-reopen"/>);await tick(0);assert.ok(aria('移动角色 新增合成角色'));
}));

test('隐藏工具栏时冲突仍可处理，独立远端改动保留，同字段冲突不覆盖',async()=>workspace(async s=>{
 await seek(120);
 const actor=s.doc.entities[1].id,node=s.doc.storyboard_nodes.find(n=>n.entity===actor)!;
 s.doc.entities[1].name='远端角色名';s.rev++;await key(aria('移动角色 合成角色 A'),'ArrowRight');await tick();assert.match(q('.save-error').textContent||'',/其他客户端/);await click(button('读取最新并重试修改'));await tick();assert.equal(s.doc.entities[1].name,'远端角色名');assert.equal(s.doc.storyboard_nodes.find(n=>n.id===node.id)!.position.x,300);
 s.doc.storyboard_nodes.find(n=>n.id===node.id)!.position.x=700;s.rev++;await key(aria('移动角色 远端角色名'),'ArrowRight');await tick();await click(button('读取最新并重试修改'));await tick();assert.match(q('.save-error').textContent||'',/同一字段/);assert.equal(s.doc.storyboard_nodes.find(n=>n.id===node.id)!.position.x,700);assert.match(q(`[data-sb-node="${actor}"]`).getAttribute('style')||'',/left: 400px/);
}));

test('旧服务缺少能力标识时阻止故事板编辑并提供返回入口',async()=>workspace(async s=>{assert.match(q('[role=alert]').textContent||'',/不支持故事板/);assert.equal(mount.querySelector('.sb-canvas'),null);await click(aria('返回模组列表'));assert.ok(q('.module-grid'));assert.equal(s.writes,0);},false));

test('收纳撤销恢复关联；拖回地点显示通道并随节点移动，取消零写入',async()=>workspace(async s=>{
 const before=copy(s.doc),location=s.doc.entities[0].id,canvas=()=>q('.sb-canvas'),paths=()=>mount.querySelectorAll('[data-sb-path]');
 assert.equal(paths().length,2);assert.equal(q('[aria-label="合成地点 A ↔ 合成地点 B · 合成双向通道"]').querySelectorAll('polyline').length,2);
 assert.equal(q('.sb-paths .conditional').querySelectorAll('polyline').length,1);
 await click(button('合成地点 A'));await click(button('收起本幕'));await tick();assert.equal(paths().length,0);assert.equal(s.doc.storyboard_cues[0].location,null);
 await key(canvas(),'z',{ctrlKey:true});await tick();assert.equal(paths().length,2);assert.deepEqual(s.doc.storyboard_cues,before.storyboard_cues);
 await click(button('合成地点 A'));await click(button('收起本幕'));await tick();await click(q('[data-sb-storage="location"]'));
 const writes=s.writes;await pointer(aria('拖回画布 合成地点 A'),'pointerdown',1100,400);await pointer(canvas(),'pointermove',450,450);assert.equal(paths().length,2);assert.equal(s.writes,writes);await key(canvas(),'Escape');await pointer(canvas(),'pointerup',450,450);await tick();assert.equal(s.writes,writes);assert.equal(paths().length,0);
 await click(q('[data-sb-storage="location"]'));const view=canvasView();
 const drop={x:Math.round((450-view.x)/view.scale/100)*100,y:Math.round((450-view.y)/view.scale/100)*100};
 hit=canvas();await pointer(aria('拖回画布 合成地点 A'),'pointerdown',1100,400);await pointer(canvas(),'pointermove',450,450);await pointer(canvas(),'pointerup',450,450);await tick();
 assert.equal(s.writes,writes+1);assert.equal(s.doc.storyboard_nodes.find(n=>n.entity===location)!.hidden,false);assert.deepEqual(s.doc.storyboard_nodes.find(n=>n.entity===location)!.position,drop);assert.equal(paths().length,2);assert.equal(s.doc.storyboard_cues[0].location,null);
 const line=q('.sb-paths path').getAttribute('d');await pointer(aria('地点：合成地点 A'),'pointerdown',500,500);await pointer(canvas(),'pointermove',550,530);assert.notEqual(q('.sb-paths path').getAttribute('d'),line);await pointer(canvas(),'pointercancel',550,530);await tick();assert.equal(s.writes,writes+1);
 await render(null);await render(<App key="paths-reopen"/>);await tick(0);assert.equal(paths().length,2);assert.deepEqual(s.doc.paths,before.paths);
},true,'storyboard',storyboardPathsFixture));

test('地点连线可点击与键盘查看，区分通行条件、状态变更及追逐检定',async()=>workspace(async s=>{
 const [plain,gated]=s.doc.paths;
 const line=(id:string)=>q(`[data-sb-path="${id}"]`);
 const clickStroke=async(el:Element)=>act(async()=>{el.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true,detail:1}));});
 const panel=()=>aria('地点通道信息');
 const stroke=line(gated.id).querySelector('.sb-path-hit')!;
 await pointer(stroke,'pointerdown',310,350);await pointer(stroke,'pointerup',310,350);await clickStroke(stroke);
 assert.equal(line(gated.id).getAttribute('aria-expanded'),'true');
 const info=panel().textContent!;
 for(const text of ['合成地点 B → 合成地点 A','单向通行','0 毫米','通行标记 = 是','持有物品 × 2','或 不满足','初始状态 · 否','否 → 是'])
  assert.ok(info.includes(text),text);
 const action=Array.from(panel().querySelectorAll('.sb-path-source')).find(el=>el.querySelector('h4')?.textContent==='行动 · 校准读数')!;
 for(const text of ['合成读数检定','位于合成地点 B','聆听','困难难度','成功','世界时间（分钟） ≥ 0 且 ≤ 20','通行标记 → 是','读数保持原样。','读数无效。'])
  assert.ok(action.textContent?.includes(text),text);
 assert.ok(info.includes('重置读数')&&info.includes('通行标记 → 否'));
 assert.ok(!info.includes('无关的读数'));
 assert.match(info,/本幕追逐检定.*合成障碍.*阻挡路段.*聆听检定/);

 await input(field('两地间的通道'),plain.id);
 assert.equal(line(plain.id).getAttribute('aria-expanded'),'true');
 assert.match(panel().textContent!,/双向通行.*通行条件无条件/);
 assert.equal(panel().querySelector('.sb-path-source'),null);
 await click(aria('关闭通道信息'));
 assert.equal(document.activeElement,line(plain.id));
 const before=canvasView();
 await pointer(stroke,'pointerdown',310,350);await pointer(q('.sb-canvas'),'pointermove',355,380);
 await pointer(q('.sb-canvas'),'pointerup',355,380);await clickStroke(stroke);
 assert.notDeepEqual(canvasView(),before);
 assert.equal(mount.querySelector('#sb-path-inspector'),null);
 await key(line(gated.id),'Enter');assert.ok(panel().textContent?.includes('校准读数'));
 assert.equal(document.activeElement,panel().querySelector('h2'));
 await key(document.activeElement!,'Escape');assert.equal(mount.querySelector('#sb-path-inspector'),null);
 assert.equal(document.activeElement,line(gated.id));
 await key(line(plain.id),' ');assert.ok(panel().textContent?.includes('双向通行'));
 await click(aria('第 2 幕：合成幕 B'));assert.equal(mount.querySelector('#sb-path-inspector'),null);
 await tick();assert.equal(s.attempts,0);
},true,'storyboard',storyboardPathRulesFixture));

test('连线面板保存组合通行条件，修改共享检定时保留引用、正文和效果',async()=>workspace(async s=>{
 const before=copy(s.doc),edge=before.paths[1],line=()=>q('[data-sb-path="'+edge.id+'"]');
 await key(line(),'Enter');await click(button('编辑通行条件'));
 await input(field('要求的状态值'),'0');
 const confirm=window.confirm;
 try{
  window.confirm=()=>false;await click(aria('本幕战斗与追逐'));assert.ok(q('.sb-rule-form'));assert.equal((field('要求的状态值') as HTMLSelectElement).value,'0');
  window.confirm=()=>true;await click(aria('本幕战斗与追逐'));assert.equal(mount.querySelector('.sb-rule-form'),null);
  await click(aria('本幕战斗与追逐'));
 }finally{window.confirm=confirm;}
 await click(button('编辑通行条件'));await key(field('要求的状态值'),'Escape');await tick();
 assert.equal(s.attempts,0);assert.ok(aria('地点通道信息'));
 await click(button('编辑通行条件'));await input(field('条件类型'),'any');
 await input(field('要求的状态值'),'0');await input(field('所需数量'),'3');
 await click(button('保存通行条件'));await tick();
 const expected=copy(edge.conditions);expected.predicate='any';expected.items[0].value=false;expected.items[1].items[0].quantity=3;
 assert.deepEqual(s.doc.paths[1].conditions,expected);assert.deepEqual(s.doc.paths[0],before.paths[0]);assert.equal(s.writes,1);

 const referenced=before.checks.find(c=>c.name==='合成读数检定')!,originalSteps=before.actions[0].plan.steps;
 const source=q('.sb-path-source');assert.match(source.textContent!,/校准读数/);
 await click(source.querySelector('.sb-rule-edit')!);
 assert.match(q('.sb-rule-form').textContent!,/共享检定/);
 await input(field('检定类型'),'attribute');await input(field('检定属性'),'pow');await input(field('检定难度'),'extreme');
 await input(field('检定角色'),before.entities[1].id);await input(field('奖励骰'),'2');
 s.fail=true;await click(button('保存检定'));await tick();
 assert.match(q('.save-error').textContent!,/保存失败/);
 s.fail=false;await click(button('重试保存'));await tick();
 const check=s.doc.checks.find(c=>c.id===referenced.id)!;
 assert.deepEqual(check.node.check,{kind:'attribute',attribute:'pow',difficulty:'extreme',target:before.entities[1].id,bonus:2});
 assert.deepEqual(check.node.branches,referenced.node.branches);assert.deepEqual(s.doc.actions[0].plan.steps,originalSteps);
 assert.deepEqual(s.doc.events,before.events);assert.deepEqual(s.doc.texts,before.texts);
 await render(null);await render(<App key="edited-path"/>);await tick(0);await key(line(),'Enter');
 assert.equal([...mount.querySelectorAll('.sb-path-check')].filter(p=>p.textContent?.includes('意志 · 极难难度')).length,2);
 assert.match(aria('地点通道信息').textContent!,/通行标记 = 否.*物品 × 3/);
},true,'storyboard',storyboardPathRulesFixture));

test('在普通通道上添加检定会一起保存状态、条件与行动，撤销恢复三者',async()=>workspace(async s=>{
 const before=copy(s.doc),edge=before.paths[0];
 const line=()=>q('[data-sb-path="'+edge.id+'"]');
 await key(line(),'Enter');await click(button('添加状态变更检定'));
 await input(field('行动名称'),'合成通行操作');await input(field('检定技能'),'listen');
 await click(button('取消'));await tick();assert.equal(s.writes,0);
 await click(button('添加状态变更检定'));await input(field('行动名称'),'合成通行操作');
 await input(field('行动地点'),edge.to);await input(field('检定技能'),'listen');await input(field('检定难度'),'hard');
 await click(button('保存新检定'));await tick();
 const gate=s.doc.paths[0].conditions,place=s.doc.entities.find(e=>e.id===edge.from)!;
 const action=s.doc.actions.find(a=>a.name==='合成通行操作')!,step=action.plan.steps[0];
 assert.equal(s.writes,1);assert.equal(gate.predicate,'state');assert.equal(gate.entity,edge.from);
 assert.equal(place.initial.states[gate.key],'关闭');assert.equal(gate.value,'开启');
 assert.ok(place.states.find((st:any)=>st.key===gate.key).transitions.some(([a,b]:string[])=>a==='关闭'&&b==='开启'));
 assert.deepEqual(action.conditions.items,[{predicate:'at',location:edge.to},{...gate,value:'关闭'},{predicate:'phase',phase:before.phases[0].id,status:'current'}]);
 assert.equal(step.check.difficulty,'hard');assert.deepEqual(step.branches.success.effects,[{op:'state',args:{entity:edge.from,key:gate.key,value:'开启'}}]);
 assert.deepEqual(step.branches.failure.effects,[]);assert.deepEqual(s.doc.paths[1],before.paths[1]);assert.equal(line().getAttribute('aria-expanded'),'true');
 condition(gate);condition(action.conditions);packagePlan(action.plan);
 await click(button('编辑检定'));await input(field('检定难度'),'extreme');await click(button('保存检定'));await tick();
 assert.equal(s.doc.actions.find(a=>a.id===action.id)!.plan.steps[0].check.difficulty,'extreme');
 await key(line(),'z',{ctrlKey:true});await tick();assert.equal(s.doc.actions.find(a=>a.id===action.id)!.plan.steps[0].check.difficulty,'hard');
 await key(line(),'z',{ctrlKey:true});await tick();assert.deepEqual(s.doc.paths,before.paths);assert.deepEqual(s.doc.entities,before.entities);assert.deepEqual(s.doc.actions,before.actions);
},true,'storyboard',storyboardPathRulesFixture));

test('已有状态的通道可新增行动、把事件改为检定触发，追逐检定独立保存',async()=>workspace(async s=>{
 const before=copy(s.doc),edge=before.paths[1];
 await key(q('[data-sb-path="'+edge.id+'"]'),'Enter');
 await click(button('添加状态变更检定'));await input(field('行动名称'),'合成复位操作');await input(field('检定成功后的状态变化'),'1');
 await input(field('检定技能'),'listen');await click(button('保存新检定'));await tick();
 const action=s.doc.actions.find(a=>a.name==='合成复位操作')!;
 assert.equal(action.conditions.items[1].value,true);assert.equal(action.plan.steps[0].branches.success.effects[0].args.value,false);
 assert.deepEqual(s.doc.entities,before.entities);assert.deepEqual(s.doc.paths,before.paths);
 await click(button('改为检定触发'));await input(field('检定类型'),'attribute');await input(field('检定属性'),'dex');await click(button('保存检定'));await tick();
 const event=s.doc.events.find(e=>e.name==='重置读数')!,node=event.plan.steps[0];
 assert.equal(node.check.attribute,'dex');assert.equal(node.branches.automatic,undefined);
 assert.deepEqual(node.branches.success,before.events[0].plan.steps[0].branches.automatic);assert.deepEqual(node.branches.fumble.effects,[]);
 assert.deepEqual(event.trigger,before.events[0].trigger);assert.deepEqual(s.doc.events[1],before.events[1]);
 await click(button('编辑追逐检定'));await input(field('通行检定技能'),'');await click(button('保存追逐检定'));await tick();
 assert.equal(s.doc.encounters[0].route[0].skill,'');assert.deepEqual(s.doc.checks,before.checks);
 assert.match(aria('地点通道信息').textContent!,/阻挡路段 · 敏捷检定/);
},true,'storyboard',storyboardPathRulesFixture));

test('通道检定可使用命名联合分项和理智损失骰式，错误输入保留在面板',async()=>workspace(async s=>{
 const edge=s.doc.paths[1],original=copy(s.doc.checks.find(c=>c.name==='合成读数检定')!);
 const current=()=>s.doc.checks.find(c=>c.id===original.id)!.node;
 await key(q('[data-sb-path="'+edge.id+'"]'),'Enter');
 await click(q('.sb-path-source .sb-rule-edit'));await input(field('检定类型'),'combined');await click(button('添加检定分项'));
 await input(field('检定分项 value_2'),'attribute:int');await input(field('联合要求'),'any');await click(button('保存检定'));await tick();
 assert.deepEqual(current().check.values,{value_1:{skill:'listen'},value_2:{attribute:'int'}});assert.equal(current().check.requirement,'any');
 await click(q('.sb-path-source .sb-rule-edit'));await input(field('检定类型'),'san');await input(field('失败理智损失'),'XYZ');
 const writes=s.writes;await click(button('保存检定'));await tick();
 assert.match(q('.sb-rule-form [role=alert]').textContent!,/骰式/);assert.equal(s.writes,writes);
 assert.equal((field('失败理智损失') as HTMLInputElement).value,'XYZ');
 await input(field('失败理智损失'),'1D4');await click(button('保存检定'));await tick();
 assert.deepEqual(current().check,{kind:'san',difficulty:'regular',success_loss:'0',failure_loss:'1D4'});
 assert.deepEqual(current().branches,original.node.branches);
},true,'storyboard',storyboardPathRulesFixture));

test('连线检定结果可分别保存三种状态和描述，保留共享检定、条件及其他效果，并可整次撤销',async()=>workspace(async s=>{
 const before=copy(s.doc),edge=before.paths[1],original=before.checks.find(c=>c.name==='合成读数检定')!;
 const branches=()=>s.doc.checks.find(c=>c.id===original.id)!.node.branches;
 const line=()=>q('[data-sb-path="'+edge.id+'"]');
 await key(line(),'Enter');await click(button('编辑检定结果'));
 const legends=()=>[...q('.sb-rule-form').querySelectorAll('legend')].map(el=>el.textContent);
 assert.deepEqual(legends(),['成功','失败','大失败']);
 assert.equal((field('成功后的通道状态') as HTMLSelectElement).value,'1');
 assert.equal((field('失败后的通道状态') as HTMLSelectElement).selectedOptions[0].text,'保持原状');
 assert.equal((field('失败描述') as HTMLTextAreaElement).value,'读数保持原样。');
 await input(field('成功描述'),'取消的输入');await key(field('成功描述'),'Escape');await tick();
 assert.equal(s.attempts,0);
 await click(button('编辑检定结果'));
 await input(field('成功后的通道状态'),'0');await input(field('成功描述'),'成功后的记录。');
 await input(field('失败后的通道状态'),'3');await input(field('失败描述'),'失败后的记录。');
 await input(field('大失败后的通道状态'),'2');await input(field('大失败描述'),'大失败后的记录。');
 assert.match(q('.sb-rule-form').textContent!,/从「否」变为「受阻」/);
 await click(button('保存检定结果'));await tick();
 assert.equal(s.writes,1);
 const gate=before.entities[0],write=(value:unknown)=>({op:'state',args:{entity:gate.id,key:'mode',value}});
 assert.deepEqual(branches().success,{text:'成功后的记录。',effects:[original.node.branches.success.effects[0],{
  ...write(false),when:original.node.branches.success.effects[1].when,
 }]});
 assert.deepEqual(branches().failure,{text:'失败后的记录。',effects:[write('受阻')]});
 assert.deepEqual(branches().fumble,{text:'大失败后的记录。',effects:[write(0)]});
 assert.deepEqual(branches().push_failure,original.node.branches.push_failure);
 assert.deepEqual(s.doc.entities[0].states[0].transitions,[...gate.states[0].transitions,[false,'受阻']]);
 assert.deepEqual(s.doc.actions,before.actions);assert.deepEqual(s.doc.paths,before.paths);assert.deepEqual(s.doc.texts,before.texts);
 packagePlan({format_version:1,steps:[s.doc.checks.find(c=>c.id===original.id)!.node]});
 await key(line(),'z',{ctrlKey:true});await tick();
 assert.deepEqual(s.doc.checks,before.checks);assert.deepEqual(s.doc.entities,before.entities);
 await key(line(),'z',{ctrlKey:true,shiftKey:true});await tick();
 await render(null);await render(<App key="edited-outcomes"/>);await tick(0);await key(line(),'Enter');
 assert.equal([...mount.querySelectorAll('.sb-path-source')].filter(el=>el.textContent?.includes('大失败后的记录。')).length,2);
 await click(button('编辑检定结果'));
 assert.equal((field('大失败后的通道状态') as HTMLSelectElement).selectedOptions[0].text,'0');
 assert.equal((field('成功描述') as HTMLTextAreaElement).value,'成功后的记录。');
},true,'storyboard',storyboardPathOutcomesFixture));

test('已有检定结果缺少允许的状态变化时可就地补充，单独修改描述保留原来的状态定义',async()=>workspace(async s=>{
 const before=copy(s.doc),edge=before.paths[1];
 await key(q('[data-sb-path="'+edge.id+'"]'),'Enter');await click(button('编辑检定结果'));
 assert.match(q('.sb-outcome-fields .sb-rule-toggle').textContent!,/允许.*从「否」变为「是」/);
 await input(field('失败描述'),'保持原来的通道状态');
 await click(button('保存检定结果'));await tick();
 assert.deepEqual(s.doc.entities,before.entities);
 await click(button('编辑检定结果'));await click(q('.sb-outcome-fields input[type="checkbox"]'));
 await click(button('保存检定结果'));await tick();
 assert.deepEqual(s.doc.entities[0].states[0].transitions,[[false,true]]);
 assert.equal(s.writes,2);
},true,'storyboard',()=>storyboardPathOutcomesFixture(false)));

test('三个检定结果都保持原状时重开通道仍可继续编辑，状态修改保留共享正文引用',async()=>workspace(async s=>{
 const before=copy(s.doc),id=before.paths[1].id,source=before.checks.find(c=>c.name==='合成读数检定')!;
 const line=()=>q('[data-sb-path="'+id+'"]');
 await key(line(),'Enter');await click(button('编辑检定结果'));
 await input(field('成功后的通道状态'),'');await input(field('成功描述'),'只显示描述。');
 await click(button('保存检定结果'));await tick();
 assert.deepEqual(s.doc.checks.find(c=>c.id===source.id)!.node.branches.success,{text:'只显示描述。',effects:[]});
 await render(null);await render(<App key="neutral-outcomes"/>);await tick(0);await key(line(),'Enter');
 const card=q('.sb-path-source');
 assert.equal([...card.querySelectorAll('dd p')].filter(p=>p.textContent==='通道保持原状').length,3);
 await click(button('编辑检定结果'));await input(field('失败后的通道状态'),'0');
 await click(button('保存检定结果'));await tick();
 const failure=s.doc.checks.find(c=>c.id===source.id)!.node.branches.failure;
 assert.equal(failure.text_ref,source.node.branches.failure.text_ref);assert.equal(failure.effects[0].args.value,false);
 assert.deepEqual(s.doc.paths,before.paths);assert.deepEqual(s.doc.entities,before.entities);
},true,'storyboard',storyboardPathRulesFixture));

test('回答检定结果使用实际回答正文，并按各个通道状态原位编辑嵌套效果',async()=>workspace(async s=>{
 const before=copy(s.doc),edge=before.paths[1],source=before.checks.find(c=>c.name==='合成回答检定')!;
 await key(q('[data-sb-path="'+edge.id+'"]'),'Enter');
 const card=[...mount.querySelectorAll('.sb-path-source')].find(el=>el.querySelector('h4')?.textContent==='检定 · 合成回答检定')!;
 await click([...card.querySelectorAll('button')].find(b=>b.textContent==='编辑检定结果')!);
 assert.equal((field('成功描述') as HTMLTextAreaElement).value,before.texts[0].body);
 assert.match(q('.sb-rule-form').textContent!,/成功描述使用该对话回答的正文/);
 assert.match(q('.sb-rule-form').textContent!,/magic.invocation 成功/);
 await input(field('成功后的通道状态 · 合成地点 A的通行标记'),'');
 await input(field('成功后的通道状态 · 合成地点 B的指示灯'),'0');
 await input(field('成功描述'),'回答的新正文。');await input(field('大失败描述'),'未能得到回答。');
 await click(button('保存检定结果'));await tick();
 assert.equal(s.writes,1);
 const node=s.doc.checks.find(c=>c.id===source.id)!.node,expected=copy(source.node.branches.success.effects);
 const nested=expected[0].args.parameters.on_success;nested.splice(0,1);nested[1].args.value='暗';
 assert.deepEqual(node.branches.success.effects,expected);
 assert.deepEqual(node.branches.failure,source.node.branches.failure);
 assert.deepEqual(node.branches.fumble,{text:'未能得到回答。',effects:[]});
 assert.equal(s.doc.answers[0].body,'回答的新正文。');assert.equal(s.doc.answers[0].body_ref,undefined);
 assert.deepEqual(s.doc.texts,before.texts);assert.deepEqual(s.doc.entities,before.entities);assert.deepEqual(s.doc.paths,before.paths);
 packagePlan({format_version:1,steps:[node]});
},true,'storyboard',storyboardAnswerOutcomesFixture));

test('本幕设置保存、取消和清除起点，按小时显示跨日时刻',async()=>workspace(async s=>{
 const settings=()=>click(q('.sb-phase.active button'));
 const original=copy(s.doc.storyboards[0].origin);
 await settings();await input(field('起点天数'),'3');await click(aria('关闭对话框'));
 await settings();assert.equal((field('起点天数') as HTMLInputElement).value,String(original.day));
 await input(field('起点天数'),'3');await click(button('保存本幕时间'));await tick();
 assert.deepEqual(s.doc.storyboards[0].origin,{...original,day:3});
 await seek(90);assert.match(q('.sb-current-time').textContent||'',/00:30/);
 await settings();await click(button('清除具体时间'));await click(button('保存本幕时间'));await tick();
 assert.equal(s.doc.storyboards[0].origin,null);assert.equal(q('.sb-current-time').textContent,'+1h30m');
}));

test('已设终点的标尺每两分钟占十像素，滚动保留游标和幕边界',async()=>workspace(async s=>{
 const setEnd=async(end:number)=>{
  await click(q('.sb-phase.active button'));await input(field('距本幕起点的分钟数'),String(end));await click(button('保存本幕时间'));
 };
 const ticks=()=>Array.from(mount.querySelectorAll('.sb-time-tick span'),el=>el.textContent);
 const slider=()=>q('[role=slider]');
 await setEnd(17);
 assert.equal(slider().getAttribute('aria-valuemax'),'17');
 assert.deepEqual(ticks(),['23:00','23:17']);
 assert.equal((q('.sb-ruler-row') as HTMLElement).style.width,'85px');
 assert.doesNotMatch(q('.sb-ruler').textContent??'',/幕结束/);
 await key(slider(),'ArrowRight');assert.equal(slider().getAttribute('aria-valuenow'),'17');
 await key(slider(),'ArrowLeft',{shiftKey:true});assert.equal(slider().getAttribute('aria-valuenow'),'0');
 await pointer(q('.sb-ruler'),'pointerdown',45,0);await pointer(q('.sb-ruler'),'pointerup',45,0);
 assert.equal(slider().getAttribute('aria-valuenow'),'9');
 await pointer(q('.sb-ruler'),'pointerdown',350,0);await pointer(q('.sb-ruler'),'pointermove',-700,0);await pointer(q('.sb-ruler'),'pointerup',-700,0);
 assert.equal(ticks()[0],'23:00');assert.equal(ticks().at(-1),'23:17');
 await click(q('.sb-current-time'));await input(field('距本幕起点的分钟数'),'18');
 assert.ok(button('定位').disabled);await click(aria('关闭对话框'));
 await setEnd(320);
 const scroll=aria('时间轴滚动区域') as HTMLElement;
 assert.equal((q('.sb-timeline-surface') as HTMLElement).style.width,'1600px');
 assert.equal(scroll.scrollLeft,900);
 await seek(210);
 await act(async()=>{scroll.scrollLeft=480;scroll.dispatchEvent(new Event('scroll'));});
 assert.equal(slider().getAttribute('aria-valuenow'),'210');
 assert.equal((q('.sb-playhead') as HTMLElement).style.left,'570px');
 await pointer(q('.sb-playhead'),'pointerdown',570,0);await pointer(q('.sb-ruler'),'pointermove',580,0);await pointer(q('.sb-ruler'),'pointerup',580,0);
 assert.equal(slider().getAttribute('aria-valuenow'),'212');
 await click(aria('第 2 幕：合成幕 B'));await click(aria('第 1 幕：合成幕 A'));
 assert.equal((aria('时间轴滚动区域') as HTMLElement).scrollLeft,480);
 await setEnd(0);assert.deepEqual(ticks(),['23:00']);assert.equal(slider().getAttribute('aria-valuenow'),'0');
}));

test('结束时间独立保存幕结束时间，与已有同刻标记共存、跨幕隔离、重开、清除和撤销',async()=>workspace(async s=>{
 await seek(90);assert.equal(mount.querySelector('.sb-time-toolbar [aria-label="结束时间"]'),null);
 await click(q('.sb-phase.active button'));await click(button('使用当前游标'));
 assert.equal((field('距本幕起点的分钟数') as HTMLInputElement).value,'90');
 await click(button('保存本幕时间'));await tick();assert.equal(s.doc.storyboards[0].end_minute,90);assert.ok(s.doc.storyboard_markers.some(m=>m.at_minute===90));
 assert.equal(q('[role=slider]').getAttribute('aria-valuemax'),'90');
 await click(aria('第 2 幕：合成幕 B'));assert.notEqual(q('[role=slider]').getAttribute('aria-valuemax'),'90');await click(aria('第 1 幕：合成幕 A'));
 await render(null);await render(<App key="end-reopen"/>);await tick(0);
 await click(q('.sb-phase.active button'));assert.equal((field('距本幕起点的分钟数') as HTMLInputElement).value,'90');
 await input(field('距本幕起点的分钟数'),'-1');assert.equal((button('保存本幕时间') as HTMLButtonElement).disabled,true);
 await input(field('距本幕起点的分钟数'),'120');await click(button('保存本幕时间'));await tick();assert.equal(s.doc.storyboards[0].end_minute,120);
 await click(q('.sb-phase.active button'));await click(button('清除结束时间'));await click(button('保存本幕时间'));await tick();assert.equal(s.doc.storyboards[0].end_minute,null);
 await key(q('.sb-root'),'z',{ctrlKey:true});await tick();assert.equal(s.doc.storyboards[0].end_minute,120);
},true,'storyboard',storyboardMarkedFixture));

 test('角色卡片只显示名字，点击在右侧查看随游标变化的已发生行动',async()=>workspace(async s=>{
 const before=copy(s.doc);
 assert.equal(aria('角色：合成角色 A').textContent,'合成角色 A');
 assert.equal(mount.querySelector('.sb-inspector'),null);
 await click(aria('角色：合成角色 A'));
 assert.ok(aria('角色详细信息'));
 assert.match(aria('角色详细信息').textContent||'',/暂无行动记录/);
 await seek(90);
 const details=aria('角色详细信息');
 assert.match(details.textContent||'',/合成行动 A/);assert.match(details.textContent||'',/合成行动 B/);
 assert.ok(!details.textContent?.includes('合成未来行动'));
 await click(aria('关闭记录编辑'));
 await click(aria('查看角色详情 合成角色 A'));assert.ok(aria('角色详细信息'));
 await tick();assert.equal(s.writes,0);assert.deepEqual(s.doc,before);
 }));

test('角色信息标签展示当前角色的属性、技能并保留详细信息中的输入',async()=>workspace(async s=>{
 const panel=()=>q('.sb-inspector [role="tabpanel"]:not([hidden])');
 const stats=()=>Array.from(panel().querySelectorAll('dl>div'),row=>
  [row.querySelector('dt')?.textContent,row.querySelector('dd')?.textContent]);

 await click(aria('查看角色详情 合成角色 A'));
 assert.deepEqual(Array.from(aria('角色信息').querySelectorAll('[role="tab"]'),tab=>tab.textContent),['详细信息','属性','技能']);
 await click(button('新增对话'));await input(field('台词'),'保留的输入');
 await click(button('属性'));
 assert.deepEqual(stats(),[['力量','0'],['敏捷','2D6+4'],['外貌','不适用']]);
 assert.equal(button('属性').getAttribute('aria-controls'),panel().id);
 await key(button('属性'),'ArrowRight');
 assert.equal(document.activeElement,button('技能'));
 assert.equal(button('技能').getAttribute('aria-selected'),'true');
 assert.deepEqual(stats(),[['聆听','0'],['synthetic_specialty','47']]);
 await key(button('技能'),'Home');
 assert.equal((field('台词') as HTMLTextAreaElement).value,'保留的输入');
 assert.ok(panel().contains(field('台词')));

 await click(aria('查看角色详情 合成角色 B'));
 await click(button('属性'));assert.equal(panel().textContent,'暂无属性');
 await click(button('技能'));assert.equal(panel().textContent,'暂无技能');
 await click(aria('地点：合成地点 A'));
 assert.equal(mount.querySelector('.sb-inspector [role="tablist"]'),null);
 await tick();assert.equal(s.attempts,0);
},true,'storyboard',storyboardActorStatsFixture));

test('并发行动从同一时刻播放，暂停保留剩余时间，空档跳过且全程零写入',async t=>{
 const prototype=dom.window.HTMLElement.prototype;
 const bounds=prototype.getBoundingClientRect;
 t.mock.method(prototype,'getBoundingClientRect',function(this:HTMLElement){
  const rect=bounds.call(this);
  return this.classList.contains('sb-timeline-scroll')?{...rect,width:210,right:210}:rect;
 });
 await workspace(async s=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:0});
  const elapse=async (ms:number)=>{await act(async()=>t.mock.timers.tick(ms));};
  const minute=()=>q('[role=slider]').getAttribute('aria-valuenow');
  const playback=()=>q('.sb-playback').textContent;
  await seek(10);
  await click(aria('播放'));
  assert.equal(minute(),'60');
  assert.ok(q('.sb-connections path'));
  assert.equal(aria('角色：合成角色 A').getAttribute('data-status'),'active');
  assert.match(playback()!,/首个标记.*合成角色 A.*合成行动 A/);
  await elapse(1000);
  await click(aria('暂停'));
  await elapse(10000);
  assert.match(playback()!,/合成行动 A/);
  await click(aria('继续'));
  assert.equal(q('.sb-playback').querySelectorAll('.sb-playback-line').length,3);
  await elapse(999);assert.equal(minute(),'60');
  await elapse(1);assert.equal(minute(),'61');
  await elapse(16000);assert.equal(minute(),'69');
  await elapse(2000);
  assert.equal(minute(),'120');
  assert.equal(mount.querySelector('.sb-connections path'),null);
  assert.match(playback()!,/末尾标记.*此时间点没有行动/);
  await elapse(999);
  assert.match(playback()!,/末尾标记/);
  await elapse(1);
  assert.equal(playback(),'播放完成');
  assert.equal(minute(),'120');
  await click(aria('播放'));
  assert.equal(minute(),'60');
  assert.match(playback()!,/合成行动 A/);
  await click(aria('停止'));
  await elapse(3000);
  assert.equal(minute(),'60');
  assert.equal(mount.querySelector('.sb-playback'),null);
  assert.equal(s.attempts,0);
 },true,'storyboard',storyboardPlaybackFixture);
});

test('手动定位、切幕、进入创建表单和离开故事板都清理播放计时器',async t=>workspace(async s=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:0});
 const elapse=async()=>{await act(async()=>t.mock.timers.tick(3000));};
 const minute=()=>q('[role=slider]').getAttribute('aria-valuenow');
 await click(aria('播放'));
 await seek(60);
 await elapse();
 assert.equal(minute(),'60');
 assert.equal(mount.querySelector('.sb-playback'),null);
 await click(aria('播放'));
 await click(aria('第 2 幕：合成幕 B'));
 await elapse();
 assert.equal(minute(),'0');
 assert.ok((aria('播放') as HTMLButtonElement).disabled);
 await click(aria('第 1 幕：合成幕 A'));
 await click(aria('播放'));
 await click(storage('location'));assert.equal(q('.sb-storage-drawer header + button').textContent,'新增地点');await click(button('新增地点'));
 await elapse();
 assert.equal(mount.querySelector('.sb-playback'),null);
 await click(aria('关闭对话框'));
 await click(aria('播放'));
 await click(aria('返回模组列表'));
 await elapse();
 await click(q('.module-card'));
 assert.equal(minute(),'60');
 assert.equal(mount.querySelector('.sb-playback'),null);
 assert.equal(s.attempts,0);
},true,'storyboard',storyboardPlaybackFixture));

test('角色聚集到当前地点，相邻组互相避让，回看时复现布局且不写入',async()=>workspace(async s=>{
 const origin=(el:HTMLElement)=>({x:parseFloat(el.style.left),y:parseFloat(el.style.top)});
 const center=(name:string)=>{const p=origin(aria('角色：合成角色 '+name) as HTMLElement);return {x:p.x+100,y:p.y+150};};
 const place=(name:string)=>origin(aria('地点：合成地点 '+name).parentElement!);
 const distance=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
 const paths=()=>[...mount.querySelectorAll('.sb-connections path[data-actor]')].map(path=>path.getAttribute('d')!);
 assert.equal(paths().length,1);
 await seek(60);
 const actors=['A','B','C'].map(center);
 for(const [i,actor] of actors.entries()){
  assert.ok(distance(actor,place('A'))<distance(actor,place('B')));
  for(const other of actors.slice(0,i))assert.ok(Math.abs(actor.x-other.x)>220||Math.abs(actor.y-other.y)>320);
 }
 assert.equal(paths().length,3);
 assert.ok(paths().every(path=>/^M [^MLHV]+ L [^MLHV]+$/.test(path)));
 const canvas=q('.sb-canvas');
 await click(aria('恢复百分之百缩放'));
 await pointer(aria('移动角色 合成角色 A'),'pointerdown',0,0);
 await pointer(canvas,'pointermove',-70,0);
 assert.ok(Math.abs(center('A').x-(actors[0].x-70))<.01);
 await pointer(canvas,'pointerup',-70,0);
 const dropped=center('A');assert.ok(Math.abs(dropped.x-(actors[0].x-70))<.01);
 await seek(90);
 assert.ok(distance(place('A'),place('B'))>600);
 for(const name of ['A','B','C']){
  const own=name==='A'?'B':'A',other=own==='A'?'B':'A';
  assert.ok(distance(center(name),place(own))+100<distance(center(name),place(other)));
 }
 assert.equal(paths().length,3);
 await seek(120);
 assert.deepEqual(center('A'),{x:300,y:450});
 await seek(60);
 assert.ok(Math.abs(center('A').x-dropped.x)<.01&&Math.abs(center('A').y-dropped.y)<.01);
 assert.equal(s.attempts,0);
},true,'storyboard',storyboardRingFixture));

test('播放换地点连续移动并可暂停；拖动沿途排开邻卡，站位按地点保留',async t=>{
 const frames=new Map<number,FrameRequestCallback>();
 let sequence=0,now=0;
 t.mock.method(window,'requestAnimationFrame',(callback:FrameRequestCallback)=>{frames.set(++sequence,callback);return sequence;});
 t.mock.method(window,'cancelAnimationFrame',(id:number)=>{frames.delete(id);});
 const advanceFrames=async(count:number)=>act(async()=>{
  for(let i=0;i<count;i++){
   now+=16;
   const pending=[...frames.values()];frames.clear();pending.forEach(callback=>callback(now));
  }
 });
 await workspace(async s=>{
  const point=(name:string)=>{
   const {style}=aria('角色：合成角色 '+name) as HTMLElement;
   return {x:parseFloat(style.left),y:parseFloat(style.top)};
  };
  const path=()=>q('.sb-connections path').getAttribute('d');
  await seek(90);const end=point('A');await seek(60);const start=point('A');
  t.mock.timers.enable({apis:['setTimeout','Date'],now:0});
  await click(aria('播放'));
  await act(async()=>t.mock.timers.tick(20000));
  assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'90');
  assert.deepEqual(point('A'),start);
  const firstLine=path();await advanceFrames(8);
  assert.ok(point('A').x>start.x&&point('A').x<end.x);
  assert.notEqual(path(),firstLine);
  await click(aria('暂停'));const paused=point('A');await advanceFrames(60);assert.deepEqual(point('A'),paused);
  await click(aria('继续'));await advanceFrames(120);assert.deepEqual(point('A'),end);
  await seek(60);
  await click(aria('恢复百分之百缩放'));
  const a=point('A'),c=point('C'),canvas=q('.sb-canvas'),dx=c.x-a.x-35,dy=c.y-a.y;
  await pointer(aria('查看角色详情 合成角色 A'),'pointerdown',0,0);
  await pointer(canvas,'pointermove',dx,dy);
  const held=point('A');await advanceFrames(12);
  assert.deepEqual(point('A'),held);
  assert.ok(point('C').x-c.x>20);
  await pointer(canvas,'pointerup',dx,dy);await advanceFrames(120);
  const settled=point('A');assert.ok(Math.abs(settled.x-a.x)>100);
  await seek(90);assert.deepEqual(point('A'),end);
  await seek(60);assert.deepEqual(point('A'),settled);
  assert.equal(s.attempts,0);
 },true,'storyboard',storyboardRingFixture);
});

test('轨道按实际分钟对齐：独立交谈、多轮同时发言、备选及幕边界',async()=>workspace(async s=>{
 const bars=(selector:string)=>Array.from(mount.querySelectorAll<HTMLElement>(selector));
 const talks=bars('.dialogue .sb-activity-bar');
 const actions=bars('.action .sb-activity-bar');
 assert.equal(talks.length,4);
 const common=talks.find(el=>el.title.startsWith('合成交谈｜'))!;
 assert.equal(common.style.left,'35%');assert.equal(common.style.width,'25%');
 const other=talks.find(el=>el.title.startsWith('同时的另一段交谈'))!;
 assert.equal(other.style.left,'35%');assert.notEqual(other.parentElement,common.parentElement);
 const alternatives=talks.filter(el=>el.classList.contains('option'));
 assert.equal(alternatives.length,2);assert.ok(alternatives.every(el=>el.style.left==='60%'&&el.style.width==='10%'));
 assert.notEqual(alternatives[0].parentElement,alternatives[1].parentElement);
 assert.equal(actions.length,2);
 assert.equal(actions[0].style.left,'50%');assert.equal(actions[0].style.width,'50%');
 assert.equal(actions[1].style.left,'90%');assert.equal(actions[1].style.width,'10%');
 assert.match(actions[1].title,/10 分钟/);assert.notEqual(actions[0].parentElement,actions[1].parentElement);
 const aBranch=alternatives.find(el=>el.title.includes('甲路线'))!;
 const bBranch=alternatives.find(el=>el.title.includes('乙路线'))!;
 const matches=()=>bars('.sb-activity-bar[data-actor-match="true"]');
 assert.equal(mount.querySelector('[data-actor-match]'),null);
 await click(aria('移动角色 合成角色 A'));
 assert.deepEqual(new Set(matches()),new Set([common,other,aBranch,actions[0]]));
 await click(aria('移动角色 合成角色 B'));
 // B listens to A's branch and speaks in the common conversation and B's branch.
 assert.deepEqual(new Set(matches()),new Set([common,aBranch,bBranch,actions[1]]));
 assert.equal(actions[0].dataset.actorMatch,'false');
 await click(aria('地点：合成地点 A'));
 assert.equal(mount.querySelector('[data-actor-match]'),null);
 assert.equal(common.tagName,'BUTTON');
 await click(common);
 assert.equal(q('dialog h2').textContent,'编辑对白');
 const lines=()=>Array.from(mount.querySelectorAll<HTMLTextAreaElement>('dialog li textarea'));
 assert.deepEqual(lines().map(el=>el.value),['甲发言','乙同时发言','乙再回答']);
 assert.deepEqual(bars('dialog li strong').map(el=>el.textContent),['合成角色 A','合成角色 B','合成角色 B']);
 await input(lines()[0],'未保存的修改');await click(button('取消'));assert.equal(document.activeElement,common);
 await click(alternatives.find(el=>el.title.includes('甲路线'))!);
 assert.deepEqual(lines().map(el=>el.value),['甲的分支']);
 await click(aria('关闭对话框'));
 await click(actions[1]);assert.equal(q('dialog h2').textContent,'编辑行动');
 assert.equal(q('dialog h3').textContent,'合成角色 B');
 assert.equal((field('行动正文') as HTMLTextAreaElement).value,'合成行动 B');
 assert.match(q('dialog .sb-detail-time').textContent!,/10 分钟/);
 assert.equal(s.writes,0);
 await input(field('行动正文'),'修改行动');await input(field('发生分钟'),'8');
 await input(field('行动耗时（分钟）'),'9');assert.equal(button('保存记录').disabled,true);
 await input(field('行动耗时（分钟）'),'11');await click(button('保存记录'));
 assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'0');
 await click(common);assert.equal(lines()[0].value,'甲发言');
 await input(lines()[2],'修改后的回答');
 const duration=q('dialog li:nth-child(2) input');
 await input(duration,'');assert.equal(button('保存对白').disabled,true);
 await input(duration,'4');await click(button('保存对白'));await tick();
 assert.equal(mount.querySelector('dialog'),null);
 await render(null);await render(<App key="timed-reopen"/>);await tick(0);
 const updatedAction=bars('.action .sb-activity-bar').find(el=>el.title.includes('修改行动'))!;
 assert.equal(updatedAction.style.left,'40%');assert.match(updatedAction.title,/11 分钟/);
 const updatedTalk=bars('.dialogue .sb-activity-bar').find(el=>el.title.startsWith('合成交谈｜'))!;
 assert.equal(updatedTalk.style.width,'30%');await click(updatedTalk);
 assert.deepEqual(lines().map(el=>el.value),['甲发言','乙同时发言','修改后的回答']);
 assert.equal((q('dialog li:nth-child(2) input') as HTMLInputElement).value,'4');
 assert.equal(bars('.sb-activity-bar').length,6);
},true,'storyboard',()=>{
 const d=storyboardDialogueFixture();d.storyboards[0].end_minute=20;
 const speech=d.storyboard_cues.filter(c=>c.kind==='dialogue');
 speech[1].duration_minutes=3;
 speech.find(c=>c.branch==='甲路线')!.listeners=[d.entities[2].id];
 d.storyboard_cues.push({...speech[0],id:'simultaneous-talk',scene:'同时的另一段交谈',round:3});
 const actions=d.storyboard_cues.filter(c=>c.kind==='action');
 actions[0].at_minute=10;delete actions[0].duration_minutes;
 actions[1].node=speech[1].node;actions[1].at_minute=18;actions[1].duration_minutes=4;
 return d;
}));

test('对白播放自动推进轮次并支持手选分支',async t=>{
 await workspace(async s=>{
  const bubbles=()=>Array.from(mount.querySelectorAll('.sb-speech-text'),el=>el.textContent);
  const active=()=>Array.from(mount.querySelectorAll('.sb-actor[data-status=active]'),el=>el.getAttribute('aria-label'));
  await seek(7);assert.deepEqual(bubbles(),['甲发言','乙同时发言']);
  assert.deepEqual(active(),['角色：合成角色 A','角色：合成角色 B']);
  assert.doesNotMatch(q('.sb-bottom-bar').textContent??'',/下一轮|上一轮|下一组对话|查看分支|重看对白/);
  t.mock.timers.enable({apis:['setTimeout','Date'],now:0});
  const elapse=async(ms:number)=>{await act(async()=>t.mock.timers.tick(ms));};
  await click(aria('播放'));assert.equal(bubbles().length,2);
  await click(aria('暂停'));await elapse(8000);assert.equal(bubbles().length,2);
  await click(aria('继续'));await elapse(3999);assert.deepEqual(bubbles(),['甲发言','乙同时发言']);await elapse(1);assert.deepEqual(bubbles(),['乙再回答']);
  await elapse(3000);await elapse(20000);assert.deepEqual(bubbles(),[]);
  await click(button('甲路线'));assert.deepEqual(bubbles(),['甲的分支']);
  await elapse(4000);assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'60');
  await elapse(20000);await elapse(20000);assert.equal(q('.sb-playback').textContent,'播放完成');
  assert.equal(s.attempts,0);
 },true,'storyboard',storyboardDialogueFixture);
});

test('作者可在角色面板新建、接续和修改对白',async()=>workspace(async s=>{
 await click(aria('编辑角色记录 合成角色 A'));await click(button('新增对话'));
 await input(field('交谈名称'),'合成交谈');await input(field('台词'),'先问一句');assert.equal((field('对白耗时（分钟）') as HTMLInputElement).value,'2');await input(field('对白耗时（分钟）'),'5');await click(button('保存对白'));await tick();
 const first=s.doc.storyboard_cues.find(c=>c.kind==='dialogue')!;
 assert.equal(first.duration_minutes,5);assert.equal(first.round,1);assert.equal(first.text,'先问一句');
 await click(button('新增对话'));await input(field('交谈名称'),'合成交谈');await input(field('台词'),'另一人回答');
 await input(field('说话角色'),s.doc.entities[2].id);await click(button('下一轮发言'));
 await click(button('保存对白'));await tick();
 assert.deepEqual(s.doc.storyboard_cues.filter(c=>c.kind==='dialogue').map(c=>c.round),[1,2]);
 const dialogue=[...mount.querySelectorAll('.sb-cue-list li')].find(el=>el.textContent?.includes('先问一句'))!;
 await click([...dialogue.querySelectorAll('button')].find(b=>b.textContent==='编辑')!);
 await input(field('台词'),'修改后的发言');await click(button('保存对白'));await tick();
 assert.equal(s.doc.storyboard_cues.find(c=>c.id===first.id)?.text,'修改后的发言');
}));

test('时间轴合并相邻分支，显示对白选项和线路，裁去幕结束后的分支',async()=>workspace(async s=>{
 const icons=mount.querySelectorAll('.sb-timeline-branch');
 assert.equal(icons.length,1);
 const icon=icons[0];
 assert.equal(icon.textContent,'4');
 assert.equal(icon.getAttribute('data-branch-kind'),'mixed');
 assert.ok(icon.querySelector('.sb-branch-icon-route'));
 assert.ok(icon.querySelector('.sb-branch-icon-dialogue'));
 assert.match(icon.getAttribute('title')!,/甲路线.*乙路线/);
 assert.doesNotMatch(icon.getAttribute('title')!,/幕外线/);
 await click(icon);
 assert.equal(q('dialog h2').textContent,'时间轴分支');
 assert.deepEqual([...mount.querySelectorAll('.sb-dialogue-branches .sb-branch-row>button>span')].map(el=>el.textContent),['跳过（不显示分支对白）','甲路线','乙路线']);
 assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'0');
 assert.equal(s.writes,0);
 await click(q('.sb-marker-branches .sb-branch-row:nth-child(2)>button'));
 assert.equal(mount.querySelector('dialog'),null);
 assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'8');
 assert.equal(q('.sb-active-track').textContent,'合成旁线');
 await click(aria('第 2 幕：合成幕 B'));
 assert.equal(mount.querySelector('.sb-timeline-branch'),null);
},true,'storyboard',()=>{
 const d=storyboardDialogueFixture(),board=d.storyboards[0];
 board.end_minute=120;
 for(const [at,name] of [[8,'合成旁线'],[121,'幕外线']] as const){
  d.storyboard_markers.push({id:'synthetic-branch-'+at,storyboard:board.id,at_minute:at,name:'选择线路',branches:[{target:name,condition:{kind:'always'}}]});
 }
 return d;
}));

test('时间轴对白分支使用独立图标，支持点击切换静态预览且不写档',async()=>workspace(async s=>{
 const icon=q('.sb-timeline-branch');
 assert.equal(icon.getAttribute('data-branch-kind'),'dialogue');
 assert.equal(icon.querySelector('.sb-branch-icon-route'),null);
 assert.ok(icon.querySelector('.sb-branch-icon-dialogue'));
 const pickDialogue=(name:string)=>click([...mount.querySelectorAll('.sb-dialogue-branches .sb-branch-row>button')].find(b=>b.querySelector('span')?.textContent===name)!);
 await click(icon);
 assert.equal(q('.sb-dialogue-branches .sb-branch-row>button').getAttribute('aria-pressed'),'true');
 await pickDialogue('甲路线');
 assert.equal(mount.querySelector('dialog'),null);
 assert.equal(q('[role=slider]').getAttribute('aria-valuenow'),'11');
 assert.equal(q('.sb-speech').textContent,'甲的分支');
 assert.equal(mount.querySelectorAll('.sb-activity-bar.option[data-branch-selected="true"]').length,1);
 assert.equal(mount.querySelectorAll('.sb-activity-bar.option[data-branch-selected="false"]').length,1);
 assert.equal(s.writes,0);
 await click(aria('第 2 幕：合成幕 B'));await click(aria('第 1 幕：合成幕 A'));
 assert.equal(q('.sb-speech').textContent,'甲的分支');
 await click(q('.sb-timeline-branch'));
 assert.equal([...mount.querySelectorAll('.sb-dialogue-branches .sb-branch-row>button')].find(b=>b.querySelector('span')?.textContent==='甲路线')?.getAttribute('aria-pressed'),'true');
 await pickDialogue('乙路线');
 assert.equal(q('.sb-speech').textContent,'乙的分支');
 await click(q('.sb-timeline-branch'));
 await pickDialogue('跳过（不显示分支对白）');
 assert.equal(mount.querySelector('.sb-speech'),null);
 assert.equal(s.writes,0);
},true,'storyboard',storyboardDialogueFixture));

test('定位时刻支持已有时间点的分支条件，切换线路后可重开预览',async()=>workspace(async s=>{
 await click(q('.sb-current-time'));await input(field('距本幕起点的分钟数'),'60');
 async function add(name:string,kind:string){
  await click(button('添加分支'));await input(field('线路名称'),name);
  await input(field('分支条件'),kind);
  if(kind==='item')await input(aria('条件物品'),s.doc.entities.find(e=>e.kind==='item')!.id);
  if(kind==='check')await input(aria('条件检定'),s.doc.checks[0].id);
  await click(button('保存分支'));
 }
 await add('旁线','item');await add('属性线','attribute');await add('检定线','check');
 assert.match(q('.sb-branch-list').textContent!,/玩家持有「物品」/);
 assert.match(q('.sb-branch-list').textContent!,/玩家力量 ≥ 50/);
 assert.match(q('.sb-branch-list').textContent!,/检定通过/);
 const pick=(name:string)=>click([...mount.querySelectorAll('.sb-branch-row>button:first-child')].find(b=>b.querySelector('span')?.textContent===name)!);
 await pick('旁线');
 assert.equal(q('.sb-active-track').textContent,'旁线');
 await tick();
 await render(null);await render(<App key="route-reopen"/>);await tick(0);
 await seek(90);assert.equal(q('.sb-active-track').textContent,'旁线');
 await click(q('.sb-current-time'));assert.equal(mount.querySelector('.sb-marker-branches'),null);
 await input(field('距本幕起点的分钟数'),'60');await pick('主线');
 await seek(90);assert.equal(q('.sb-active-track').textContent,'主线');
 await click(q('.sb-current-time'));assert.ok(q('.sb-marker-branches'));
 assert.equal(s.doc.storyboard_markers.length,2);
},true,'storyboard',storyboardMarkedFixture));

test('角色状态随时间回放，死亡和异常优先于正在发言，恢复后再次高亮',async()=>workspace(async s=>{
 const status=(name:string)=>aria('角色：合成角色 '+name).getAttribute('data-status');
 const record=async (at:number,value:string)=>{
  await input(field('距本幕起点的分钟数'),String(at));
  await input(field('角色状态'),value);
  await click(button('记录状态变化'));await tick();
 };
 assert.equal(status('A'),'abnormal');assert.equal(status('B'),'dead');
 await click(aria('编辑角色记录 合成角色 A'));
 await record(7,'dead');await record(8,'normal');
 await click(aria('关闭记录编辑'));
 const writes=s.writes;
 await seek(7);assert.equal(status('A'),'dead');assert.equal(status('B'),'dead');
 assert.equal(mount.querySelectorAll('.sb-speech').length,2);
 await seek(8);assert.equal(status('A'),'active');
 await seek(60);assert.equal(status('A'),'active');
 await seek(6);assert.equal(status('A'),'abnormal');
 assert.equal(s.writes,writes);
},true,'storyboard',()=>{
 const d=storyboardDialogueFixture();
 d.entities[1].initial={consciousness:'unconscious'};d.entities[2].initial={death_state:'dead'};
 return d;
}));

test('插件重开恢复当前幕，失效的幕回到首幕',async()=>workspace(async s=>{
 const phase=()=>new URLSearchParams(window.location.hash.split('?')[1]).get('phase');
 const [first,second]=s.doc.phases;
 assert.equal(phase(),first.id);
 await click(aria('第 2 幕：合成幕 B'));assert.equal(phase(),second.id);
 await render(null);await render(<App key="phase-reopen"/>);await tick(0);
 assert.equal(aria('第 2 幕：合成幕 B').getAttribute('aria-current'),'step');
 await click(aria('返回模组列表'));assert.equal(phase(),null);
 await render(null);
 window.history.replaceState(null,'','#/modules/'+s.doc.id+'/storyboard?phase=missing');
 await render(<App key="old-phase-bookmark"/>);await tick(0);
 assert.equal(window.location.pathname,'/solo-trpg-storyboard/panel.html');
 assert.equal(aria('第 1 幕：合成幕 A').getAttribute('aria-current'),'step');
 assert.equal(phase(),first.id);assert.equal(s.attempts,0);
}));

test('总览容纳所有在场角色，首轮对白不抢镜，手动视角可恢复或返回总览',async()=>workspace(async s=>{
 const transform=()=> (q('.sb-world') as HTMLElement).style.transform;
 const assertOverview=()=>{
  const {x,y,scale}=canvasView();
  assert.ok(scale>0&&scale<1);
  for(const card of mount.querySelectorAll<HTMLElement>('.sb-actor')){
   const left=x+parseFloat(card.style.left)*scale,top=y+parseFloat(card.style.top)*scale;
   assert.ok(left>=0&&left+200*scale<=1280);
   assert.ok(top>=0&&top+300*scale<=800);
  }
 };
 assert.ok(q('.sb-speech'));assertOverview();
 const initial=transform();await click(aria('定位对白'));assert.notEqual(transform(),initial);
 await click(aria('适应画布'));assert.equal(transform(),initial);
 await click(aria('放大画布'));const manual=transform();
 await click(aria('第 2 幕：合成幕 B'));await click(aria('第 1 幕：合成幕 A'));
 assert.equal(transform(),manual);assert.equal(s.attempts,0);
},true,'storyboard',()=>{
 const d=storyboardDialogueFixture();
 for(const cue of d.storyboard_cues)if(cue.kind==='dialogue')cue.at_minute=0;
 d.entities.push({...copy(d.entities[2]),id:'distant-actor',name:'远处角色'});
 d.storyboard_nodes.push({...copy(d.storyboard_nodes[0]),id:'distant-node',entity:'distant-actor',position:{x:-2400,y:1800}});
 return d;
}));

test('地点预览随游标变化并保存分时描述',async()=>workspace(async s=>{
 const sceneFile='/solo-trpg-storyboard/api/modules/'+s.doc.id+'/files/scene-file';
 assert.equal(aria('地点：合成地点 A').querySelector('img')?.getAttribute('src'),sceneFile);
 assert.ok(aria('地点：合成地点 B').querySelector('svg'));
 await click(aria('地点：合成地点 A'));
 assert.match(aria('场景预览').textContent??'',/合成角色 A/);
 assert.equal(q('.sb-scene-image').getAttribute('src'),sceneFile);
 await seek(45);await input(field('从游标时刻起的场景描述'),'合成时段描述');
 await click(button('保存此刻描述'));await tick();
 assert.equal(s.doc.storyboard_cues.find(c=>c.kind==='scene')?.at_minute,45);
 await seek(44);assert.doesNotMatch(q('.sb-scene-preview .markdown').textContent??'',/合成时段描述/);
 await seek(45);assert.match(q('.sb-scene-preview .markdown').textContent??'',/合成时段描述/);
 await seek(90);assert.match(aria('场景预览').textContent??'',/此时没有在场 NPC/);
 await click(aria('关闭记录编辑'));assert.equal(mount.querySelector('[aria-label="行动耗时"]'),null);
 await click(aria('编辑角色记录 合成角色 A'));
 assert.equal((field('行动耗时（分钟）') as HTMLInputElement).value,'10');
},true,'storyboard',storyboardTimingFixture));

test('真相入口可新建、取消、恢复线索真相，并和地点分时描述联动',async()=>workspace(async s=>{
 await click(button('真相'));await click(button('新增真相'));
 assert.ok(button('创建真相').disabled);
 await input(field('标题'),'合成事实');await input(field('实际发生的事'),'独立事实正文');
 await click(button('创建真相'));await tick();
 const row=s.doc.information.find(r=>r.name==='合成事实')!;
 assert.equal(row.truth,'独立事实正文');
 const rowButton=(title:string,action:string)=>{
  const item=[...mount.querySelectorAll('.truth-list>li')].find(el=>el.querySelector('h3')?.textContent===title);
  const target=[...(item?.querySelectorAll('button')??[])].find(el=>el.textContent===action);assert.ok(target,action);return target;
 };
 await click(rowButton('合成事实','取消真相'));await tick();
 assert.equal(s.doc.information.find(r=>r.id===row.id)?.truth_fields.includes('truth'),false);
 await click(rowButton('合成事实','设为真相'));await tick();
 assert.equal(s.doc.information.find(r=>r.id===row.id)?.truth_fields.includes('truth'),true);
 assert.equal(s.doc.information.find(r=>r.id===row.id)?.text,row.text);
 await click(rowButton('合成事实','补充线索'));await input(field('调查员可能获知的事'),'同一线索的证词');
 await click(button('保存修改'));await tick();
 assert.equal(s.doc.texts.find(t=>t.id===row.text)?.body,'同一线索的证词');
 assert.equal(s.doc.information.find(r=>r.id===row.id)?.truth,'独立事实正文');
 await click(aria('关闭对话框'));await click(aria('地点：合成地点 A'));await seek(45);
 await input(field('从游标时刻起的场景描述'),'此刻的事实');
 await click(q('.sb-scene-preview input[type=checkbox]'));await click(button('保存此刻描述'));await tick();
 assert.equal(s.doc.storyboard_cues.find(c=>c.kind==='scene')?.is_truth,true);
 assert.match(aria('场景真相').textContent!,/此刻的事实/);
 await click(button('真相'));await click(rowButton('合成地点 A','取消真相'));await tick();
 await click(aria('关闭对话框'));
 assert.equal(mount.querySelector('[aria-label="场景真相"]'),null);
 assert.equal(q('.sb-scene-preview .markdown').textContent,'此刻的事实');
 await key(q('.sb-root'),'z',{ctrlKey:true});await tick();
 assert.match(aria('场景真相').textContent!,/此刻的事实/);
 await render(null);await render(<App/>);await tick(0);await click(button('真相'));
 assert.match(q('.truth-list').textContent!,/此刻的事实/);
}));

test('导出面板通过快照版本启动预览，重新打开仍可查看二维码并关闭服务',async()=>workspace(async s=>{
 const previous=globalThis.fetch,origin='http://192.0.2.1:17832',url=origin+'/?key=fixture';
 let live=false;
 globalThis.fetch=async(resource,init)=>{
   if(String(resource).endsWith('/preview')){
     if(init?.method==='POST'){
       assert.deepEqual(JSON.parse(String(init.body)),{port:17832,address:'192.0.2.1'});
       assert.equal(new Headers(init.headers).get('if-match'),'"'+s.rev+'"');live=true;
     }else if(init?.method==='DELETE')live=false;
     return Response.json({url:live?url:null,addresses:['192.0.2.1'],
       notes:live?['/endings/0/priority · 结局优先级缺失，本次使用 0。']:[],
       adjustments:live?{placeholderActors:1,manualExits:2,unplaced:3,dependents:1}:null,
       endings:live?{skipped:['快照结局'],playable:0}:null});
   }
   return previous(resource,init);
 };
 await click(aria('导出模组'));await click(button('模组预览'));
 assert.equal((field('局域网地址') as HTMLInputElement).value,'192.0.2.1');
 assert.deepEqual([...q('.preview-endpoint').children].map(el=>el.textContent),['局域网地址',':','端口号']);
 assert.equal((field('端口号') as HTMLInputElement).value,'17832');
 await click(button('启动'));
 assert.equal(q('dialog a').getAttribute('href'),url);assert.ok(aria('模组预览访问二维码'));
 await click(aria('关闭对话框'));await click(aria('导出模组'));await click(button('模组预览'));
 const compatibility=q('dialog details') as HTMLDetailsElement;
 assert.equal(compatibility.open,false);
 assert.equal(q('dialog details summary').textContent,'模组兼容调整');
 assert.equal(q('dialog figcaption').textContent,'同局域网下扫码打开，或打开预览地址');
 await click(q('dialog details summary'));
 assert.equal(compatibility.open,true);
 const suggestions=[...compatibility.querySelectorAll('li>details')];
 assert.equal(suggestions.length,6);
 assert.ok(suggestions.every(el=>!el.hasAttribute('open') && el.querySelector('summary')?.textContent==='修复建议'));
 const first=suggestions[0]!;
 await click(first.querySelector('summary')!);
 assert.ok(first.hasAttribute('open') && suggestions.slice(1).every(el=>!el.hasAttribute('open')));
 const prompt=first.querySelector('textarea')!;
 assert.ok(prompt.readOnly && prompt.value.includes(s.doc.id));
 assert.match(prompt.value,/\/endings\/0\/priority/);
 assert.match(prompt.value,/互不重复的整数/);
 assert.doesNotMatch(prompt.value,/局域网|key=fixture|尚未放置/);
 const exitPrompt=suggestions.find(el=>el.querySelector('textarea')!.value.includes('exit.condition'));
 assert.ok(exitPrompt);
 await click(first.querySelector('button')!);
 assert.equal(prompt.selectionEnd-prompt.selectionStart,prompt.value.length);
 assert.match(first.querySelector('[role=status]')!.textContent!,/已选中/);
 let copied='';
 const originalClipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard');
 try{
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(value:string)=>{copied=value;}}});
   await click(first.querySelector('button')!);
   assert.equal(copied,prompt.value);
   assert.match(first.querySelector('[role=status]')!.textContent!,/已复制/);
 }finally{
   if(originalClipboard)Object.defineProperty(navigator,'clipboard',originalClipboard);
   else Reflect.deleteProperty(navigator,'clipboard');
 }
 await click(first.querySelector('summary')!);assert.equal(first.hasAttribute('open'),false);
 assert.match(compatibility.textContent!,/3 个对象尚未放置/);
 assert.match(compatibility.textContent!,/本次试玩已跳过 1 个尚未设置触发条件的结局：快照结局/);
 await click(button('关闭服务'));assert.equal(live,false);assert.ok(button('启动'));
 assert.equal(mount.querySelector('dialog svg[role="img"]'),null);
}));
test('先选导出格式，取消不生成文件，确认后直接写入所选文件',async()=>workspace(async s=>{
 const {exportName}=await import('../shared/export-format');
 const {unzipSync}=await import('fflate');
 const base=exportName(s.doc.title,new Date());
 assert.equal(exportName('合成模组',new Date(2026,0,2)),'合成模组_20260102');
 const choices:{startIn:string;suggestedName:string}[]=[];
 let cancel=true,closed=false;
 const output:Blob[]=[];
 Object.defineProperty(window,'showSaveFilePicker',{configurable:true,value:async(options:typeof choices[number])=>{
  choices.push(options);
  if(cancel)throw new DOMException('用户取消','AbortError');
  return {name:'所选文件.zip',createWritable:async()=>({
   write:async(blob:Blob)=>{output.push(blob);},close:async()=>{closed=true;},
  })};
 }});
 try{
  await click(aria('导出模组'));
  assert.equal((field('导出格式') as HTMLSelectElement).value,'pdf');
  assert.equal((field('PDF 范围') as HTMLSelectElement).value,'whole');
  assert.match(q('dialog').textContent!,/56.6 MB/);
  assert.equal(choices.length,0);
  await input(field('导出格式'),'markdown');
  assert.ok(button('导出'));
  await input(field('导出格式'),'pdf');
  await click(button('下载字体'));
  await tick();
  await click(button('导出'));
  await input(field('PDF 范围'),'phases');
  await click(button('导出'));
  assert.equal(output.length,0);
  assert.equal(mount.querySelector('dialog [role="alert"]'),null);
  await input(field('导出格式'),'markdown');
  assert.ok(!mount.querySelector('dialog')!.textContent!.includes('PDF 范围'));
  cancel=false;
  await click(button('导出'));
  for(let i=0;i<100&&!closed;i++)await tick(20);
  assert.ok(closed,mount.querySelector('dialog')?.textContent??'');
  assert.equal(output.length,1);
  assert.deepEqual(choices.map(c=>[c.startIn,c.suggestedName]),[
   ['downloads',base+'.pdf'],['downloads',base+'.zip'],['downloads',base+'.zip'],
  ]);
  const entries=unzipSync(new Uint8Array(await output[0].arrayBuffer()));
  assert.deepEqual(Object.keys(entries).sort(),['assets/',base+'.md'].sort());
  assert.match(mount.textContent!,/已保存 所选文件.zip/);
 }finally{Reflect.deleteProperty(window,'showSaveFilePicker');}
}));
test('从检定分支设置战斗，保存后重新打开并保留剧情去向',async()=>workspace(async s=>{
  await click(aria('本幕战斗与追逐'));await input(field('剧情触发点'),s.doc.checks[0].id+'-failure');
  await click(button('添加战斗'));await input(field('遭遇名称'),'合成交涉');
  const npc=[...mount.querySelectorAll('.enc-check')].find(el=>el.textContent==='合成角色 A')!;
  await click(npc.querySelector('input')!);await click(button('结束与后续'));
  await click(q('.enc-outcome-head>button'));await input(field('接回剧情'),'scene');await input(field('后续场景'),s.doc.entities[4].id);
  await click(button('保存战斗'));assert.equal(s.writes,1);
  const saved=s.doc.encounters[0];assert.equal(saved.kind,'combat');assert.equal(saved.trigger.branch,'failure');assert.equal(saved.outcomes[0].next.location,s.doc.entities[4].id);
  await render(null);await render(<App key="encounter-reopen"/>);await tick(0);
  await click(aria('本幕战斗与追逐'));await click(button('合成交涉'));
  assert.equal((field('遭遇名称') as HTMLInputElement).value,'合成交涉');
  assert.match(q('.enc-results').textContent!,/进入场景 · 合成地点 B/);
}));
test('追逐画布将新通道和遭遇一次保存，取消草稿不会写入',async()=>workspace(async s=>{
  await click(aria('本幕战斗与追逐'));await click(button('添加追逐'));await click(button('取消'));assert.equal(s.writes,0);
  await input(field('剧情触发点'),'offer');await click(button('添加追逐'));await input(field('遭遇名称'),'合成路线');
  await input(field('玩家可见的行动名称'),'跟上');await input(field('通道终点'),s.doc.entities[4].id);
  await click(button('新建单向通道并加入路线'));await input(field('路段障碍'),'barrier');
  const npc=[...mount.querySelectorAll('.enc-check')].find(el=>el.textContent==='合成角色 B')!;
  await click(npc.querySelector('input')!);await input(field('合成角色 B起点'),s.doc.entities[4].id);
  assert.equal(s.writes,0);await click(button('保存追逐'));assert.equal(s.writes,1);
  const saved=s.doc.encounters[0];assert.equal(saved.route[0].path,s.doc.paths[0].id);assert.equal(saved.route[0].kind,'barrier');assert.equal(saved.participants[1].role,'fugitive');
  await click(button('合成路线'));assert.equal((field('路段障碍') as HTMLSelectElement).value,'barrier');
}));

test('草稿 GET、故事板编辑、撤销和 PUT 保留整数与浮点的原始数值类型',async()=>workspace(async s=>{
 const exact=()=>stringifyDraft([...s.doc.endings.map(ending=>ending.priority),s.doc.entities[0].properties.scale]);
 const expected='[-9223372036854775808,9223372036854775807,1.0]';
 assert.equal(exact(),expected);
 await seek(120);
 const drag=aria('移动角色 合成角色 A'),canvas=q('.sb-canvas');
 await pointer(drag,'pointerdown',0,0);await pointer(canvas,'pointermove',200,0);await pointer(canvas,'pointerup',200,0);await tick();
 assert.equal(s.writes,1);assert.equal(exact(),expected);
 await key(canvas,'z',{ctrlKey:true});await tick();
 assert.equal(s.writes,2);assert.equal(exact(),expected);
},true,'storyboard',()=>{
 const d=storyboardFixture();
 d.entities[0].properties={...d.entities[0].properties,scale:parseDraft('1.0')};
 d.endings=[-9223372036854775808n,9223372036854775807n].map(priority=>({id:crypto.randomUUID(),priority}));
 return d;
}));

test('故事板右上角设置菜单提供 danger 配色的删除模组入口，须输入完整模组名称二次确认后删除',async()=>workspace(async s=>{
 await click(aria('Config'));
 const trigger=q('#editor-commands .editor-commands-danger button.btn.danger') as HTMLButtonElement;
 assert.equal(trigger.textContent,'删除模组');
 await click(trigger);
 const dialog=q('dialog[open]');
 assert.match(dialog.textContent??'',new RegExp('永久删除.*'+s.doc.title));
 const confirmBtn=button('确认删除模组') as HTMLButtonElement;
 assert.equal(confirmBtn.classList.contains('danger'),true);
 assert.equal(confirmBtn.disabled,true);
 await input(field('模组名称'),s.doc.title.slice(0,-1));
 assert.equal(confirmBtn.disabled,true);
 await input(field('模组名称'),s.doc.title+' ');
 assert.equal(confirmBtn.disabled,true);
 await input(field('模组名称'),s.doc.title);
 assert.equal(confirmBtn.disabled,false);
 s.fail=true;
 await click(confirmBtn);await tick(0);
 assert.equal(s.deleted,false);
 assert.ok(mount.querySelector('dialog[open]'));
 assert.match(q('dialog[open] [role="alert"]').textContent??'',/合成删除失败/);
 s.fail=false;
 await click(confirmBtn);await tick(0);
 assert.equal(s.deleted,true);
 assert.equal(mount.querySelector('dialog[open]'),null);
 assert.ok(mount.querySelector('.module-home'));
 assert.equal(mount.querySelector('#editor-commands .editor-commands-danger'),null);
 assert.match(q('.toast').textContent??'',new RegExp('已删除模组.*'+s.doc.title));
 assert.match(q('.home-state').textContent??'',/暂无模组/);
}));

test('地点 16:9 背景图按 actions[].hotspot 百分比渲染热区，支持点选摆放自动限定地点、拖动调整、自检提醒、换图提示与详情编辑',async()=>workspace(async s=>{
 const loc=s.doc.entities[0];
 const readAction=s.doc.actions.find(a=>a.name==='合成读数')!;
 const resetAction=s.doc.actions.find(a=>a.name==='合成复位')!;
 const moveAction=s.doc.actions.find(a=>a.name==='前往别处')!;
 const mockFrame=(frame:HTMLElement,rect={left:100,top:200,width:400,height:225})=>{
  frame.getBoundingClientRect=()=>({x:rect.left,y:rect.top,left:rect.left,top:rect.top,right:rect.left+rect.width,bottom:rect.top+rect.height,width:rect.width,height:rect.height,toJSON(){return {};}});
 };

 await click(aria('地点：合成地点 A'));
 const frame=q('.sb-scene-stage-frame') as HTMLElement;
 mockFrame(frame);

 // Existing hotspot renders at exact percentage (71%, 46%), movement action is excluded from picker
 const readPin=()=>q(`[data-hotspot-action="${readAction.id}"]`) as HTMLElement;
 assert.equal(readPin().style.left,'71%');
 assert.equal(readPin().style.top,'46%');
 assert.equal(readPin().querySelector('.sb-scene-pin-label')?.textContent,'合成读数');
 const picker=aria('选择要标注到背景图的行动') as HTMLSelectElement;
 assert.equal([...picker.options].some(o=>o.value===moveAction.id),false);

 // Click-to-place resetAction: computes 0–100% coordinate and auto-scopes visibility to loc.id
 await input(picker,resetAction.id);
 assert.ok(frame.classList.contains('is-placing'));
 assert.ok(mount.querySelector('.sb-scene-safe-area'));
 // Click at (200, 290) in rect (left:100, top:200, width:400, height:225) -> x=25%, y=40%
 await act(async()=>{
  frame.dispatchEvent(new dom.window.MouseEvent('click',{clientX:200,clientY:290,button:0,detail:1,bubbles:true,cancelable:true}));
 });
 await tick();
 assert.equal(s.writes,1);
 const savedReset=s.doc.actions.find(a=>a.id===resetAction.id)!;
 assert.deepEqual(savedReset.hotspot,{x:25,y:40});
 assert.deepEqual(savedReset.visibility,{predicate:'at',location:loc.id});
 const resetPin=()=>q(`[data-hotspot-action="${resetAction.id}"]`) as HTMLElement;
 assert.equal(resetPin().style.left,'25%');
 assert.equal(resetPin().style.top,'40%');

 // Drag hotspot pin close to readPin (<10% overlap) and verify zero writes during move, suppressed click, and overlap warning
 await pointer(resetPin(),'pointerdown',200,290);
 await pointer(frame,'pointermove',364,299); // x=66%, y=44% (within 10% of 71%, 46%)
 assert.equal(resetPin().style.left,'66%');
 assert.equal(resetPin().style.top,'44%');
 assert.equal(s.writes,1);
 await pointer(frame,'pointerup',364,299);
 await act(async()=>{
  resetPin().dispatchEvent(new dom.window.MouseEvent('click',{clientX:364,clientY:299,button:0,detail:1,bubbles:true,cancelable:true}));
 });
 await tick();
 assert.equal(s.writes,2);
 assert.deepEqual(s.doc.actions.find(a=>a.id===resetAction.id)?.hotspot,{x:66,y:44});
 assert.equal(mount.querySelector('[aria-label="交互对象详情"]'),null);
 assert.match(aria('热区自检提示').textContent??'',/间距不足 10%/);

 // Keyboard nudge (Shift+ArrowLeft -> -5%) and undo
 await key(resetPin(),'ArrowLeft',{shiftKey:true});
 await tick();
 assert.deepEqual(s.doc.actions.find(a=>a.id===resetAction.id)?.hotspot,{x:61,y:44});
 await key(q('.sb-canvas'),'z',{ctrlKey:true});
 await tick();
 assert.deepEqual(s.doc.actions.find(a=>a.id===resetAction.id)?.hotspot,{x:66,y:44});

 // Replacing location scene_image_asset shows hotspot review notice
 await click(q('.sb-scene-preview > details > summary'));
 const scenePicker=aria('场景配图') as HTMLSelectElement;
 const secondAsset=s.doc.assets.find(a=>a.name==='替换场景图')!;
 await input(scenePicker,secondAsset.id);
 await tick();
 assert.match(q('.sb-hotspot-notice').textContent??'',/背景图已更换，请核对并更新本场景下 2 个热区坐标/);
 await click(button('已知晓'));
 assert.equal(mount.querySelector('.sb-hotspot-notice'),null);

 // Expanded modal supports manual X/Y editing (including safe-margin warning) and clearing
 await click(button('放大定位'));
 const dialog=q('dialog[open]');
 assert.equal(dialog.querySelectorAll('[data-hotspot-action]').length,2);
 await input(aria(resetAction.name+' X 坐标'),'4');
 await input(aria(resetAction.name+' Y 坐标'),'40');
 const resetRow=[...dialog.querySelectorAll('.sb-scene-coord-row')].find(el=>el.textContent?.includes(resetAction.name))!;
 await click(resetRow.querySelector('button[type="submit"]')!);
 await tick();
 assert.deepEqual(s.doc.actions.find(a=>a.id===resetAction.id)?.hotspot,{x:4,y:40});
 assert.match(dialog.querySelector('[aria-label="热区自检提示"]')?.textContent??'',/安全边距/);
 await click(aria('清除热区 '+resetAction.name));
 await tick();
 assert.equal(s.doc.actions.find(a=>a.id===resetAction.id)?.hotspot,undefined);
 await click(aria('关闭对话框'));

 // Clicking hotspot pin opens subject ObjectInspector where ActionHotspotForm edits & clears hotspot
 await click(readPin());
 assert.ok(aria('交互对象详情'));
 assert.match(aria('对象操作').textContent??'',/合成读数 · 热区 \(71%, 46%\)/);
 const readSummary=[...mount.querySelectorAll('.sb-object-operations li summary')].find(el=>el.textContent?.includes('合成读数'))!;
 await click(readSummary);
 await input(aria('合成读数 热区 X'),'52.5');
 await input(aria('合成读数 热区 Y'),'38.5');
 await click(button('保存热区'));
 await tick();
 assert.deepEqual(s.doc.actions.find(a=>a.id===readAction.id)?.hotspot,{x:52.5,y:38.5});
 await click(aria('清除热区 合成读数'));
 await tick();
 assert.equal(s.doc.actions.find(a=>a.id===readAction.id)?.hotspot,undefined);
},true,'storyboard',()=>{
 const d=storyboardObjectsFixture();
 const loc=d.entities[0],other=d.entities[4];
 const secondImg={id:crypto.randomUUID(),file_id:'scene-image-2',name:'替换场景图',note:'',mime:'image/png',size:12,status:'ready'};
 d.assets.push(secondImg);
 loc.scene_image_asset=d.assets[0].id;
 const readAction=d.actions.find(a=>a.name==='合成读数')!;
 readAction.visibility={predicate:'at',location:loc.id};
 readAction.hotspot={x:71,y:46};
 d.actions.push({
  id:crypto.randomUUID(),key:'r_move_test',name:'前往别处',subject:loc.id,
  phase_scope:{mode:'all'},visibility:{predicate:'at',location:loc.id},conditions:{predicate:'always'},
  plan:{format_version:1,steps:[{key:'move',label:'',branches:{automatic:{text:'离开',effects:[{op:'move',args:{destination:other.id}}]}}}]},
 });
 return d;
}));
