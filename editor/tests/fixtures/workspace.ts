import {collections,record,type Document} from '../../src/model';
export function fixture():Document{
 const d={id:crypto.randomUUID(),format_version:1,rule_id:'rule-coc7',title:'合成工作区',summary:'',opening:'',start:{},rule_config:{},...Object.fromEntries(collections.map(k=>[k,[]]))} as Document;
 const location=record('entities',{kind:'location',name:'合成地点'});const actor=record('entities',{kind:'actor',name:'角色 A'});const other=record('entities',{kind:'actor',name:'角色 B'});const item=record('entities',{kind:'item',name:'物品'});d.entities.push(location,actor,other,item);d.start.location=location.id;d.placements.push(record('placements',{location:location.id,entity:item.id}));
 const first=record('keywords',{actor:actor.id,name:'甲'});const second=record('keywords',{actor:actor.id,name:'乙'});const answer=record('answers',{actor:actor.id,body:'共享正文',effects:[{op:'state',args:{entity:item.id,key:'mode',value:'open'},when:{predicate:'always'}}]});d.keywords.push(first,second);d.answers.push(answer);d.dialogue_links.push(record('dialogue_links',{keyword:first.id,answer:answer.id}),record('dialogue_links',{keyword:second.id,answer:answer.id}));d.checks.push(record('checks',{source:{type:'answer',answer:answer.id},trigger:'answer'}));return d;
}
export function deferred<T>(){let resolve!:(v:T)=>void;let reject!:(e:any)=>void;const promise=new Promise<T>((ok,no)=>{resolve=ok;reject=no;});return {promise,resolve,reject};}

export function scheduleFixture():Document{
 const d=fixture();const second=record('entities',{kind:'location',name:'合成目的地'});d.entities.push(second);
 d.start.time={day:1,minute_of_day:480};d.entities[1].initial.location=d.entities[0].id;d.entities[1].initial.vitals={hp:7};
 d.paths.push(record('paths',{from:d.entities[0].id,to:second.id,direction:'both'}));
 d.events.push(record('events',{name:'合成事件'}));
 const fields={actor:d.entities[1].id,from:d.entities[0].id,to:second.id};
 d.actor_schedules.push(record('actor_schedules',{...fields,name:'较晚行程',trigger:{kind:'time',at:{day:2,minute_of_day:0}}}),
  record('actor_schedules',{...fields,name:'较早行程',trigger:{kind:'time',at:{day:1,minute_of_day:600}}}),
  record('actor_schedules',{...fields,name:'同刻行程',trigger:{kind:'time',at:{day:1,minute_of_day:600}}}));
 return d;
}

export const healthCases=[
 {initial:{},expected:'normal'},
 {initial:{consciousness:'unconscious'},expected:'unconscious'},
 {initial:{dying_state:'dying',consciousness:'unconscious'},expected:'dying'},
 {initial:{dying_state:'stable',consciousness:'unconscious'},expected:'stable'},
 {initial:{death_state:'dead'},expected:'dead'},
 {initial:{death_state:'dead',dying_state:'stable',consciousness:'conscious'},expected:'dead'},
];

export function groupedConditions(){return [
 {group:3,condition:{predicate:'always'},entity:'synthetic-evidence'},
 {group:9,condition:{predicate:'always'}},
 {group:3,condition:{predicate:'not',item:{predicate:'always'}}},
];}
