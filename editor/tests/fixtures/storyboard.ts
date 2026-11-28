import {copy,editorDocument,record} from '../../src/model';
import {ensureBoard,setLocation,addAction,addMarker,ensureNode} from '../../src/storyboard-model';
import {fixture} from './workspace';

export function storyboardFixture(){
 const d=editorDocument(fixture());
 d.phases=[record('phases',{name:'合成幕 A'}),record('phases',{name:'合成幕 B'})];
 d.entities[0].name='合成地点 A';d.entities[1].name='合成角色 A';d.entities[2].name='合成角色 B';
 d.entities.push(record('entities',{kind:'location',name:'合成地点 B'}));
 const phase=d.phases[0].id,actor=d.entities[1].id;
 ensureBoard(d,phase).origin={day:1,minute_of_day:1380};
 ensureNode(d,phase,actor).position={x:200,y:300};
 ensureNode(d,phase,d.entities[0].id).position={x:600,y:500};
 ensureNode(d,phase,d.entities[4].id).position={x:900,y:500};
 setLocation(d,phase,actor,0,d.entities[0].id);setLocation(d,phase,actor,90,d.entities[4].id);setLocation(d,phase,actor,120,null);
 addAction(d,phase,actor,60,'合成行动 A');addAction(d,phase,actor,60,'合成行动 B');addAction(d,phase,actor,180,'合成未来行动');
 return copy(d);
}

export function storyboardMarkedFixture(){
 const d=storyboardFixture(),phase=d.phases[0].id;
 addMarker(d,phase,60).name='分岔时刻';
 addMarker(d,phase,90).name='主线时刻';
 return d;
}

export function storyboardActorStatsFixture(){
 const d=storyboardFixture();
 Object.assign(d.entities[1].initial,{
  human:false,attributes:{app:null,dex:'2D6+4',str:0},
  skills:{listen:0,synthetic_specialty:47},
 });
 return d;
}

export function storyboardTimingFixture(){
 const d=storyboardFixture();
 const image=record('assets',{name:'合成场景配图',file_id:'scene-file',mime:'image/png'});
 d.assets.push(image);d.entities[0].scene_image_asset=image.id;
 d.actions.push(record('actions',{name:'合成模组行动'}));
 return d;
}

export function storyboardObjectsFixture(){
 const d=storyboardFixture(),[a,,actor,item,b]=d.entities;
 const image=record('assets',{name:'合成插图',file_id:'object-image',mime:'image/png'});
 const body=record('texts',{body:'公开记录\n\n![插图](/api/modules/'+d.id+'/files/'+image.file_id+')'});
 const info=record('information',{name:'合成记录',text:body.id});
 const box=record('entities',{kind:'container',name:'合成容器',initial:{location:a.id}});
 const prop=record('entities',{kind:'object',name:'合成物件',initial:{location:b.id},phase_scope:{mode:'selected',phase_ids:[d.phases[0].id]}});
 const action=record('actions',{name:'合成读数',subject:box.id,phase_scope:{mode:'selected',phase_ids:[d.phases[0].id]}});
 action.plan.steps=[{key:'read',label:'读取刻度',check:{kind:'attribute',attribute:'dex',target:'self',difficulty:'hard'},
  branches:{success:{text:'',effects:[]},failure:{text:'',effects:[]},fumble:{text:'',effects:[]}}}];
 const reset=record('actions',{name:'合成复位',subject:box.id});
 const calibrate=record('actions',{name:'合成校准',subject:a.id,conditions:{predicate:'at',location:a.id}});
 d.actions.push(action,reset,calibrate);
 d.placements.push(record('placements',{action:action.id,location:b.id}));
 prop.properties.capabilities=[{label:'调整刻度',conditions:{predicate:'always'},node:{key:'adjust',branches:{automatic:{text:'读数归零。',effects:[]}}}}];
 d.checks.push(record('checks',{name:'合成观察',source:{type:'item',item:item.id,location:b.id},trigger:'observe'}));
 item.item_image_asset=image.id;item.initial.location=a.id;
 d.assets.push(image);d.texts.push(body);d.information.push(info);d.entities.push(box,prop);
 d.placements.push(record('placements',{entity:item.id,location:b.id}));
 d.routes.push(record('routes',{information:info.id,conditions:{predicate:'all',items:[
  {predicate:'phase',phase:d.phases[0].id,status:'current'},
  {predicate:'at',location:a.id},{predicate:'at',actor:actor.id,location:b.id}
 ]}}));
 return d;
}

