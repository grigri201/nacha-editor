import {arrangeConversations,placeRelationCaption} from "../src/storyboard-layout";
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {storyboardFixture,performanceFixture} from './fixtures/storyboard';
import {copy,editorDocument,references} from '../src/model';
import {rebaseDocument} from '../src/rebase';
import {addMarker,updateMarker,boardNodes,ensureBoard,ensureNode,projectNode,indexCues,setLocation,setHidden,setNodePosition,clampTimelineStart,phaseTimelineTicks,timelineScrollRange,timelineTicks,timelineText,maxMinute,validMinute,snapPoint,screenToWorld,zoomView,cueDestination} from '../src/storyboard-model';

test('连线文字优先留在线段中间，拥挤时避开卡片和已放置的标签',()=>{
 const d=storyboardFixture(),from={x:0,y:0},to={x:200,y:0};
 const line={from,to,middle:{x:100,y:0},d:'M 0 0 L 200 0'};
 const labels=[d.entities[0].name];
 assert.deepEqual(placeRelationCaption(line,labels,[]),line);
 const blocker={x:-20,y:-30,width:240,height:60},occupied=[blocker];
 for(let i=0;i<2;i++){
  const placed=placeRelationCaption(line,labels,occupied),box=occupied.at(-1)!;
  assert.ok(placed.d.includes('L '+placed.middle.x+' '+placed.middle.y+' L '));
  for(const b of occupied.slice(0,-1))
   assert.ok(box.x+box.width<=b.x||b.x+b.width<=box.x||box.y+box.height<=b.y||b.y+b.height<=box.y);
 }
});

test('独立打点无需实体节点，重复打点复用，更新、隔离、遗漏保留及定位',()=>{
 const d=storyboardFixture();d.storyboards=[];d.storyboard_nodes=[];d.storyboard_cues=[];const before=copy(d);
 const marker=addMarker(d,d.phases[0].id,90),other=addMarker(d,d.phases[1].id,90);
 assert.equal(addMarker(d,d.phases[0].id,90).id,marker.id);assert.equal(d.storyboard_markers.length,2);assert.notEqual(other.storyboard,marker.storyboard);
 assert.deepEqual(d.storyboard_nodes,[]);assert.deepEqual(d.storyboard_cues,[]);assert.deepEqual(d.entities,before.entities);assert.deepEqual(d.start,before.start);
 updateMarker(d,marker.id,120,'  合成标记  ');assert.equal(marker.name,'合成标记');assert.equal(marker.at_minute,120);
 addMarker(d,d.phases[0].id,60);const saved=copy(d);
 for(const at of [-1,1.5,Number.MAX_SAFE_INTEGER+1,60])assert.throws(()=>updateMarker(d,marker.id,at,'改变'));assert.deepEqual(d,saved);
 const omitted=copy(d) as any;delete omitted.storyboard_markers;assert.deepEqual(editorDocument(omitted,d),d);
 assert.deepEqual(cueDestination(d,'storyboard_markers',marker),{page:'storyboard',storyboardPhase:d.phases[0].id,selected:'',storyboardMinute:120,storyboardInspect:undefined});
 const local=copy(d),remote=copy(d);local.storyboard_markers[0].name='本地';remote.storyboard_markers[1].name='远端';assert.equal(rebaseDocument(d,local,remote).storyboard_markers[1].name,'远端');
});

