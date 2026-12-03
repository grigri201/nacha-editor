/** Complete authoring validation pipeline; catalog provider is required, never silently bypassed. */
import { object,list,text,type JsonObject } from '../../packages/contracts/json-data.js';
import { truth } from '../../packages/contracts/values.js';
import { issues as placementIssues } from '../../packages/contracts/initial-placement.js';
import { staticTruth } from '../../packages/contracts/phases.js';
import { Invalid,need } from './document.js';
import { ValidationContext,get } from './validation-context.js';
import { PlanValidation } from './plan-validation.js';
import type { ContractMetadata } from './effect-validation.js';
import { validateDocumentFields } from './document-validation.js';
import { validatePhaseAssociations,validatePhase } from './phase-validation.js';
import { validateEntity,type EntityCatalog } from './entity-validation.js';
import { validatePlacement,validatePath,validateSchedule } from './movement-validation.js';
import {encounterSchema} from '../shared/encounters.js';
import {encounterIssues} from '../shared/encounter-issues.js';
import { lacksEndingConditions } from '../shared/preview-endings.js';
import { validateRecord } from './record-validation.js';
import { validateStoryboard } from './storyboard.js';
import type { Validate } from './store.js';
export type AuthoringCatalog = ContractMetadata & EntityCatalog;
export function documentValidator(catalogFor:(document:JsonObject)=>AuthoringCatalog):Validate {
  return (input,previous,mode) => {
    const skipEnding = (row:JsonObject) => mode === 'preview' && lacksEndingConditions(row);
    const ctx = new ValidationContext(input,previous),doc = ctx.doc,catalog = catalogFor(doc),v = new PlanValidation(ctx,catalog),startMinute = validateDocumentFields(v);
    const placementPairs = new Set<string>(),dialoguePairs = new Set<string>(),holderEdges = new Map<string,string>();
    for (const {collection:c,row:r,path:p} of ctx.index.values()) {
      if (c === 'endings' && skipEnding(r)) continue;
      validatePhaseAssociations(ctx,c,r,p);
      if (c === 'phases') validatePhase(v,r,p);
      else if (c === 'entities') validateEntity(v,r,p,holderEdges,catalog);
      else if (c === 'placements') validatePlacement(ctx,r,p,placementPairs);
      else if (c === 'paths') validatePath(ctx,r,p);
      else if (c === 'encounters') {
        const parsed=encounterSchema.safeParse(r);
        if(!parsed.success){const error=parsed.error.issues[0]!;throw new Invalid(p+'/'+error.path.join('/'),'遭遇字段不符合格式：'+error.message);}
        for(const issue of encounterIssues(doc,parsed.data,v.skills)){
          if(issue.invalid)throw new Invalid(p+issue.path,issue.message);
          ctx.issue(p+issue.path,issue.message);
        }
        parsed.data.outcomes.forEach((o,i)=>{if(o.next.kind==='narrate')ctx.text(o.next.body,p+'/outcomes/'+i+'/next/body');});
      }
      else if (c === 'actor_schedules') validateSchedule(ctx,r,p,startMinute);
      else {
        if (c==='storyboard_cues' && r.kind==='scene') ctx.text(r.text,p+'/text');
        validateRecord(v,c,r,p,dialoguePairs);
      }
    }
    for (const start of holderEdges.keys()) {const seen = new Set<string>(); let cursor = start; while (holderEdges.has(cursor)) {need(!seen.has(cursor),'/entities','容器持有链不能形成循环'); seen.add(cursor); cursor = holderEdges.get(cursor)!;}}
    const start = object(doc.start),selection = truth(start.characters) ? object(start.characters) : {},presetIds = new Set(list(get(selection,'presets',[]))),pool = new Set(list(get(object(get(selection,'custom',{})),'items',[])).map(text));
    for (const preset of list(doc.investigators).map(object)) if (presetIds.has(preset.id!)) for (const item of list(get(preset,'items',[]))) pool.add(text(item));
    for (const placement of placementIssues(list(doc.entities).map(object),start,pool,'id')) {if (placement.incomplete) ctx.issue(placement.path,placement.message,placement.code); else throw new Invalid(placement.path,placement.message);}
    const phases = list(doc.phases).map(object),phaseIds = phases.map(p => text(p.id)),startIndex = phaseIds.indexOf(String(start.phase));
    if (phases.length) {
      if (mode !== 'preview' && !truth(doc.endings)) ctx.issue('/phases/'+(phases.length-1)+'/exit','尚未配置结局，最后阶段将无法结束；请补充结局及其条件');
      if (startIndex >= 0) for (const [i,phase] of phases.entries()) if (i >= startIndex && staticTruth(object(phase.exit ?? {}).condition,text(phase.id),new Set(phaseIds.slice(startIndex,i))) === false) ctx.issue('/phases/'+i+'/exit/condition','离幕条件与阶段顺序矛盾：当前或未来阶段不能要求已完成，未经过的阶段也不会自动完成');
    }
    const checks = list(doc.checks).map(object);
    for (const [i,answer] of list(doc.answers).map(object).entries()) if (checks.some(x => object(get(x,'source',{})).type === 'answer' && object(x.source).answer === answer.id) && truth(answer.effects)) ctx.issue('/answers/'+i+'/effects','有检定的回答只能配置检定分支效果，请整理回答自身效果后再发布');
    for (const [i,check] of checks.entries()) {
      const source = object(get(check,'source',{})),entry = ctx.index.get(String(source.answer)); if (source.type !== 'answer' || !entry) continue;
      const answer = entry.row,success = object(get(object(get(object(get(check,'node',{})),'branches',{})),'success',{})),body = get(success,'text','');
      if (truth(success.text_ref) || body !== '' && body !== get(answer,'body','')) ctx.issue('/checks/'+i+'/node/branches/success','成功使用原回答正文，请移除不同的成功正文或共享引用后再发布');
    }
    const priorities = list(doc.endings).map(object).filter(e => !skipEnding(e) && 'priority' in e).map(e => e.priority);
    need(priorities.every(x => typeof x === 'bigint' || typeof x === 'number' && Number.isSafeInteger(x)) && new Set(priorities.map(String)).size === priorities.length,'/endings','结局优先级须为互不重复的整数');
    need(list(doc.investigators).length <= 20,'/investigators','最多 20 张预设调查员'); validateStoryboard(doc,previous,ctx.ref.bind(ctx));
    return {refs:ctx.refs.filter(r => !r.path.endsWith('/file_id')),issues:ctx.issues};
  };
}