export function storyboardLinkRulesFixture(){
 const d=storyboardObjectsFixture(),[a,reader,visitor,item,b]=d.entities,phase=d.phases[0].id;
 const sample=record('entities',{kind:'object',name:'合成样本',initial:{spawn:false}});
 d.entities.push(sample);
 const literal=(entity:string)=>({op:'mechanism',args:{code:'entity.spawn',parameters:{entity,destination:a.id}}});
 const route=record('routes',{name:'合成发现方式',information:d.information[0].id,
  conditions:{predicate:'all',items:[{predicate:'at',location:a.id},{predicate:'has',item:item.id,quantity:2}]}});
 d.routes.push(route);
 const action=d.actions.find(r=>r.name==='合成读数')!;
 action.visibility={predicate:'all',items:[{predicate:'at',location:a.id},{predicate:'phase',status:'current',phase}]};
 action.conditions={predicate:'has',item:item.id,quantity:2};
 const {branches}=action.plan.steps[0];
 branches.success.effects=[literal(sample.id),literal(visitor.id),{op:'reveal',args:{route:route.id}}];
 branches.failure.effects=[literal(visitor.id)];branches.fumble.effects=[literal(visitor.id)];
 const observation=d.checks.find(r=>r.source.type==='item')!;
 observation.node.check={kind:'skill',skill:'listen',target:'self',difficulty:'extreme'};
 const reply=d.checks.find(r=>r.source.type==='answer')!;
 reply.node.check={kind:'attribute',attribute:'int',target:'self',difficulty:'regular'};
 d.answers[0].title='合成询问';
 const marker=addMarker(d,phase,60);
 marker.branches=[{target:'合成支线',condition:{kind:'check',check:observation.id,passed:false}}];
 marker.selected_track='合成支线';
 setLocation(d,phase,reader.id,90,b.id,'合成支线');setLocation(d,phase,reader.id,120,null,'合成支线');
 return d;
}

export function performanceFixture(){
 const d=editorDocument(fixture());d.entities=[];d.phases=[record('phases',{name:'合成性能幕'})];
 for(let i=0;i<130;i++)d.entities.push(record('entities',{kind:i<100?'actor':'location',name:'合成对象 '+i}));
 ensureBoard(d,d.phases[0].id);
 for(const node of d.storyboard_nodes.slice(0,100))for(let i=0;i<20;i++)d.storyboard_cues.push(record('storyboard_cues',{node:node.id,kind:'action',at_minute:i*5,text:'合成行动 '+i}));
 return d;
}

export function storyboardPathsFixture(){
 const d=storyboardFixture(),a=d.entities[0].id,b=d.entities[4].id;
 d.paths=[record('paths',{from:a,to:b,direction:'both',name:'合成双向通道'}),record('paths',{from:b,to:a,direction:'one',name:'合成条件通道',conditions:{predicate:'never'}})];
 return d;
}

export function storyboardPathRulesFixture(){
 const d=storyboardPathsFixture(),[a,,other,item,b]=d.entities,edge=d.paths[1],phase=d.phases[0].id;
 for(const entity of [a,other]){
  entity.states=[{key:'mode',name:'通行标记',values:[false,true],transitions:[[false,true],[true,false]]}];
  entity.initial.states={mode:false};
 }
 const state=(entity:string,value:boolean)=>({op:'state',args:{entity,key:'mode',value}});
 edge.distance_mm=0;
 edge.conditions={predicate:'all',items:[{predicate:'state',entity:a.id,key:'mode',value:true},
  {predicate:'any',items:[{predicate:'has',item:item.id,quantity:2},
   {predicate:'not',item:{predicate:'phase',phase,status:'completed'}}]}]};
 const failure=record('texts',{name:'共享失败结果',body:'读数保持原样。'});d.texts.push(failure);
 const check=record('checks',{name:'合成读数检定',source:{type:'item',location:a.id,item:item.id},trigger:'observe',
  node:{key:'reading',check:{kind:'skill',skill:'listen',difficulty:'hard'},branches:{
   success:{effects:[{...state(a.id,true),when:{predicate:'time',minimum:0,maximum:20}}]},
   failure:{text_ref:failure.id,effects:[]},fumble:{text:'读数无效。',effects:[]},
  }}});
 d.checks.push(check);
 d.actions.push(record('actions',{name:'校准读数',subject:b.id,conditions:{predicate:'at',location:b.id},
  plan:{format_version:1,steps:[{key:'read',label:'核对读数',check_ref:check.id}]}}));
 d.events.push(record('events',{name:'重置读数',trigger:{predicate:'time',minimum:30},
  plan:{format_version:1,steps:[{key:'reset',branches:{automatic:{effects:[state(a.id,false)]}}}]}}),
  record('events',{name:'无关的读数',plan:{format_version:1,steps:[{key:'other',branches:{automatic:{effects:[state(other.id,true)]}}}]}}));
 d.encounters.push(record('encounters',{kind:'chase',name:'合成追逐',phase,location:b.id,
  route:[{path:edge.id,kind:'barrier',skill:'listen',label:'合成障碍',reverse:false}]}));
 return d;
}

