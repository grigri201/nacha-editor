import {test} from 'node:test';
import assert from 'node:assert/strict';
import {copy,editDocument,editorDocument,copyDialogue,localObjects,record,references} from '../src/model';
import {SaveQueue} from '../src/save-queue';
import {fixture,deferred} from './fixtures/workspace';
test('复制对话生成新身份，保留多对多、检定和外部引用，复制后独立',()=>{
 const d=fixture(),actor=d.entities[1].id,target=d.entities[2].id,original=copy(d);const ids=copyDialogue(d,actor,target);
 const answers=d.answers.filter(x=>x.actor===target);assert.equal(answers.length,1);assert.equal(d.keywords.filter(x=>x.actor===target).length,2);
 assert.equal(d.dialogue_links.filter(x=>x.answer===answers[0].id).length,2);assert.equal(d.checks[1].source.answer,answers[0].id);assert.notEqual(d.checks[0].id,d.checks[1].id);
 assert.equal(answers[0].effects[0].args.entity,d.entities[3].id);answers[0].body='独立修改';answers[0].effects[0].args.value='closed';assert.deepEqual(d.answers[0],original.answers[0]);assert.equal(ids.size,4);
});
test('draft editing indexes legacy rows and keeps history and a pending save isolated from subsequent input',async()=>{
 const base=editorDocument(fixture());
 base.entities=Array.from({length:512},(_,i)=>record('entities',{kind:'location',name:String(i)}));
 let comparisons=0;
 for(const entity of base.entities){
  const id=entity.id;
  Object.defineProperty(entity,'id',{enumerable:true,get(){comparisons++;return id;}});
 }
 const borrowed={public_description:'first'};
 const first=editDocument(base,d=>{d.entities[511]!.properties=borrowed;});
 assert.ok(comparisons<base.entities.length*20);
 assert.equal(first.entities[0],base.entities[0]);
 assert.notEqual(first.entities[511],base.entities[511]);
 const queue=new SaveQueue<typeof base,void>(async value=>{assert.equal(value.entities[511]!.properties.public_description,'first');},()=>{},10000);
 queue.enqueue(first);
 borrowed.public_description='outside';
 const second=editDocument(first,d=>{d.entities[511]!.properties.public_description='second';});
 assert.equal(await queue.flush(),true);
 assert.equal(second.entities[511]!.properties.public_description,'second');
 assert.equal(editDocument(first,()=>{}),first);
 assert.notEqual(base.entities[511]!.properties?.public_description,'first');
});
test('地点计数按直接关联去重，多地点分别计数，容器不递归',()=>{
 const d=fixture(),place=d.entities[0],item=d.entities[3];item.initial.location=place.id;d.placements.push(record('placements',{location:place.id,entity:item.id}));
 assert.equal(localObjects(d,place.id).length,1);const other=record('entities',{kind:'location'});d.entities.push(other);d.placements.push(record('placements',{location:other.id,entity:item.id}));assert.equal(localObjects(d,other.id).length,1);
 const nested=record('entities',{kind:'item',initial:{holder:item.id}});d.entities.push(nested);assert.equal(localObjects(d,place.id).length,1);
});
test('删除依赖包含共享正文、正文变量、资料链接与条件',()=>{
 const d=fixture();const information=record('information');d.information.push(information);d.answers[0].body=`{{content:${information.key}}}`;assert.equal(references(d,information.id)[0].collection,'answers');
 const file=record('assets',{file_id:crypto.randomUUID()});d.assets.push(file);d.answers[0].body=`![配图](/api/modules/${d.id}/files/${file.file_id})`;assert.equal(references(d,file.id)[0].collection,'answers');
 assert.ok(references(d,d.entities[3].id).some(r=>r.path.includes('effects')));
});
test('保存队列串行合并快速输入，旧响应不宣布新输入已保存',async()=>{
 const first=deferred<{issues:never[]}>();const calls:number[]=[];const reports:string[]=[];
 const queue=new SaveQueue<number,{issues:never[]}>(async v=>{calls.push(v);if(v===1)return first.promise;return {issues:[]};},state=>reports.push(state),10000);
 queue.enqueue(1);const saving=queue.flush();queue.enqueue(2);queue.enqueue(3);assert.deepEqual(calls,[1]);first.resolve({issues:[]});assert.equal(await saving,true);assert.deepEqual(calls,[1,3]);assert.equal(reports.filter(s=>s==='saved').length,1);assert.equal(queue.dirty,false);
});
test('失败保留最新输入，重试写最新值，不丢待保存内容',async()=>{
 const first=deferred<void>();const calls:string[]=[];let fail=true;
 const queue=new SaveQueue<string,void>(async v=>{calls.push(v);if(fail){await first.promise;throw Error('离线');}},()=>{},10000);
 queue.enqueue('旧');const flushing=queue.flush();queue.enqueue('最新');first.resolve();assert.equal(await flushing,false);assert.equal(queue.state,'failed');assert.equal(queue.dirty,true);
 fail=false;assert.equal(await queue.retry(),true);assert.deepEqual(calls,['旧','最新']);assert.equal(queue.dirty,false);
});
test('两个 flush 不并行发送，不重复保存',async()=>{
 const wait=deferred<void>();let count=0;const q=new SaveQueue(async(v:number)=>{count++;await wait.promise;},()=>{},10000);q.enqueue(1);const a=q.flush(),b=q.flush();wait.resolve();assert.deepEqual(await Promise.all([a,b]),[true,true]);assert.equal(count,1);
});
