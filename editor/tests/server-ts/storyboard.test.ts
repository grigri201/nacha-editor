import test from 'node:test';
import assert from 'node:assert/strict';
import { validateStoryboard,projectStoryboard } from '../../server-ts/storyboard.js';
import { storyboardDocument,referenceCheck } from '../fixtures/storyboard-document.js';
import { copy,Invalid } from '../../server-ts/document.js';
import { compileModule } from '../../server-ts/preview-compiler.js';
import { openEditorStore } from '../../server-ts/local.js';
import { ManagedFiles } from '../../server-ts/files.js';
import { previewSnapshot } from '../../server-ts/preview.js';
import { publicationDocument } from '../fixtures/preview-publication.js';
import { clearActionHotspot,clientToHotspotPercent,hotspotDiagnostics,scopeVisibilityToLocation,setActionHotspot } from '../../shared/action-hotspots.js';
import { object,list,text } from '../../../packages/contracts/json-data.js';
import { JsonFloat } from '../../../packages/contracts/codec.js';
test('storyboard validates authoring structure and projects only records up to requested time',() => {
  const {doc,phase,actorNode,location} = storyboardDocument(),before = copy(doc);
  validateStoryboard(doc,undefined,referenceCheck(doc));
  const project = (at:number) => list(projectStoryboard(doc,text(phase.id),at).nodes).map(object).find(r => object(r.entity).id === actorNode.entity)!;
  assert.equal(project(4).location,location.id); assert.equal(list(project(4).actions).length,0); assert.equal(list(project(5).actions).length,1); assert.equal(project(10).location,null); assert.deepEqual(doc,before);
  actorNode.hidden = true; assert.equal(list(projectStoryboard(doc,text(phase.id),5).paths).length,1);
  assert.throws(() => projectStoryboard(doc,text(phase.id),Number.MAX_SAFE_INTEGER),/安全整数/);
});
test('storyboard rejects duplicate moments, changing ownership and invalid numeric positions',() => {
  const {doc,actorNode} = storyboardDocument();
  const duplicate = copy(doc); list(duplicate.storyboard_cues).push({...object(list(duplicate.storyboard_cues)[0]),id:'duplicate'});
  assert.throws(() => validateStoryboard(duplicate,undefined,referenceCheck(duplicate)),/同角色同一分钟/);
  const changed = copy(doc); object(list(changed.storyboard_nodes)[0]).entity = object(list(changed.entities)[2]).id!;
  assert.throws(() => validateStoryboard(changed,doc,referenceCheck(changed)),/不能改变记录归属/);
  actorNode.position = {x:new JsonFloat(0.5),y:0}; validateStoryboard(doc,undefined,referenceCheck(doc));
  actorNode.position = {x:true,y:0}; assert.throws(() => validateStoryboard(doc,undefined,referenceCheck(doc)),/坐标/);
});

test('storyboard end time is optional, bounded by its origin, and included in projection',() => {
  const {doc,phase} = storyboardDocument(),board=object(list(doc.storyboards)[0]);
  delete board.end_minute;validateStoryboard(doc,undefined,referenceCheck(doc));
  for(const value of [null,0,120]){board.end_minute=value;validateStoryboard(doc,undefined,referenceCheck(doc));assert.equal(object(projectStoryboard(doc,text(phase.id),0).board).end_minute,value);}
  for(const value of [-1,1.5,Number.MAX_SAFE_INTEGER,'120']){board.end_minute=value;assert.throws(()=>validateStoryboard(doc,undefined,referenceCheck(doc)),/结束时间/);}
});

test('对白单独投影，校验角色、轮次和分支归属',()=>{
 const {doc,phase,actorNode,location}=storyboardDocument();
 const line={id:'speech-one',node:actorNode.id!,kind:'dialogue',at_minute:7,scene:'合成交谈',round:1,branch:'',listeners:[],text:'合成对白'};
 const cues=list(doc.storyboard_cues);
 cues.push(line);const validate=()=>validateStoryboard(doc,undefined,referenceCheck(doc));
 validate();const frames=(at:number)=>list(projectStoryboard(doc,text(phase.id),at).nodes).map(object).flatMap(n=>list(n.dialogue));
 assert.equal(frames(7).length,1);assert.equal(frames(8).length,0);
 for(const invalid of [0,1.5,null,-1]){
  Object.assign(line,{duration_minutes:invalid});assert.throws(validate,/对白耗时/);
 }
 Object.assign(line,{duration_minutes:3});validate();
 cues.push({...line,id:'another',branch:'另一种经过'});validate();
 cues.push({...line,id:'duplicate'});assert.throws(validate,/一轮/);cues.pop();
 cues.push({...line,id:'bad',round:2,listeners:[location.id!]});assert.throws(validate);
});

