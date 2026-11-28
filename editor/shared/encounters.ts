import {z} from 'zod';
import {rows,recordName,type Row} from './authoring-queries.js';

export const encounterNames = {combat:'战斗',chase:'追逐'} as const;
export const moveNames = {melee:'近战攻击',parley:'交涉（说服检定）',wait:'等待'} as const;
export const branchNames = {success:'成功',failure:'失败',fumble:'大失败',push_failure:'孤注一掷失败'} as const;
export const obstacleNames = {clear:'畅通',hazard:'危险路段',barrier:'阻挡路段'} as const;
export const conditionNames = {choice:'玩家选择',round:'进入战斗回合',down:'角色失去战斗能力',parley:'角色交涉成功',arrive:'角色抵达地点',catch:'追方追上逃方',ended:'规则已结束'} as const;
const id = z.string().max(100);
const title = z.string().max(200);
const triggerSchema = z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('enter')}),
  z.strictObject({kind:z.literal('offer'),label:title}),
  z.strictObject({kind:z.literal('action'),action:id}),
  z.strictObject({kind:z.literal('check'),check:id,branch:z.enum(['success','failure','fumble','push_failure'])}),
]);
const whenSchema = z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('choice')}),z.strictObject({kind:z.literal('ended')}),
  z.strictObject({kind:z.literal('round'),round:z.number().int().min(1).max(999)}),
  z.strictObject({kind:z.literal('down'),actor:id}),z.strictObject({kind:z.literal('parley'),actor:id}),
  z.strictObject({kind:z.literal('arrive'),actor:id,location:id}),
  z.strictObject({kind:z.literal('catch'),pursuer:id,fugitive:id}),
]);
const outcomeSchema = z.strictObject({
  label:title,when:whenSchema,next:z.discriminatedUnion('kind',[
    z.strictObject({kind:z.literal('narrate'),body:z.string().max(8000)}),
    z.strictObject({kind:z.literal('text'),text:id}),z.strictObject({kind:z.literal('scene'),location:id}),
    z.strictObject({kind:z.literal('action'),action:id}),
  ]),
});
const common = {id:z.string().uuid(),name:title,phase:id,location:id,trigger:triggerSchema,outcomes:z.array(outcomeSchema).max(12)};
export const encounterSchema = z.discriminatedUnion('kind',[
  z.strictObject({...common,kind:z.literal('combat'),participants:z.array(z.strictObject({actor:id})).max(20),moves:z.array(z.enum(['melee','parley','wait'])).max(3)}),
  z.strictObject({...common,kind:z.literal('chase'),participants:z.array(z.strictObject({actor:id,role:z.enum(['pursuer','fugitive']),start:id})).max(20),
    route:z.array(z.strictObject({path:id,reverse:z.boolean(),kind:z.enum(['clear','hazard','barrier']),skill:id,label:title})).max(32)}),
]);
export type Encounter = z.infer<typeof encounterSchema>;
export type Chase = Extract<Encounter,{kind:'chase'}>;
export type Combat = Extract<Encounter,{kind:'combat'}>;
export type EncounterTrigger = Encounter['trigger'];
export type EncounterOutcome = Encounter['outcomes'][number];
export type OutcomeCondition = EncounterOutcome['when'];
export type Draft = Record<string,unknown>;

export function directedPath(path:{from:string;to:string},reverse:boolean){
  return reverse?{from:path.to,to:path.from}:{from:path.from,to:path.to};
}
export function routeEnds(path:Row,reverse:boolean){return directedPath({from:path.from,to:path.to},reverse);}
export function entityName(doc:Draft,id:string){
  return id==='self'?'调查员':rows(doc,'entities').find(e=>e.id===id)?.name||'待选对象';
}
export function sourceName(doc:Draft,e:Pick<Encounter,'trigger'|'location'>){
  const t=e.trigger;
  if(t.kind==='enter')return '进入'+entityName(doc,e.location);
  if(t.kind==='offer')return '玩家行动 · '+(t.label||'待命名');
  if(t.kind==='action')return '行动后 · '+(rows(doc,'actions').find(r=>r.id===t.action)?.name||'待选行动');
  return (rows(doc,'checks').find(r=>r.id===t.check)?.name||'待选检定')+' · '+branchNames[t.branch];
}
export function continuationName(doc:Draft,next:EncounterOutcome['next']){
  if(next.kind==='narrate')return next.body.trim()||'继续当前剧情';
  if(next.kind==='scene')return '进入场景 · '+entityName(doc,next.location);
  const row=rows(doc,next.kind==='action'?'actions':'texts').find(r=>r.id===(next.kind==='action'?next.action:next.text));
  return (next.kind==='action'?'解锁行动 · ':'显示正文 · ')+(row?recordName(row,'未命名'):'待选择');
}
export function conditionName(doc:Draft,w:OutcomeCondition){
  switch(w.kind){
    case 'round':return '进入第 '+w.round+' 回合';
    case 'parley':return entityName(doc,w.actor)+'交涉成功';
    case 'down':return entityName(doc,w.actor)+'失去战斗能力';
    case 'arrive':return entityName(doc,w.actor)+'抵达'+entityName(doc,w.location);
    case 'catch':return entityName(doc,w.pursuer)+'追上'+entityName(doc,w.fugitive);
    default:return conditionNames[w.kind];
  }
}
export function newEncounter(kind:Encounter['kind'],phase:string,location:string,trigger:EncounterTrigger,id:string=crypto.randomUUID()):Encounter{
  const base={id,name:'',phase,location,trigger,outcomes:[
    {label:kind==='combat'?'撤离战斗':'放弃追逐',when:{kind:'choice' as const},next:{kind:'narrate' as const,body:''}},
    {label:kind==='combat'?'战斗结束':'追逐结束',when:{kind:'ended' as const},next:{kind:'narrate' as const,body:''}},
  ]};
  return kind==='combat'?{...base,kind,participants:[{actor:'self'}],moves:['melee','wait']}:
    {...base,kind,participants:[{actor:'self',role:'pursuer',start:location}],route:[]};
}
