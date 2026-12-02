import test from 'node:test';
import assert from 'node:assert/strict';
import {strFromU8,unzipSync} from 'fflate';
import {buildExport} from '../../src/export-bundle.js';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {manuscript} from '../../shared/export-manuscript.js';
import {exportChangesFixture,exportFixture,exportOrderFixture} from '../fixtures/module-export.js';
import {openEditorStore} from '../../server-ts/local.js';
import {createApp} from '../../server-ts/app.js';
import {revision} from '../../server-ts/store.js';
import {recordTemplate} from '../../server-ts/document-edits.js';
import {object,list} from '../../../packages/contracts/json-data.js';

function sceneTitles(markdown:string) {
  return [...markdown.matchAll(/^### (.+)$/gm)].map(match=>match[1]);
}
function sceneBody(markdown:string,title:string) {
  const heading='\n### '+title+'\n';
  assert.ok(markdown.includes(heading),title);
  return markdown.split(heading)[1]!.split(/^#{1,3} /m)[0]!;
}

test('整本和分幕从调查员当前位置找最近的下一站，并补齐岔路、无标距和独立地点',()=>{
  const {doc}=exportOrderFixture();
  const titles=['起点','近端','内间','侧间','远端','附室','独立地点','单向入口','幕内其他内容','信息丙'];
  for(const layout of ['whole','phases'] as const){
    const [chapter]=manuscript(doc,layout,()=>'',new Map());
    assert.deepEqual(sceneTitles(chapter!.markdown),titles);
    const entry=sceneBody(chapter!.markdown,'起点'),near=sceneBody(chapter!.markdown,'近端');
    const sequence=['起点的描述','开场所见','#### 场景对象','物件 · 物件甲','转动物件','能力结果',
      '物品 · 物品乙','细看物品','起点检定','起点物品结果','信息 · 信息丙','可发现的细节',
      '#### NPC 与对话','NPC · 角色乙','对话 · 询问来意','对话判断','**成功**　角色的成功回答','**失败**　普通失败',
      '#### 调查员行动与检定','勘察四周','场景检定结果','地点关联的行动','地点关联结果',
      '场景变化 · 第 1 分钟','对话 · 初遇','时间轴对白','调查员接话','场景变化 · 第 3 分钟','角色乙离开这里'];
    let end=0;
    for(const label of sequence){
      const at=entry.indexOf(label,end);
      assert.ok(at>=end,'顺序或内容不符 '+label);
      end=at+label.length;
    }
    assert.doesNotMatch(entry,/近处物品结果|近端的补充回答|侧间结果|守密人的补充/);
    assert.equal(chapter!.markdown.split('起点物品结果').length,2);
    assert.equal(chapter!.markdown.split('可发现的细节').length,2);
    assert.equal(chapter!.markdown.split('角色的成功回答').length,2);
    assert.match(near,/物品 · 物品乙[\s\S]*近处检定[\s\S]*近处物品结果[\s\S]*NPC · 角色乙[\s\S]*近端的补充回答/);
    assert.match(sceneBody(chapter!.markdown,'侧间'),/侧间结果/);
    assert.match(sceneBody(chapter!.markdown,'幕内其他内容'),/未定位容器[\s\S]*事件结果/);
  }
});

test('先展开可调查的对象，随后按各自的时间、线路和触发条件写变化及其对象、人物和对白',()=>{
  const doc=exportChangesFixture();
  for(const layout of ['whole','phases'] as const){
    const text=sceneBody(manuscript(doc,layout,()=>'',new Map())[0]!.markdown,'采样区');
    const [opening,...changes]=text.split(/^#### 场景变化 · /m);
    assert.match(opening!,/台面上放着仪器。[\s\S]*初始刻度为零。[\s\S]*物件 · 刻度盘[\s\S]*读取刻度[\s\S]*读数清晰。[\s\S]*物品 · 读数卡[\s\S]*发现条件 · 「读取刻度」成功后[\s\S]*翻看卡片[\s\S]*背面有刻度表。/);
    assert.doesNotMatch(opening!,/NPC 与对话|记录员|复核员|探头|采样完成|蓝灯|支线灯光/);
    assert.equal(changes.length,6);
    const [early,arrive,independent,alternative,later,conditional]=changes;
    assert.match(early!,/^第 4 分钟[\s\S]*指针轻轻摆动。/);
    assert.match(arrive!,/^第 12 分钟[\s\S]*事件 · 交接开始[\s\S]*触发条件 · .*调查员位于采样区.*工作模式 = 就绪[\s\S]*蓝灯亮起。[\s\S]*还有一张空表。[\s\S]*物件 · 探头[\s\S]*接上探头[\s\S]*读数稳定。[\s\S]*NPC · 记录员[\s\S]*记录员的资料[\s\S]*对话 · 交接[\s\S]*开始记录。/);
    assert.match(independent!,/^第 12 分钟[\s\S]*独立信号[\s\S]*另一盏灯熄灭。/);
    assert.match(alternative!,/^第 12 分钟 · 线路「支线」[\s\S]*支线灯光。/);
    assert.match(later!,/^第 16 分钟[\s\S]*采样完成。/);
    assert.match(conditional!,/完成「读取刻度」后[\s\S]*触发条件 · 失败[\s\S]*NPC · 复核员[\s\S]*请求复核[\s\S]*复核完成。/);
    for(const passage of ['蓝灯亮起。','开始记录。','另一盏灯熄灭。','复核员的资料'])assert.equal(text.split(passage).length,2,passage);
  }
});

test('以幕起点换算世界时间，并用事件的到场地点归属没有定位记录的对白',()=>{
  const fixture=exportChangesFixture();
  const draft={...fixture,start:{...fixture.start,phase:'first',time:{day:1,minute_of_day:110}},
    phases:[{id:'first',name:'前幕'},...fixture.phases],
    storyboards:fixture.storyboards.map(b=>({...b,origin:{day:1,minute_of_day:120}})),
    placements:fixture.placements.filter(p=>p.entity!=='visitor'),
    storyboard_cues:fixture.storyboard_cues.filter(c=>c.kind!=='location').map(c=>({...c,at_minute:c.at_minute===12?2:c.at_minute})),
  };
  const text=manuscript(draft,'phases',()=>'',new Map())[1]!.markdown;
  const arrival=sceneBody(text,'采样区').split('#### 场景变化 · 第 2 分钟')[1]!;
  assert.match(arrival,/交接开始[\s\S]*蓝灯亮起。[\s\S]*NPC · 记录员[\s\S]*对话 · 交接[\s\S]*开始记录。/);
  assert.equal(text.split('开始记录。').length,2);
});

test('每幕使用开场时调查员的位置和本幕地点，距离相同按作者顺序，未分幕和缺起点也能导出',()=>{
  const {doc,path,location}=exportOrderFixture();
  const scoped=(id:string,name:string,phases:string[])=>({...location(id,name),phase_scope:{mode:'selected',phase_ids:phases}});
  const draft={...doc,phases:[...doc.phases,{id:'next',name:'第二幕'}],
    entities:[scoped('b','乙',['phase','next']),scoped('a','甲',['phase','next']),scoped('c','丙',['phase','next']),
      scoped('only','只在首幕',['phase']),...doc.entities.filter(e=>e.id==='reader')],
    start:{location:'a',actor:'reader'},paths:[path('a','c',0),path('a','b',0)],
    storyboards:[...doc.storyboards,{id:'next-board',phase:'next'}],
    storyboard_nodes:[...doc.storyboard_nodes,{id:'new-reader',entity:'reader',storyboard:'next-board'}],
    storyboard_cues:[{id:'start-next',node:'new-reader',kind:'location',at_minute:0,location:'c'}],
  };
  const [first,second]=manuscript(draft,'phases',()=>'',new Map());
  assert.deepEqual(sceneTitles(first!.markdown).slice(0,4),['甲','乙','丙','只在首幕']);
  assert.deepEqual(sceneTitles(second!.markdown).slice(0,3),['丙','甲','乙']);
  assert.doesNotMatch(second!.markdown,/### 只在首幕/);

  const sparse={entities:[location('b','乙'),location('c','丙'),location('a','甲')],start:{location:'a'},
    paths:[path('a','b',9007199254740993n),path('a','c',9007199254740992n)]};
  assert.deepEqual(sceneTitles(manuscript(sparse,'whole',()=>'',new Map())[0]!.markdown),['甲','丙','乙']);
  assert.deepEqual(sceneTitles(manuscript({...sparse,start:{},paths:[]},'whole',()=>'',new Map())[0]!.markdown),['乙','丙','甲']);
});

test('两种分幕方式保留阅读顺序、行动耗时、检定分支和全书唯一的配图',()=>{
  const {doc}=exportFixture();
  for(const layout of ['whole','phases'] as const){
    const chapters=manuscript(doc,layout,()=> 'assets/scene.png',new Map([['spot_hidden','侦查']]));
    assert.equal(chapters.length,layout==='whole'?1:2);
    assert.equal(new Set(chapters.map(c=>c.name)).size,chapters.length);
    const text=chapters.map(c=>c.markdown).join('\n');
    assert.equal(text.split('](assets/scene.png)').length,2);
    assert.match(text,/\*\*对话 · 询问\*\*\n\n> \*\*合成角色\*\*　第一句。[\s\S]*第二句。/);
    assert.doesNotMatch(text,/预估3分钟/);
    assert.match(text,/行动 · 查看物品（预估5分钟）/);
    assert.match(text,/物品交互 · 合成物品[\s\S]*侦查（常规难度）[\s\S]*大失败\*\*　纸张破损/);
    assert.match(chapters.at(-1)!.markdown,/下一幕正文/);
  }
});
test('导出接口拒绝过期版本，并能下载无幕草稿的离线 Markdown 包',async()=>{
  const root=await mkdtemp(join(tmpdir(),'export-api-')),store=openEditorStore(':memory:');
  try{
    const doc=store.create('离线导出','通用接口','初始地点'),app=createApp(store,root);
    const url='http://nacha.internal/api/modules/'+doc.id+'/exports';
    const blob=await buildExport(doc,[],[],'markdown','phases',async()=>{throw Error('意外的附件读取');});
    const post=(rev:string,body:BodyInit=blob)=>app.request(url+'?format=markdown&layout=phases',{method:'POST',headers:{host:'nacha.internal','content-type':blob.type,'if-match':rev},body});
    assert.equal((await post(revision(doc),'invalid')).status,422);
    assert.equal((await post('stale')).status,409);
    const result=await post(revision(doc));assert.equal(result.status,200);
    const {filename}=await result.json();
    const response=await app.request(url+'/'+encodeURIComponent(filename),{headers:{host:'nacha.internal'}});
    assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'application/zip');
    const entries=unzipSync(new Uint8Array(await response.arrayBuffer()));
    assert.match(strFromU8(entries['01 模组正文.md']!),/### 初始地点/);
  }finally{store.close();await rm(root,{recursive:true,force:true});}
});

test('Markdown 包在文末单列真相，普通正文、共享引用和附件按各自用途导出',async()=>{
  const {doc,asset}=exportFixture(), location=list(doc.entities).map(object).find(e=>e.kind==='location')!;
  const node=list(doc.storyboard_nodes).map(object).find(n=>n.entity===location.id)!;
  const publicText=recordTemplate('texts',{body:'可能获知的证词'});
  const photo='![细节](/api/modules/'+doc.id+'/files/'+asset.file_id+' "正文插图")';
  const info=recordTemplate('information',{text:publicText.id!,truth:'实际经过\n\n'+photo});
  doc.texts=[publicText];doc.information=[info];doc.opening='开场 {{content:'+info.id+'}}';
  location.description='地点实际情况';location.description_is_truth=true;
  const cue=recordTemplate('storyboard_cues',{kind:'scene',node:node.id!,at_minute:4,track:'甲线',text:'时刻实际情况',is_truth:true});
  list(doc.storyboard_cues).push(cue);
  async function exportMd(){
    const zip=await buildExport(doc,[{id:String(asset.file_id),mime:'image/png'}],[],'markdown','whole',async()=>new Uint8Array([1,2]));
    const files=unzipSync(new Uint8Array(await zip.arrayBuffer()));
    assert.ok(files['assets/'+asset.file_id+'.png']);
    return strFromU8(files[Object.keys(files).find(k=>k.endsWith('.md'))!]!).split('\n## 真相（守密人）\n');
  }
  const [publicPart,actual]=await exportMd();
  assert.match(publicPart!,/开场 可能获知的证词/);
  assert.doesNotMatch(publicPart!,/实际经过|地点实际情况|时刻实际情况/);
  assert.match(actual!,/实际经过\n\n!\[细节\]\(assets\//);assert.match(actual!,/地点实际情况/);
  assert.match(actual!,/甲线 · \+4 分钟[\s\S]*时刻实际情况/);
  info.truth_fields=['text'];location.description_is_truth=false;cue.is_truth=false;
  const [switched,truth]=await exportMd();
  assert.match(switched!,/开场 实际经过/);assert.match(switched!,/时刻实际情况/);
  assert.doesNotMatch(switched!,/可能获知的证词/);assert.match(truth!,/可能获知的证词/);
});

test('正式 PDF 将行动、检定和首个结果同页排版，每项结果完整换页',async()=>{
  const {pdfPaginationFixture}=await import('../fixtures/module-export.js');
  const {pdfRenderer}=await import('../../server-ts/export-pdf.js');
  const {fixtureFontPaths}=await import('../fixtures/pdf-fonts.js');
  const renderPdf=pdfRenderer(fixtureFontPaths);
  const {extractPdf}=await import('../../server-ts/pdf.js');
  const doc=pdfPaginationFixture();
  const blob=await buildExport(doc,[],[],'pdf','whole',async()=>{throw Error('unexpected image');},renderPdf);
  const pages=(await extractPdf(new Uint8Array(await blob.arrayBuffer()))).map(s=>s.replace(/\s/g,''));
  assert.ok(pages.length>2);
  for(const [i,action] of doc.actions.entries()){
    const page=pages.find(s=>s.includes(action.name))!;
    assert.ok(page?.includes('首项结束'+i+'号。'));
    const block=page.slice(page.indexOf(action.name),page.indexOf('首项开始'+i+'号。'));
    assert.match(block,/检定.*智力/);
    const other=pages.find(s=>s.includes('次项开始'+i+'号。'))!;
    assert.ok(other?.includes('次项结束'+i+'号。'));
  }
});
