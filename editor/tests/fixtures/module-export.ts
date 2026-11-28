import {object,list,type JsonObject} from '../../../packages/contracts/json-data.js';
import {storyboardDocument} from './storyboard-document.js';
import {recordTemplate} from '../../server-ts/document-edits.js';

export function exportFixture(){
  const {doc,phase,location,actorNode}=storyboardDocument();
  doc.title='模组导出样张';phase.name='场景与角色';phase.body='本页展示场景、角色行动与物品检定的排版。';
  const actor=object(list(doc.entities).find(e=>object(e).id===actorNode.entity));
  actor.name='合成角色';location.name='合成场景';
  const asset=recordTemplate('assets',{file_id:'11111111-1111-4111-8111-111111111111',mime:'image/png'});
  doc.assets=[asset];location.scene_image_asset=asset.id!;
  doc.opening='![开场配图](/api/modules/'+doc.id+'/files/'+asset.file_id+')';
  const second=recordTemplate('phases',{name:'场景与角色',body:'下一幕正文'});
  list(doc.phases).push(second);
  const item=recordTemplate('entities',{kind:'item',name:'合成物品',initial:{location:location.id!}});
  list(doc.entities).push(item);
  const check=recordTemplate('checks',{name:'观察痕迹',source:{type:'item',location:location.id!,item:item.id!},trigger:'observe'});
  const node=object(check.node);
  object(node.check).skill='spot_hidden';
  node.branches=Object.fromEntries(['success','failure','fumble'].map((key,i)=>[key,{text:['发现细节','痕迹模糊','纸张破损'][i]!,effects:[]}]));
  doc.checks=[check];
  const action=recordTemplate('actions',{name:'查看物品',subject:item.id!,duration_minutes:5,plan:{format_version:1,steps:[{key:'inspect',check_ref:check.id!}]}});
  doc.actions=[action];
  function line(round:number,body:string):JsonObject {
    return recordTemplate('storyboard_cues',{kind:'dialogue',scene:'询问',round,branch:'',node:actorNode.id!,listeners:[],at_minute:2,duration_minutes:3,text:body});
  }
  list(doc.storyboard_cues).push(line(2,'第二句。'),line(1,'第一句。'));
  return {doc,asset};
}

/** Deliberately store locations and content out of reading order. The ids are local to this in-memory fixture. */
export function exportOrderFixture() {
  const location=(id:string,name:string)=>({id,name,kind:'location',description:name+'的描述'});
  const path=(from:string,to:string,distance_mm:number|bigint|null,direction='both')=>({id:from+'-'+to,from,to,distance_mm,direction});
  const roll=(text:string)=>({key:'roll',check:{kind:'attribute',attribute:'int'},branches:{
    success:{text},failure:{text:'普通失败'},fumble:{text:'严重失败'},
  }});
  const doc={
    id:'export-order',title:'合成导出',start:{actor:'reader',location:'entry'},
    phases:[{id:'phase',name:'测试幕'}],
    entities:[
      location('island','独立地点'),location('upstream','单向入口'),location('far','远端'),
      location('side','侧间'),location('inner','内间'),location('near','近端'),location('entry','起点'),location('annex','附室'),
      {id:'reader',kind:'actor',name:'调查员甲'},
      {id:'speaker',kind:'actor',name:'角色乙'},
      {id:'prop',kind:'object',name:'物件甲',properties:{capabilities:[{label:'转动物件',node:roll('能力结果')}]}},
      {id:'item',kind:'item',name:'物品乙',initial:{location:'entry'}},
      {id:'loose',kind:'container',name:'未定位容器'},
    ],
    paths:[path('entry','far',90,'one'),path('side','entry',5),path('entry','near',2),path('near','inner',4),
      path('upstream','entry',0,'one'),path('side','annex',null,'one')],
    placements:[
      {id:'place-item',entity:'item',location:'near'},{id:'place-prop',entity:'prop',location:'entry'},
      {id:'place-action',action:'placed',location:'entry'},
    ],
    storyboards:[{id:'board',phase:'phase'}],
    storyboard_nodes:[{id:'speaker-node',entity:'speaker',storyboard:'board'},{id:'entry-node',entity:'entry',storyboard:'board'},
      {id:'reader-node',entity:'reader',storyboard:'board'}],
    storyboard_cues:[
      {id:'speech',kind:'dialogue',node:'speaker-node',at_minute:1,scene:'初遇',round:1,text:'时间轴对白',listeners:[]},
      {id:'response',kind:'dialogue',node:'reader-node',at_minute:1,scene:'初遇',round:2,text:'调查员接话',listeners:['speaker']},
      {id:'arrives',kind:'location',node:'speaker-node',at_minute:0,location:'entry'},
      {id:'changes-place',kind:'location',node:'speaker-node',at_minute:3,location:'near'},
      {id:'scenery',kind:'scene',node:'entry-node',at_minute:0,text:'开场所见'},
    ],
    keywords:[{id:'keyword',actor:'speaker',name:'询问来意'}],
    answers:[{id:'reply',actor:'speaker',body_ref:'reply-text'},
      {id:'later-reply',actor:'speaker',title:'追问',body:'近端的补充回答',conditions:{predicate:'at',location:'near'}}],
    dialogue_links:[{id:'dialogue',keyword:'keyword',answer:'reply'}],
    texts:[{id:'reply-text',body:'角色的成功回答'},{id:'clue-text',body:'可发现的细节'}],
    information:[{id:'clue',name:'信息丙',text:'clue-text',truth:'守密人的补充'}],
    routes:[{id:'discover',information:'clue',conditions:{predicate:'at',location:'entry'}}],
    checks:[
      {id:'near-check',source:{type:'item',location:'near',item:'item'},trigger:'acquire',name:'近处检定',node:roll('近处物品结果')},
      {id:'conversation',source:{type:'answer',answer:'reply'},trigger:'answer',name:'对话判断',node:roll('')},
      {id:'entry-check',source:{type:'item',location:'entry',item:'item'},trigger:'observe',name:'起点检定',node:roll('起点物品结果')},
    ],
    actions:[
      {id:'survey',subject:'entry',name:'勘察四周',plan:{steps:[roll('场景检定结果')]}},
      {id:'conditional',subject:'reader',name:'侧间的行动',conditions:{predicate:'at',location:'side'},plan:{steps:[roll('侧间结果')]}},
      {id:'placed',name:'地点关联的行动',plan:{steps:[roll('地点关联结果')]}},
      {id:'inspect',subject:'item',name:'细看物品',conditions:{predicate:'at',location:'entry'},plan:{steps:[{key:'reuse',check_ref:'entry-check'}]}},
    ],
    events:[{id:'event',name:'未定位事件',plan:{steps:[roll('事件结果')]}}],
  };
  return {doc,path,location};
}

