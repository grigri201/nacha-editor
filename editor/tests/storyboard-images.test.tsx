import test from 'node:test';
import assert from 'node:assert/strict';
import {strFromU8,unzipSync} from 'fflate';
import {applyImage,imageTargets,prepareImage,type ImageTarget} from '../shared/storyboard-images';
import {record} from '../src/model';
import {buildExport} from '../src/export-bundle';
import {pdfLayout} from '../src/export-pdf-layout';
import {storyboardFixture} from './fixtures/storyboard';
import {pixel} from './fixtures/generated-image';

function setup(){
 const d=storyboardFixture(), view={id:'view',phase:d.phases[0].id,minute:7,selected:d.entities[1].id};
 const file={id:crypto.randomUUID(),name:'sample.png',size:pixel.length,mime:'image/png',status:'image'};
 const args=(target:ImageTarget,opts={})=>({view_id:view.id,module_id:d.id,target,file,...opts});
 return {d,view,file,args};
}
test('查询选中角色，依用途绑定、复用、导出，并保留指定段落位置',async()=>{
 const {d,view,args,file}=setup();
 const actor=imageTargets(d,view,{purpose:'portrait',selected:true}).targets[0];
 assert.equal(actor.target.id,view.selected);
 const targets=[actor.target,...(['location','item','answer_body'] as const).map(purpose=>imageTargets(d,view,{purpose}).targets[0].target)];
 for(const target of targets)applyImage(d,view,args(target));
 const shared=record('texts',{name:'段落',body:'第一段。\n\n发现信封。\n\n第三段。'});
 const phase=d.phases[0];d.texts.push(shared);delete phase.body;phase.body_ref=shared.id;
 for(const target of [{purpose:'phase_body',id:phase.id},{purpose:'shared_body',id:shared.id}] as const){
  const options=args(target,{after:'信封',alt:'证物 [A]'});
  applyImage(d,view,options);applyImage(d,view,options);
  if(target.purpose==='phase_body'){assert.equal(phase.body_ref,undefined);assert.doesNotMatch(shared.body,/!\[/);}
 }
 const url='/api/modules/'+d.id+'/files/'+file.id;
 assert.equal(phase.body.split(url).length,2);assert.match(phase.body,/信封。\n\n!\[[\s\S]*\n\n第三段/);
 assert.equal(d.assets.length,1);
 assert.throws(()=>prepareImage(d,{...view,id:'other'},args(actor.target)),/重新读取/);
 const reads:string[]=[];
 const blob=await buildExport(d,[file],[],'markdown','whole',async id=>{reads.push(id);return pixel;});
 const zip=unzipSync(new Uint8Array(await blob.arrayBuffer()));
 const path='assets/'+file.id+'.png',md=strFromU8(zip[Object.keys(zip).find(k=>k.endsWith('.md'))!]);
 assert.deepEqual(reads,[file.id]);assert.deepEqual(Buffer.from(zip[path]),pixel);
 assert.ok(md.includes('### 段落'));assert.ok(md.includes('物品 · 物品**\n\n![物品]('+path+')'));
 assert.match(md,/发现信封。\n\n!\[/);assert.ok(!md.includes('/api/modules/'));
 const pdf=await pdfLayout(md,new Map([[path,{...file,path,bytes:pixel}]]),async()=>'data:image/png;base64,'+pixel.toString('base64'));
 assert.ok(Object.keys(pdf.images!).length);assert.match(JSON.stringify(pdf.content),/"image":/);
});
test('场景按选定线路继承，重试不会增加时间点；歧义锚点先返回候选',()=>{
 const {d,view,args}=setup(),place=d.entities[0],phase=view.phase;
 const node=d.storyboard_nodes.find(n=>n.entity===place.id)!;
 d.storyboard_cues.push(record('storyboard_cues',{node:node.id,kind:'scene',at_minute:1,text:'发现信封。\n\n再次发现信封。'}));
 d.storyboard_markers.push(record('storyboard_markers',{storyboard:node.storyboard,at_minute:5,selected_track:'支线'}));
 const target=imageTargets(d,view,{purpose:'scene_body',query:place.name}).targets[0].target;
 assert.equal(target.track,'支线');
 assert.throws(()=>prepareImage(d,view,args(target,{after:'信封'})),/1 发现信封。.*2 再次/);
 const options=args(target,{after:'信封',paragraph:2});applyImage(d,view,options);applyImage(d,view,options);
 const cues=d.storyboard_cues.filter(c=>c.kind==='scene');
 assert.equal(cues.length,2);assert.equal(cues[1].at_minute,7);assert.equal(cues[1].track,'支线');
 assert.equal(cues[0].text,'发现信封。\n\n再次发现信封。');assert.ok(cues[1].text.startsWith(cues[0].text));
 assert.throws(()=>prepareImage(d,view,args({...target,phase,track:''})),/线路/);
 const shared=record('texts',{body:'私有化之前'});d.texts.push(shared);place.description_ref=shared.id;
 applyImage(d,view,args({id:place.id,purpose:'description'}));assert.match(place.description,/私有化之前/);assert.equal(place.description_ref,undefined);assert.equal(shared.body,'私有化之前');
});