test('投影遵守时间边界、同刻顺序和回退，查看不修改草稿',()=>{
 const d=storyboardFixture(),before=copy(d),phase=d.phases[0].id,node=ensureNode(d,phase,d.entities[1].id),index=indexCues(d.storyboard_cues);
 for(const [minute,location,count] of [[0,d.entities[0].id,0],[59,d.entities[0].id,0],[60,d.entities[0].id,2],[89,d.entities[0].id,2],[90,d.entities[4].id,2],[120,null,2],[180,null,3],[59,d.entities[0].id,0]] as const){const state=projectNode(index,node.id,minute);assert.equal(state.location,location);assert.equal(state.actions.length,count);}
 assert.deepEqual(projectNode(index,node.id,60).actions.map(c=>c.text),['合成行动 A','合成行动 B']);assert.deepEqual(d,before);
 const destination=cueDestination(d,'storyboard_cues',d.storyboard_cues[1])!;assert.equal(destination.storyboardPhase,phase);assert.equal(destination.selected,d.entities[1].id);assert.equal(destination.storyboardMinute,90);
});
test('默认布局只读，首次编辑实体复用且不同幕布局和收纳独立',()=>{
 const d=storyboardFixture(),phase=d.phases[1].id,actor=d.entities[1].id,before=copy(d);
 const a=boardNodes(d,phase),b=boardNodes(d,phase);assert.deepEqual(a,b);assert.deepEqual(d,before);
 setHidden(d,phase,actor,true);setNodePosition(d,phase,actor,{x:-100,y:400});const first=ensureNode(d,d.phases[0].id,actor),second=ensureNode(d,phase,actor);
 assert.equal(first.hidden,false);assert.deepEqual(first.position,{x:200,y:300});assert.equal(second.hidden,true);assert.notEqual(first.id,second.id);assert.equal(d.entities.length,before.entities.length);
 const ids=d.storyboard_nodes.map(n=>n.id);ensureBoard(d,phase);assert.deepEqual(d.storyboard_nodes.map(n=>n.id),ids);setHidden(d,phase,actor,false);assert.equal(second.hidden,false);
 setLocation(d,phase,actor,17,d.entities[0].id);setLocation(d,phase,actor,17,null);assert.equal(d.storyboard_cues.filter(c=>c.node===second.id).length,1);
 d.entities[0].phase_scope={mode:'selected',phase_ids:[d.phases[0].id]};assert.ok(!boardNodes(d,phase).some(n=>n.entity.id===d.entities[0].id));assert.throws(()=>ensureNode(d,phase,d.entities[0].id),/关联阶段/);
});
test('时间轴只绘制可见刻度，保留幕终点并支持超长时间范围',()=>{
 assert.deepEqual(phaseTimelineTicks(0,17,17).map(t=>t.at),[0,17]);
 assert.deepEqual(phaseTimelineTicks(40.2,40,173).map(t=>t.at),[60,80]);
 assert.deepEqual(phaseTimelineTicks(133,40,173).map(t=>t.at),[140,160,173]);
 assert.deepEqual(phaseTimelineTicks(0,0,0).map(t=>t.at),[0]);
 assert.equal(clampTimelineStart(30,140,17),0);
 assert.equal(clampTimelineStart(300,140,320),180);
 for(const end of [null,Number.MAX_SAFE_INTEGER]){
  const limit=Number.MAX_SAFE_INTEGER,start=clampTimelineStart(limit,140,limit);
  const {first,length}=timelineScrollRange(start,140,end,limit);
  assert.ok(first<=start&&length*5<8_000_000);
  assert.equal(first+length,limit);
 }
});
test('相对轴、整点与跨日、安全整数上界',()=>{
 const origin={day:1,minute_of_day:1380};
 assert.deepEqual(timelineTicks(0,180,60).map(t=>t.label),['+0h','+1h','+2h','+3h']);
 assert.equal(timelineText(90,origin,true),'第 2 天 00:30');assert.equal(timelineTicks(0,180,60,origin)[1].day,'第 2 天');
 assert.equal(timelineTicks(0,180,60,{day:1,minute_of_day:485})[0].at,55);
 const limit=maxMinute(origin);assert.ok(validMinute(limit,origin));assert.ok(!validMinute(limit+1,origin));assert.ok(!validMinute(1.5));assert.ok(!validMinute(-1));
 assert.ok(timelineTicks(limit-20,60,15,origin).every(t=>Number.isSafeInteger(t.at)&&t.at<=limit));
 const d=storyboardFixture(),before=copy(d.storyboard_cues);d.storyboards[0].origin={day:3,minute_of_day:60};assert.deepEqual(d.storyboard_cues,before);
});
test('缩放锚点与负坐标吸附使用世界坐标',()=>{
 const view={x:45,y:70,scale:.5},anchor={x:300,y:200},world=screenToWorld(anchor,view),zoom=zoomView(view,2,anchor);
 assert.deepEqual(screenToWorld(anchor,zoom),world);assert.deepEqual(snapPoint({x:-149,y:251}),{x:-100,y:300});assert.deepEqual(snapPoint({x:1010000,y:-1010000},false),{x:1000000,y:-1000000});
});
test('遗漏作者字段保留、显式清空及三方冲突都使用稳定 ID',()=>{
 const base=storyboardFixture();base.entities[1].portrait_asset='synthetic-image';const omitted=copy(base) as any;
 delete omitted.storyboards;delete omitted.storyboard_nodes;delete omitted.storyboard_cues;delete omitted.entities[1].portrait_asset;assert.deepEqual(editorDocument(omitted,base),base);
 const clear=copy(base);clear.storyboard_cues=[];clear.entities[1].portrait_asset=null;assert.deepEqual(editorDocument(clear,base).storyboard_cues,[]);assert.equal(editorDocument(clear,base).entities[1].portrait_asset,null);
 const local=copy(base),remote=copy(base);local.storyboard_nodes[0].position={x:500,y:200};remote.entities[1].name='远端名称';assert.equal(rebaseDocument(base,local,remote).entities[1].name,'远端名称');
 remote.storyboard_nodes[0].position={x:700,y:200};assert.throws(()=>rebaseDocument(base,local,remote),/同一字段/);
 assert.ok(references(base,base.storyboards[0].id).some(r=>r.collection==='storyboard_nodes'));
});
test('合成规模下投影只读且结果确定（100 角色、30 地点、2000 记录）',t=>{
 const d=performanceFixture(),before=JSON.stringify(d),start=performance.now(),index=indexCues(d.storyboard_cues);let count=0;
 for(let minute=0;minute<=120;minute++)for(const n of d.storyboard_nodes.slice(0,100))count+=projectNode(index,n.id,minute).actions.length;
 t.diagnostic(`12100 次角色投影用时 ${(performance.now()-start).toFixed(2)} ms`);assert.ok(count>0);assert.equal(JSON.stringify(d),before);
});
test('地点先载入也不挤占角色首屏，默认角色与地点分行排列',()=>{
 const d=performanceFixture();d.storyboards=[];d.storyboard_nodes=[];d.storyboard_cues=[];d.entities.reverse();const before=copy(d);
 const nodes=boardNodes(d,d.phases[0].id),actors=nodes.filter(n=>n.entity.kind==='actor').slice(0,3),places=nodes.filter(n=>n.entity.kind==='location').slice(0,3);
 assert.equal(new Set(actors.map(n=>n.node.position.x)).size,3);assert.equal(new Set(actors.map(n=>n.node.position.y)).size,1);
 for(const {node} of actors)assert.ok(node.position.x>=100&&node.position.x+200<=1280&&node.position.y>=280&&node.position.y+300<800);
 assert.ok(places.every(n=>n.node.position.y>actors[0].node.position.y+300));assert.deepEqual(d,before);
});