test('分支从打点当分钟生效，嵌套、同刻分流和汇合始终投影为一条线路',()=>{
 const {doc,phase,actorNode,location}=storyboardDocument();
 const first=object(list(doc.storyboard_markers)[0]);
 const fork=(target:string)=>({target,condition:{kind:'always'}});
 Object.assign(first,{branches:[fork('A'),fork('B')],selected_track:'A'});
 const marker=(track:string,minute:number,target:string)=>({...first,id:track+'-fork',track,at_minute:minute,branches:[fork(target)],selected_track:target});
 list(doc.storyboard_markers).push(marker('B',10,'终点'),marker('A',10,'次级'),marker('次级',15,'终点'));
 const cues=list(doc.storyboard_cues);
 const action=object(cues[1]);
 for(const [track,minute] of [['A',5],['B',5],['次级',10],['终点',15]] as const)
  cues.push({...action,id:track,track,at_minute:minute});
 const project=()=>list(projectStoryboard(doc,text(phase.id),16).nodes).map(object).find(n=>object(n.entity).id===actorNode.entity)!;
 const actions=()=>list(project().actions).map(r=>object(r).id);
 const validate=()=>validateStoryboard(doc,undefined,referenceCheck(doc));
 validate();assert.deepEqual(actions(),['A','次级','终点']);assert.equal(project().location,location.id);
 first.selected_track='B';validate();assert.deepEqual(actions(),['B','终点']);
 delete first.selected_track;validate();assert.deepEqual(actions(),[action.id]);assert.equal(project().location,null);
 first.selected_track='失效';assert.throws(validate,/所选路线/);delete first.selected_track;
 first.branches=[{target:'A',condition:{kind:'item',item:location.id!,held:true}}];assert.throws(validate,/类型/);
 first.branches=[{target:'A',condition:{kind:'check',check:'unknown',passed:true}}];assert.throws(validate,/引用/);
});

test('状态只沿选定线路生效，延续到下一幕，同一分钟可有行动和一次状态变化',()=>{
 const {doc,phase,actorNode}=storyboardDocument(),cues=list(doc.storyboard_cues);
 const marker=object(list(doc.storyboard_markers)[0]);
 Object.assign(marker,{branches:[{target:'支线',condition:{kind:'always'}}],selected_track:'支线'});
 list(doc.phases).push({...phase,id:'phase-two'});
 const status=(phaseId:string,at:number)=>list(projectStoryboard(doc,phaseId,at).nodes).map(object).find(n=>object(n.entity).id===actorNode.entity)!.status;
 const change={id:'condition',kind:'status',status:'abnormal',node:actorNode.id!,at_minute:3};
 cues.push(change,{...change,id:'death',at_minute:5,track:'支线',status:'dead'});
 const validate=()=>validateStoryboard(doc,undefined,referenceCheck(doc));
 validate();assert.equal(status(text(phase.id),2),undefined);
 assert.equal(status(text(phase.id),4),'abnormal');assert.equal(status('phase-two',0),'dead');
 delete marker.selected_track;assert.equal(status('phase-two',0),'abnormal');
 cues.push({...change,id:'duplicate'});assert.throws(validate,/一条状态记录/);cues.pop();
 change.status='unknown';assert.throws(validate,/正常、异常或死亡/);
});

test('地点视图按有效线路和分钟读取公开描述、在场、状态和头像',()=>{
  const {doc,phase,location,locationNode,actorNode,board}=storyboardDocument();
  const actor=list(doc.entities).map(object).find(e=>e.id===actorNode.entity)!;
  doc.assets=[{id:'portrait',mime:'image/png'},{id:'scene-image',mime:'image/jpeg'}];
  actor.portrait_asset='portrait';location.scene_image_asset='scene-image';
  list(doc.entities).push({id:'gauge',kind:'object',name:'仪表',item_image_asset:'scene-image',initial:{location:location.id!}});
  const operations=[{id:'action-read',name:'检查读数'},{id:'action-record',name:'记录读数'}];
  doc.actions=[...operations.map(op=>({...op,subject:'gauge'})),{id:'other',name:'地点行动',subject:location.id!}];
  const objects=[{id:'gauge',name:'仪表',kind:'object',image_asset:'scene-image',locations:[location.id],operations}];
  location.phase_descriptions=[{phase:phase.id!,mode:'override',description:'分幕描述'}];
  const markers=list(doc.storyboard_markers),cues=list(doc.storyboard_cues);
  markers.push({id:'split',storyboard:board.id!,at_minute:6,name:'',branches:[{target:'支线',condition:{kind:'always'}}],selected_track:'支线'});
  cues.push({id:'unselected',kind:'scene',node:locationNode.id!,at_minute:6,text:'其他路线'},
    {id:'selected',kind:'scene',node:locationNode.id!,at_minute:6,track:'支线',text:'此刻描述'},
    {id:'state',kind:'status',node:actorNode.id!,at_minute:6,track:'支线',status:'abnormal'},
    {id:'depart',kind:'location',node:actorNode.id!,at_minute:12,track:'支线',location:null});
  validateStoryboard(doc,undefined,referenceCheck(doc));
  const scene=(at:number)=>object(projectStoryboard(doc,text(phase.id),at,text(location.id)).scene);
  assert.equal(scene(5).description,'分幕描述');
  assert.deepEqual(projectStoryboard(doc,text(phase.id),6).objects,objects);
  assert.deepEqual(scene(6),{id:location.id,name:location.name,image_asset:'scene-image',description:'此刻描述',objects,
    npcs:[{id:actor.id,name:actor.name,portrait_asset:'portrait',status:'abnormal'}]});
  assert.equal(list(scene(10).npcs).length,1);
  assert.deepEqual(scene(12).npcs,[]);
  locationNode.hidden=true;assert.equal(projectStoryboard(doc,text(phase.id),12,text(location.id)).scene,null);
  assert.deepEqual(projectStoryboard(doc,text(phase.id),12).objects,[]);
});