/** Generic editor records for a time cue, a conditional interaction, and two simultaneous independent events. */
export function exportChangesFixture() {
  const room='station';
  const spawn=(entity:string)=>({op:'mechanism',args:{code:'entity.spawn',parameters:{entity,destination:room}}});
  const at={predicate:'at',location:room},time={predicate:'time',minimum:12};
  const auto=(text:string,effects:ReturnType<typeof spawn>[]=[])=>({steps:[{key:'automatic',branches:{automatic:{text,effects}}}]});
  const trigger={predicate:'all',items:[at,time,{predicate:'state',entity:room,key:'mode',value:'就绪'}]};
  return {
    title:'合成场景变化',start:{location:room},phases:[{id:'p',name:'合成幕'}],
    entities:[
      {id:room,kind:'location',name:'采样区',description:'台面上放着仪器。',states:[{key:'mode',name:'工作模式'}]},
      {id:'scale',kind:'object',name:'刻度盘',initial:{location:room}},
      {id:'tag',kind:'item',name:'读数卡',initial:{spawn:false}},
      {id:'probe',kind:'object',name:'探头',initial:{spawn:false}},
      {id:'visitor',kind:'actor',name:'记录员',initial:{spawn:false},description:'记录员的资料'},
      {id:'helper',kind:'actor',name:'复核员',initial:{spawn:false},description:'复核员的资料'},
    ],
    placements:['tag','probe','visitor','helper'].map(entity=>({id:'place-'+entity,location:room,entity})),
    actions:[
      {id:'read',subject:'scale',name:'读取刻度',plan:{steps:[{key:'read',check:{kind:'attribute',attribute:'int'},branches:{
        success:{text:'读数清晰。',effects:[spawn('tag')]},failure:{text:'读数偏移。',effects:[spawn('helper')]},
        fumble:{text:'指针对不上标记。'},
      }}]}},
      {id:'turn',subject:'tag',name:'翻看卡片',plan:auto('背面有刻度表。')},
      {id:'probe-action',subject:'probe',name:'接上探头',plan:auto('读数稳定。')},
      {id:'sample',subject:room,name:'采样',conditions:{predicate:'time',minimum:16},plan:auto('采样完成。')},
      {id:'verify',subject:'helper',name:'请求复核',plan:auto('复核完成。')},
    ],
    events:[
      {id:'arrive',name:'交接开始',trigger,plan:auto('蓝灯亮起。\n\n还有一张空表。\n\n记录员：“开始记录。”',[spawn('visitor'),spawn('probe')])},
      {id:'independent',name:'独立信号',trigger:{predicate:'all',items:[at,time]},plan:auto('另一盏灯熄灭。')},
    ],
    storyboards:[{id:'board',phase:'p'}],
    storyboard_nodes:[{id:'scene',entity:room,storyboard:'board'},{id:'actor',entity:'visitor',storyboard:'board'}],
    storyboard_cues:[
      {id:'reply',kind:'dialogue',node:'actor',at_minute:12,scene:'交接',round:1,text:'开始记录。'},
      {id:'late',kind:'scene',node:'scene',at_minute:12,text:'蓝灯亮起。'},
      {id:'alternate',kind:'scene',node:'scene',at_minute:12,track:'支线',text:'支线灯光。'},
      {id:'position',kind:'location',node:'actor',at_minute:12,location:room},
      {id:'other',kind:'scene',node:'scene',at_minute:12,text:'另一盏灯熄灭。'},
      {id:'early',kind:'scene',node:'scene',at_minute:4,text:'指针轻轻摆动。'},
      {id:'initial',kind:'scene',node:'scene',at_minute:0,text:'初始刻度为零。'},
    ],
  };
}

export function pdfPaginationFixture() {
  const action=(i:number)=>({id:'a'+i,subject:'room',name:'操作标记'+i+'号',plan:{steps:[{
    key:'roll',check:{kind:'attribute',attribute:'int'},branches:{
      success:{text:'首项开始'+i+'号。'+'完整结果。'.repeat(16)+'首项结束'+i+'号。'},
      failure:{text:'次项开始'+i+'号。'+'另一结果。'.repeat(20)+'次项结束'+i+'号。'},
    },
  }]}});
  return {title:'通用分页夹具',entities:[{id:'room',kind:'location',name:'合成地点'}],
    actions:Array.from({length:16},(_,i)=>action(i))};
}