test('收纳清除本幕全部角色地点关联，保留时间边界、行动、通道和其他幕',()=>{
 const d=storyboardFixture(),phase=d.phases[0].id,other=d.phases[1].id,actor=d.entities[1].id,second=d.entities[2].id,a=d.entities[0].id,b=d.entities[4].id;
 setLocation(d,phase,second,0,b);setLocation(d,phase,second,70,a);setLocation(d,phase,second,150,b);setLocation(d,other,actor,0,a);
 const before=copy(d),node=ensureNode(d,phase,actor),secondNode=ensureNode(d,phase,second),otherNode=ensureNode(d,other,actor);
 setHidden(d,phase,a,true);
 assert.ok(d.storyboard_cues.filter(c=>c.kind==='location'&&[node.id,secondNode.id].includes(c.node)&&c.at_minute<90).every(c=>c.location!==a));
 assert.equal(projectNode(indexCues(d.storyboard_cues),secondNode.id,80).location,null,'不能因移除边界而回退到此前的地点');
 assert.equal(projectNode(indexCues(d.storyboard_cues),secondNode.id,160).location,b);
 assert.equal(projectNode(indexCues(d.storyboard_cues),otherNode.id,0).location,a);
 assert.throws(()=>setLocation(d,phase,actor,60,a),/放回本幕/);
 setHidden(d,phase,a,false);assert.equal(projectNode(indexCues(d.storyboard_cues),node.id,0).location,null);
 setHidden(d,phase,actor,true);assert.ok(d.storyboard_cues.filter(c=>c.node===node.id&&c.kind==='location').every(c=>c.location===null));
 assert.throws(()=>setLocation(d,phase,actor,60,b),/放回本幕/);
 setHidden(d,phase,actor,false);assert.equal(projectNode(indexCues(d.storyboard_cues),node.id,100).location,null);
 assert.deepEqual(d.storyboard_cues.filter(c=>c.kind==='action'),before.storyboard_cues.filter(c=>c.kind==='action'));
 for(const field of ['entities','paths','sources','actor_schedules','placements'] as const)assert.deepEqual(d[field],before[field]);
});

test('同场交谈临时相邻，异地角色各自就位，结束后复用原布局',()=>{
 const d=storyboardFixture(),nodes=boardNodes(d,d.phases[0].id).filter(n=>n.entity.kind==='actor');
 const [a,b]=nodes.map(n=>n.entity.id);
 const base=new Map([[a,{x:200,y:300}],[b,{x:1600,y:300}]]);
 const before=copy([...base]);
 const group=[{members:[a,b]}],locations=new Map([[a,'同地点'],[b,'同地点']]);
 const together=arrangeConversations(base,nodes,group,locations,{},{});
 assert.equal(together.get(a)!.y,together.get(b)!.y);
 const gap=Math.abs(together.get(a)!.x-together.get(b)!.x);
 assert.ok(gap>=200&&gap<280);
 locations.set(b,'另一个地点');
 const apart=arrangeConversations(base,nodes,group,locations,{},{});
 assert.deepEqual([...apart],before);assert.deepEqual([...base],before);
 assert.equal(arrangeConversations(base,nodes,[],locations,{},{}),base);
});