test('故事板拒绝无效的行动耗时和错误的场景配图或描述归属',()=>{
  const {doc,location,locationNode,actorNode}=storyboardDocument();
  const action=list(doc.storyboard_cues).map(object).find(c=>c.kind==='action')!;
  const validate=()=>validateStoryboard(doc,undefined,referenceCheck(doc));
  action.duration_minutes=5;assert.throws(validate,/耗时/);
  action.duration_minutes=10;action.push_minutes=10;validate();
  for(const invalid of [-1,0.5,null,Number.MAX_SAFE_INTEGER]){
    action.push_minutes=invalid;assert.throws(validate,/耗时/);
  }
  action.push_minutes=0;
  doc.assets=[{id:'pdf',mime:'application/pdf'}];location.scene_image_asset='pdf';
  assert.throws(validate,/图片/);location.scene_image_asset=null;
  const cue={id:'scene',kind:'scene',node:actorNode.id!,at_minute:2,text:'场景描述'};
  list(doc.storyboard_cues).push(cue);assert.throws(validate,/地点节点/);
  cue.node=locationNode.id!;validate();
  list(doc.storyboard_cues).push({...cue,id:'duplicate'});assert.throws(validate,/一条场景描述/);
});

test('actions[].hotspot 严格遵循 nacha-player 契约：0–100 校验、非移动与地点可见性检查、编译透传及预览容错',()=>{
  const store=openEditorStore(':memory:');
  try {
    const {doc,location:room}=publicationDocument();
    const action=object(list(doc.actions)[0]);
    action.name='停止的座钟';
    action.visibility={predicate:'at',location:room.id!};
    action.hotspot={x:71,y:46};
    assert.deepEqual(store.validate(doc).issues,[]);
    const compiled=compileModule(doc,'1.0.0',store.validate);
    assert.equal(compiled.ready,true);
    const compiledAction=object(list(object(compiled.package).actions)[0]);
    assert.deepEqual(compiledAction.hotspot,{x:71,y:46});
    assert.equal(compiledAction.label,'停止的座钟');

    // Accepts 1-decimal JsonFloat and null (omitted in compiled package)
    action.hotspot={x:new JsonFloat(71.5),y:0};
    assert.deepEqual(store.validate(doc).issues,[]);
    assert.deepEqual(object(list(object(compileModule(doc,'1.0.0',store.validate).package).actions)[0]).hotspot,{x:new JsonFloat(71.5),y:0});
    action.hotspot=null;
    assert.deepEqual(store.validate(doc).issues,[]);
    assert.equal('hotspot' in object(list(object(compileModule(doc,'1.0.0',store.validate).package).actions)[0]),false);

    // Rejects extra keys, out-of-range, non-numeric, or malformed hotspot with code ACTION_HOTSPOT
    for (const invalid of [{x:10,y:20,radius:5},{x:10,y:20,label:'钟'},{x:-0.1,y:50},{x:100.1,y:50},{x:50,y:-1},{x:50,y:101},{x:'71',y:46},{x:true,y:46},{x:71},[],'71,46']) {
      action.hotspot=invalid;
      assert.throws(()=>store.validate(doc),(err:unknown)=>err instanceof Invalid && err.code==='ACTION_HOTSPOT',JSON.stringify(invalid));
      const failed=compileModule(doc,'1.0.0',store.validate);
      assert.equal(failed.ready,false);
      assert.equal(object(list(failed.conflicts)[0]).code,'ACTION_HOTSPOT');
    }

    // Visibility must be restricted to a single location
    action.hotspot={x:71,y:46};
    action.visibility={predicate:'always'};
    const visIssues=store.validate(doc).issues;
    assert.ok(visIssues.some(i=>i.code==='ACTION_HOTSPOT' && i.path==='/actions/0/hotspot'));
    const visCompiled=compileModule(doc,'1.0.0',store.validate);
    assert.equal(visCompiled.ready,false);
    assert.ok(list(visCompiled.conflicts).map(object).some(c=>c.code==='ACTION_HOTSPOT'));

    // Preview recovery strips invalid hotspot without losing the action itself
    const files=new ManagedFiles(store,'.');
    const snapshot=previewSnapshot(doc,store,files);
    assert.equal(snapshot.basicMode,false);
    assert.equal(JSON.parse(snapshot.module).actions.length,1);
    assert.equal(JSON.parse(snapshot.module).actions[0].hotspot,undefined);
    assert.ok(snapshot.notes.some(n=>n.includes('行动热区')));

    // Compound `all` visibility containing `at` is accepted
    action.visibility={predicate:'all',items:[{predicate:'at',location:room.id!},{predicate:'always'}]};
    assert.deepEqual(store.validate(doc).issues,[]);

    // Movement actions (move or world.relocate) cannot carry hotspot
    const moveDoc=copy(doc);
    const moveAction=object(list(moveDoc.actions)[0]);
    object(object(list(object(moveAction.plan).steps)[0]).branches).automatic={text:'离开房间',effects:[{op:'move',args:{destination:room.id!}}]};
    assert.ok(store.validate(moveDoc).issues.some(i=>i.code==='ACTION_HOTSPOT' && i.message.includes('移动类行动')));
    const relocateDoc=copy(doc);
    const relocateAction=object(list(relocateDoc.actions)[0]);
    object(object(list(object(relocateAction.plan).steps)[0]).branches).automatic={text:'传送',effects:[{op:'mechanism',args:{code:'world.relocate',parameters:{destination:room.id!,eligibility:{predicate:'always'}}}}]};
    assert.ok(store.validate(relocateDoc).issues.some(i=>i.code==='ACTION_HOTSPOT' && i.message.includes('移动类行动')));
  } finally {
    store.close();
  }

  // Storyboard projection exposes location hotspots and object operation hotspots
  const {doc:sbDoc,phase,location}=storyboardDocument();
  list(sbDoc.entities).push({id:'clock',kind:'object',name:'座钟',initial:{location:location.id!}});
  sbDoc.actions=[{
    id:'inspect-clock',name:'停止的座钟',subject:'clock',
    visibility:{predicate:'at',location:location.id!},conditions:{predicate:'always'},
    hotspot:{x:71,y:46},
    plan:{format_version:1,steps:[{key:'s1',branches:{automatic:{text:'指针停在 11:45。',effects:[]}}}]},
  }];
  const projected=object(projectStoryboard(sbDoc,text(phase.id),0,text(location.id)).scene);
  assert.deepEqual(projected.hotspots,[{id:'inspect-clock',label:'停止的座钟',subject:'clock',hotspot:{x:71,y:46}}]);
  assert.deepEqual(object(list(object(list(projected.objects)[0]).operations)[0]).hotspot,{x:71,y:46});

  // Shared helper utilities: percentage conversion, visibility scoping, mutation, and diagnostics
  assert.deepEqual(clientToHotspotPercent(284,184,{left:0,top:0,width:400,height:400}),{x:71,y:46});
  assert.deepEqual(scopeVisibilityToLocation({predicate:'always'},text(location.id)),{predicate:'at',location:location.id});
  const mutable=copy(sbDoc);
  object(list(mutable.actions)[0]).visibility={predicate:'always'};
  assert.deepEqual(setActionHotspot(mutable,'inspect-clock',{x:71.24,y:45.86},text(location.id)),{x:71.2,y:45.9});
  assert.deepEqual(object(list(mutable.actions)[0]).visibility,{predicate:'at',location:location.id});
  assert.equal(clearActionHotspot(mutable,'inspect-clock'),true);
  assert.equal('hotspot' in object(list(mutable.actions)[0]),false);

  const diag=hotspotDiagnostics([
    {id:'a',label:'边缘热区名称过长',hotspot:{x:4,y:50}},
    {id:'b',label:'座钟',hotspot:{x:50,y:50}},
    {id:'c',label:'茶杯',hotspot:{x:55,y:56}},
  ]);
  assert.equal(diag.outsideMargin.has('a'),true);
  assert.equal(diag.longLabels.has('a'),true);
  assert.equal(diag.overlapping.has('b'),true);
  assert.equal(diag.overlapping.has('c'),true);
  assert.equal(diag.warnings.length,3);
});
