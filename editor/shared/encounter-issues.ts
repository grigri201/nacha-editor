import {belongsToPhase,rows,type Collection} from './authoring-queries.js';
import {routeEnds,type Encounter,type Draft} from './encounters.js';

export type EncounterIssue={path:string;message:string;invalid?:boolean};

/** Both the inspector and the publication gate use the same referential and playable-draft checks. */
export function encounterIssues(doc:Draft,e:Encounter,skills:ReadonlySet<string>):EncounterIssue[]{
  const issues:EncounterIssue[]=[];
  const issue=(path:string,message:string,invalid=false)=>issues.push({path,message,invalid});
  function reference(value:string,collection:Collection,path:string,kind?:string){
    if(!value){issue(path,'请选择'+(({phases:'所属幕',checks:'检定',actions:'行动',texts:'正文',paths:'通道'} as Record<string,string>)[collection]|| (kind==='actor'?'角色':'地点')));return;}
    const row=rows(doc,collection).find(r=>r.id===value);
    if(!row || kind&&row.kind!==kind){issue(path,'引用不存在或类型不正确',true);return;}
    return row;
  }
  if(!e.name.trim())issue('/name','请填写遭遇名称');
  reference(e.phase,'phases','/phase');
  const location=reference(e.location,'entities','/location','location');
  if(location&&!belongsToPhase(location,e.phase))issue('/location','触发地点未关联到本幕');
  const t=e.trigger;
  if(t.kind==='offer'&&!t.label.trim())issue('/trigger/label','请填写玩家可见的行动名称');
  if(t.kind==='action'||t.kind==='check'){
    const isCheck=t.kind==='check';
    const row=reference(isCheck?t.check:t.action,isCheck?'checks':'actions','/trigger/'+t.kind);
    if(row&&!belongsToPhase(row,e.phase))issue('/trigger','触发来源未关联到本幕');
    if(t.kind==='check'&&row&&!row.node?.branches?.[t.branch])issue('/trigger/branch','检定缺少所选结果分支');
  }
  const party=new Set(e.participants.map(p=>p.actor));
  if(party.size!==e.participants.length)issue('/participants','同一角色不能重复参加',true);
  if(!party.has('self'))issue('/participants','请将调查员加入遭遇');
  if(party.size<2)issue('/participants','至少需要两名参与者');
  for(const [i,p] of e.participants.entries()){
    if(p.actor!=='self'){
      const actor=reference(p.actor,'entities','/participants/'+i+'/actor','actor');
      if(actor&&!belongsToPhase(actor,e.phase))issue('/participants/'+i+'/actor','参与角色未关联到本幕');
      if(p.actor && p.actor===(doc.start as {actor?:string})?.actor)issue('/participants/'+i+'/actor','开局调查员请使用「调查员」席位',true);
    }
  }
  const nodes=new Set<string>();
  if(e.kind==='combat'){
    if(e.moves.includes('parley')&&!skills.has('persuade'))issue('/moves','当前规则目录缺少交涉所需的说服技能');
    if(!e.moves.length)issue('/moves','请选至少一种回合行动');
    if(new Set(e.moves).size!==e.moves.length)issue('/moves','回合行动重复',true);
  }else{
    if(!e.route.length)issue('/route','请选择追逐路段');
    const neighbors=new Map<string,string[]>(),directions=new Set<string>();
    for(const [i,edge] of e.route.entries()){
      const p='/route/'+i,path=reference(edge.path,'paths',p+'/path');
      if(path){
        const {from,to}=routeEnds(path,edge.reverse);
        if(edge.reverse&&path.direction!=='both')issue(p,'此通道只允许正向通行');
        const key=from+'>'+to;
        if(directions.has(key))issue(p,'路线重复经过同一有向通道',true);
        directions.add(key);nodes.add(from);nodes.add(to);
        for(const [a,b] of [[from,to],[to,from]] as const)neighbors.set(a,[...(neighbors.get(a)||[]),b]);
      }
      if(edge.skill&&!skills.has(edge.skill))issue(p+'/skill','未收录的障碍检定技能',true);
    }
    if([...nodes].some(id=>!rows(doc,'entities').some(r=>r.id===id&&belongsToPhase(r,e.phase))))issue('/route','路线上的地点须关联到本幕');
    if(nodes.size){
      const visited=new Set<string>(),queue=[nodes.values().next().value!];
      while(queue.length){const node=queue.pop()!;if(visited.has(node))continue;visited.add(node);queue.push(...(neighbors.get(node)||[]));}
      if(visited.size!==nodes.size)issue('/route','所选路段须连成一条可分岔的路线');
    }
    for(const side of ['pursuer','fugitive'])if(!e.participants.some(p=>p.role===side))issue('/participants','追逐需要追方和逃方');
    e.participants.forEach((p,i)=>{
      reference(p.start,'entities','/participants/'+i+'/start','location');
      if(p.start&&nodes.size&&!nodes.has(p.start))issue('/participants/'+i+'/start','参与者起点须在所选路线上');
      if(p.actor==='self'&&p.start!==e.location)issue('/location','调查员起点须与触发地点一致');
    });
  }
  const labels=new Set<string>(),conditions=new Set<string>();
  for(const [i,o] of e.outcomes.entries()){
    const p='/outcomes/'+i,w=o.when,n=o.next,label=o.label.trim();
    if(w.kind==='round'&&(!Number.isSafeInteger(w.round)||w.round<1||w.round>999))issue(p+'/when/round','回合数须为 1 至 999 的整数');
    if(!label)issue(p+'/label','请填写结果名称');
    if(label&&labels.has(label))issue(p+'/label','结果名称重复');
    labels.add(label);
    if(w.kind!=='choice'){
      const key=JSON.stringify(w);
      if(conditions.has(key))issue(p+'/when','结束条件重复');
      conditions.add(key);
    }
    if((w.kind==='arrive'||w.kind==='catch')&&e.kind!=='chase'||(w.kind==='round'||w.kind==='down'||w.kind==='parley')&&e.kind!=='combat')issue(p+'/when','结束条件与遭遇类型不符',true);
    if('actor' in w&&!party.has(w.actor))issue(p+'/when/actor','结束条件须选择参与角色');
    if(w.kind==='arrive'){
      reference(w.location,'entities',p+'/when/location','location');
      if(w.location&&!nodes.has(w.location))issue(p+'/when/location','抵达地点须位于所选路线');
    }
    if(w.kind==='catch'&&e.kind==='chase'&&(!e.participants.some(p=>p.role==='pursuer'&&p.actor===w.pursuer)||!e.participants.some(p=>p.role==='fugitive'&&p.actor===w.fugitive)))issue(p+'/when','请分别选择参与的追方和逃方');
    if(w.kind==='parley'&&e.kind==='combat'&&!e.moves.includes('parley'))issue(p+'/when','请勾选「交涉」回合行动');
    if(n.kind==='scene')reference(n.location,'entities',p+'/next/location','location');
    if(n.kind==='text')reference(n.text,'texts',p+'/next/text');
    if(n.kind==='action'){
      reference(n.action,'actions',p+'/next/action');
      if(t.kind==='action'&&n.action===t.action)issue(p+'/next/action','后续行动不能锁住所属遭遇的触发行动');
    }
  }
  if(!e.outcomes.some(o=>o.when.kind==='ended'))issue('/outcomes','请为「规则已结束」配置后续，例如起跑时逃方全部脱离');
  return issues;
}
