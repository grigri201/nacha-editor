import {ruleConditions,type SceneLinkRule} from '../shared/scene-link-rules';
import {branchConditionText} from './storyboard-branches';
import {checkText,ownedCheckNode,ruleDescriptions,type Fields} from './storyboard-path-details';
import {outcomes,type Document,type Row} from './model';
import {timeText} from './time';
import type {TimeMarker} from './storyboard-model';

export type LinkNote={caption:string;detail:string};
export const shortLabel=(value:string,limit:number)=>Array.from(value).length<=limit?value:Array.from(value).slice(0,limit-1).join('')+'…';

/** Format once per document/phase, independently of the moving canvas. */
export function linkLabels(doc:Document,phase:string,skills:{code:string;name:string}[],rules:Map<string,SceneLinkRule[]>,markers:TimeMarker[]){
  const {name,condition,records}=ruleDescriptions(doc);
  const names=new Map(skills.map(skill=>[skill.code,skill.name]));
  const check=(spec:Fields|undefined,compact=false)=>checkText(spec,names,name,compact);
  function note(rule:SceneLinkRule,location:string):LinkNote[] {
    if(rule.location&&rule.location!==location)return [];
    const relevant=ruleConditions(rule,phase,location);
    if(relevant.includes(false))return [];
    const requirements=[...new Set(relevant.flatMap(r=>typeof r==='boolean'?[]:[condition(r)]))];
    let trigger='';
    if(rule.trigger?.kind==='time')trigger=timeText(rule.trigger.at);
    if(rule.trigger?.kind==='event_completed')trigger='「'+name(rule.trigger.event)+'」完成';
    const result=(rule.results??[]).map(b=>outcomes[b]??b).join('或');
    if(!rule.check&&!requirements.length&&!rule.effect&&!trigger)return [];
    const resultLabel=result==='任一结果'?'（任一结果）':result;
    const shortCheck=check(rule.check,true)+resultLabel;
    const requirement=shortCheck||trigger||requirements[0]||rule.name;
    const source=shortLabel(rule.name,9);
    const subject=rule.effect&&requirement!==rule.name?rule.effect+'（'+source+'）':rule.effect??source;
    const caption=subject+' · '+shortLabel(requirement,24);
    const detail=[rule.name,check(rule.check),result,trigger,...requirements,rule.effect].filter(Boolean).join(' · ');
    return [{caption,detail}];
  }
  const byCard=new Map<string,Map<string,LinkNote[]>>();
  function at(owner:string,location:string):LinkNote[] {
    let places=byCard.get(owner);
    if(!places){places=new Map();byCard.set(owner,places);}
    const previous=places.get(location);
    if(previous)return previous;
    const entries=rules.get(owner)??[];
    const notes=[...entries.filter(r=>r.effect),...entries.filter(r=>!r.effect)].flatMap(r=>note(r,location));
    const unique=[...new Map(notes.map(n=>[n.detail,n])).values()];
    places.set(location,unique);
    return unique;
  }
  const branches=markers.flatMap(marker=>{
    const branch=marker.branches?.find(b=>b.target===marker.selected_track);
    if(!branch||branch.condition.kind==='always')return [];
    const c=branch.condition;
    const desc=branchConditionText(doc,c);
    const spec=c.kind==='check'&&records.get(c.check)?.node?.check;
    const summary=spec?check(spec,true)+(c.kind==='check'&&c.passed?'通过':'未通过'):desc;
    return [{minute:marker.at_minute,note:{caption:'线路 · '+shortLabel(summary,24),detail:branch.target+' · '+desc+(spec?' · '+check(spec):'')}}];
  });
  function path(row:Row){
    const labels:string[]=[];
    if(row.conditions&&row.conditions.predicate!=='always')labels.push(condition(row.conditions));
    for(const link of row.outcome_checks??[]){
      const spec=ownedCheckNode(doc,{...link,id:link.record} as Parameters<typeof ownedCheckNode>[1])?.check;
      if(spec)labels.push(check(spec,true));
    }
    return [...new Set(labels)];
  }
  const arrivals=new Map([...rules].map(([id,entries])=>[id,[...new Set(entries.flatMap(r=>r.effect&&r.location?[r.location]:[]))]]));
  return {at,branches,arrivals,paths:new Map(doc.paths.map(row=>[row.id,path(row)]))};
}