export function storyboardPathOutcomesFixture(configured=true){
 const d=storyboardPathRulesFixture(),[place,,other]=d.entities;
 const node=d.checks.find(c=>c.name==='合成读数检定')!.node;
 place.states[0].values.push(0,'受阻');
 if(!configured)place.states[0].transitions=[];
 node.conditions={predicate:'state',entity:place.id,key:'mode',value:false};
 node.check.push={risk:'增加耗时',goal:'再读一次',situation:'读数失败',minutes:1};
 const otherState={op:'state',args:{entity:other.id,key:'mode',value:false}};
 node.branches.success.effects.unshift(copy(otherState));
 node.branches.push_failure={text:'额外结果',effects:[copy(otherState)]};
 return d;
}

export function storyboardAnswerOutcomesFixture(){
 const d=storyboardPathRulesFixture(),[place,,other,,exit]=d.entities;
 const answer=d.answers[0],check=d.checks.find(c=>c.source.answer===answer.id)!;
 answer.body_ref=d.texts[0].id;delete answer.body;answer.effects=[];
 exit.states=[{key:'signal',name:'指示灯',values:['暗','亮'],transitions:[['暗','亮'],['亮','暗']]}];
 d.paths[1].conditions.items.push({predicate:'state',entity:exit.id,key:'signal',value:'亮'});
 const state=(entity:string,key:string,value:unknown)=>({op:'state',args:{entity,key,value}});
 check.name='合成回答检定';
 check.node={key:'reply',check:{kind:'attribute',attribute:'int'},branches:{
  success:{effects:[{op:'mechanism',args:{code:'magic.invocation',parameters:{
   family:'contact',mp:1,target:'self',conditions:{predicate:'always'},on_success:[
    state(place.id,'mode',true),state(other.id,'mode',true),state(exit.id,'signal','亮'),
   ],
  }}}]},failure:{text:'保留失败描述',effects:[]},
 }};
 return d;
}

export function storyboardPlaybackFixture(){
 const d=storyboardFixture(),phase=d.phases[0].id,actor=d.entities[2].id;
 addMarker(d,phase,120).name='末尾标记';
 addMarker(d,phase,900).name='幕结束后的标记';
 addMarker(d,phase,60).name='首个标记';
 ensureNode(d,phase,actor).hidden=true;
 ensureBoard(d,phase).end_minute=120;
 const longerLine=d.storyboard_cues.find(row=>row.text==='合成行动 B')!;
 longerLine.text=longerLine.text.padEnd(32,'字');
 const cue=addAction(d,phase,actor,60,'合成行动 C\n第二行');
 d.storyboard_cues.pop();
 const first=d.storyboard_cues.findIndex(row=>row.text==='合成行动 A');
 d.storyboard_cues.splice(first+1,0,cue);
 return d;
}

export function storyboardRingFixture(){
 const d=storyboardFixture(),phase=d.phases[0].id,location=d.entities[0].id;
 const third=record('entities',{kind:'actor',name:'合成角色 C'});
 d.entities.push(third);
 setLocation(d,phase,third.id,30,location);
 setLocation(d,phase,d.entities[2].id,30,location);
 setLocation(d,phase,d.entities[1].id,45,location);
 addMarker(d,phase,60);addMarker(d,phase,90);
 return d;
}

export function storyboardDialogueFixture(){
 const d=storyboardFixture();
 const phase=d.phases[0].id;
 const a=ensureNode(d,phase,d.entities[1].id),b=ensureNode(d,phase,d.entities[2].id);
 setLocation(d,phase,b.entity,0,d.entities[0].id);
 const say=(node:string,round:number,text:string,branch='')=>d.storyboard_cues.push(record('storyboard_cues',
  {kind:'dialogue',node,at_minute:7,round,text,scene:'合成交谈',branch,listeners:[]}));
 say(a.id,1,'甲发言');say(b.id,1,'乙同时发言');say(b.id,2,'乙再回答');
 say(a.id,1,'甲的分支','甲路线');say(b.id,1,'乙的分支','乙路线');
 return d;
}
