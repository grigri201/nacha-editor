import {fromMarkdown} from 'mdast-util-from-markdown';
import type {Nodes} from 'mdast';
import {fileStem,type Layout} from './export-format.js';
import {belongsToPhase,rows,type Row} from './authoring-queries.js';
import {conversationKey,manuscriptScenes} from './export-scenes.js';
import {cuePassages,sceneStages,type SceneStage} from './export-scene-changes.js';
import {conditionInScene,type SceneLinkRule} from './scene-link-rules.js';
import {ruleDescriptions} from './rule-descriptions.js';
import {conditionAtLocation,objectLabels} from './scene-objects.js';
import {timeText} from '../src/time.js';
import {encounterNames,moveNames,obstacleNames,entityName,sourceName,conditionName,continuationName,routeEnds,type Encounter} from './encounters.js';
import {storyboardDuration} from './action-timing.js';
import {informationPassages,publicSceneBody,truthEntries,type TruthEntry} from './truth.js';
export type Chapter = {name:string;markdown:string};
const inline = (v:unknown) => String(v??'').replace(/\s+/g,' ').trim().replace(/[\\*_`\[\]<>#]/g,'\\$&');
const bold = (v:string) => '**'+v+'**';
const quote = (v:string) => v.split('\n').map(s=>'> '+s).join('\n');
const outcomes:Record<string,string> = {success:'成功',failure:'失败',fumble:'大失败',push_failure:'孤注一掷失败'};
const difficulties:Record<string,string> = {regular:'常规',hard:'困难',extreme:'极难',critical:'大成功'};
const attributes:Record<string,string> = {str:'力量',con:'体质',siz:'体型',dex:'敏捷',app:'外貌',int:'智力',pow:'意志',edu:'教育'};
const triggers:Record<string,string> = {observe:'观察',interact:'互动',acquire:'尝试获取'};

function dialogueTopics(doc:Record<string,unknown>,keywords:Row[],answers:Row[],entities:Map<string,Row>) {
  const byId=new Map(answers.map(a=>[a.id,a])),linked=new Set<string>();
  const links=rows(doc,'dialogue_links');
  function topic(row:Row,title:string,replies:Row[]) {
    return {row,title,replies,shown:new Set<string>(),printed:false};
  }
  const topics=keywords.map(key=>{
    const replies:Row[]=[];
    for(const link of links)if(link.keyword===key.id){
      const reply=byId.get(link.answer);
      if(reply){replies.push(reply);linked.add(reply.id);}
    }
    return topic(key,key.name,replies);
  });
  for(const row of answers)if(!linked.has(row.id))topics.push(topic(row,row.title||entities.get(row.actor)?.name,[row]));
  return topics;
}

/** Produce the same reading order and portable asset references for both formats. */
export function manuscript(doc:Record<string,unknown>,layout:Layout,assetPath:(fileId:string)=>string,skillNames:ReadonlyMap<string,string>,pdf=false) {
  const styled=(role:string,body:string)=>pdf&&body?.trim()?'<!-- pdf:'+role+' -->\n\n'+body+'\n\n<!-- pdf:end -->':body;
  const title=String(doc.title||'未命名模组'),phases=rows(doc,'phases');
  const texts=new Map(rows(doc,'texts').map(r=>[r.id,r.body]));
  const entities=new Map(rows(doc,'entities').map(r=>[r.id,r]));
  const descriptions=ruleDescriptions(doc);
  const assets=new Map(rows(doc,'assets').map(r=>[r.id,r.file_id]));
  const info=new Map<string,string>();
  const entries=truthEntries(doc);
  const usedTexts=new Set<string>();
  const placedInformation=new Set<string>();
  for (const row of rows(doc,'information')) {
    const body=informationPassages(row,texts.get(row.text)).filter(p=>!p.isTruth).map(p=>p.body).join('\n\n');
    info.set(row.id,body);
    if(row.key)info.set(row.key,body);
    usedTexts.add(row.text);
  }
  for (const location of entities.values()) {
    if (location.description_is_truth) usedTexts.add(location.description_ref);
    for (const override of location.phase_descriptions??[]) if (override.description_is_truth) usedTexts.add(override.description_ref);
  }
  function read(r:Record<string,any>,field:string):string {
    const ref=r[field+'_ref'];
    if(ref)usedTexts.add(ref);
    return String(ref?texts.get(ref)??'':r[field]??'');
  }
  const prefix='/api/modules/'+doc.id+'/files/';
  const portraitAndSceneFiles=new Set([...entities.values()].flatMap(e=>[assets.get(e.portrait_asset),assets.get(e.scene_image_asset)]).filter(Boolean));
  const illustratedEntities=new Set<string>();
  function image(id:string,name:string,entityId:string,usage='') {
    const fid=assets.get(id);
    if(!fid||illustratedEntities.has(entityId))return '';
    illustratedEntities.add(entityId);
    return '!['+inline(name)+']('+prefix+fid+(usage?' "'+usage+'"':'')+')';
  }
  const opening=['# '+inline(title),doc.summary,styled('reading',String(doc.opening??''))].filter(Boolean).join('\n\n');
  const chapters:Chapter[]=[];
  for(const [index,phase] of (phases.length?phases:[{id:'',name:'模组正文'}]).entries()){
    const scope=(r:Row)=>belongsToPhase(r,phase.id);
    const checks=rows(doc,'checks').filter(scope);
    const answers=rows(doc,'answers').filter(scope);
    const keywords=rows(doc,'keywords').filter(scope);
    const topics=dialogueTopics(doc,keywords,answers,entities);
    const context=manuscriptScenes(doc,phase.id);
    const {scenes,other,nodes,investigator}=context;
    const name=String(phase.name||'未命名幕');
    const lines:string[]=[];
    const add=(...parts:string[])=>{for(const p of parts)if(p?.trim())lines.push(p);};
    add('## '+inline(name),phase.summary,styled('reading',read(phase,'body')));
    function step(node:Record<string,any>,reply='',editAutomatic?:(body:string)=>string) {
      const spec=node.check;
      if(spec){
        const kind=skillNames.get(spec.skill)??attributes[spec.attribute]??({san:'理智',luck:'幸运',combined:'联合检定'} as Record<string,string>)[spec.kind]??spec.skill??'待选';
        add(bold('检定 · '+inline(kind)+'（'+(difficulties[spec.difficulty??'regular']??'常规')+'难度）'));
      }
      add(node.decision?.prompt);
      const results=[];
      for(const [key,b] of Object.entries(node.branches??{})){
        const branch=b as Record<string,any>;
        const branchText=read(branch,'text');
        const body=key==='success'&&reply?[...new Set([reply,branchText].filter(Boolean))].join('\n\n'):branchText;
        if(key==='automatic'){add(styled('automatic',editAutomatic?editAutomatic(body):body));continue;}
        const label=outcomes[key]??node.decision?.choices?.find((c:Row)=>c.key===key)?.label??key;
        results.push('- '+bold(inline(label))+'　'+(body||'（无分支正文）').replaceAll('\n','\n  '));
      }
      add(styled('results',results.join('\n')));
    }
    const checkById=new Map(checks.map(c=>[c.id,c]));
    const answerById=new Map(answers.map(a=>[a.id,a]));
    const coveredChecks=new Set<string>();
    const answerHomes=new Map<string,string>(),coveredCapabilities=new Set<Record<string,any>>();
    const deferredOwners=new Set<Row>();
    const informationById=new Map(rows(doc,'information').map(r=>[r.id,r]));
    function encounter(e:Encounter) {
      add(bold(encounterNames[e.kind]+' · '+inline(e.name)),inline(sourceName(doc,e)));
      if(e.kind==='combat')add('参战角色　'+e.participants.map(p=>inline(entityName(doc,p.actor))).join('、'),'回合行动　'+e.moves.map(m=>moveNames[m]).join('、'));
      else{
        add(e.participants.map(p=>'- '+(p.role==='pursuer'?'追方':'逃方')+'　'+inline(entityName(doc,p.actor))+' · '+inline(entityName(doc,p.start))).join('\n'));
        add(e.route.flatMap(s=>{
          const path=rows(doc,'paths').find(p=>p.id===s.path);if(!path)return [];
          const {from,to}=routeEnds(path,s.reverse);
          return ['- '+[entityName(doc,from)+' → '+entityName(doc,to),s.label,obstacleNames[s.kind],s.kind!=='clear'?(skillNames.get(s.skill)??'敏捷'):''].filter(Boolean).map(inline).join(' · ')];
        }).join('\n'));
      }
      add(bold('结束与后续'),e.outcomes.map(o=>'- '+inline(o.label)+'（'+inline(conditionName(doc,o.when))+'） → '+inline(continuationName(doc,o.next))).join('\n'));
    }
    for(const where of [...scenes,other]){
      const location=where.location,begin=lines.length;
      const {opening,changes}=sceneStages(where,context,entities,texts);
      const sceneActions=new Set([opening,...changes].flatMap(s=>s.actions));
      const localChecks=new Set<string>(),localActions=new Set<string>(),introduced=new Set<string>(),ownersShown=new Set<Row>();
      function group(title:string,write:()=>void,nested=false) {
        const at=lines.length;
        write();
        if(location&&lines.length>at)lines.splice(at,0,(nested?'##### ':'#### ')+title);
      }
      function requirements(conditions:Record<string,any>[],place?:string) {
        return [...new Set(conditions.map(c=>conditionInScene(c,phase.id,place)).filter(c=>c!==true)
          .map(c=>c===false?'条件不满足':descriptions.condition(c)))];
      }
      function showCheck(check:Row) {
        localChecks.add(check.id);
        coveredChecks.add(check.id);
        const source=check.source;
        let reply='';
        if(source?.type==='item'){
          const item=entities.get(source.item);
          add(bold('物品交互 · '+inline(item?.name??'未命名物品')),(triggers[check.trigger]??'互动')+'「'+inline(item?.name)+'」 · '+inline(check.name));
        }else{
          add(bold('对话检定 · '+inline(check.name)));
          const answer=answerById.get(source?.answer);
          if(answer)reply=read(answer,'body');
        }
        if(check.node)step(check.node,reply);
      }
      function planStep(node:Record<string,any>,owner?:string,editAutomatic?:(body:string)=>string,title?:string) {
        if(!pdf||node.label!==title)add(node.label);
        if(!node.check_ref){step(node,'',editAutomatic);return;}
        const check=checkById.get(node.check_ref);
        if(!check)return;
        const source=check.source;
        if(source?.type==='item'&&source.item===owner&&source.location===location?.id&&!localChecks.has(check.id)){
          showCheck(check);
        }else{
          const answer=answerById.get(source?.answer);
          const context=source?.type==='item'?[entities.get(source.location)?.name,entities.get(source.item)?.name]:
            [entities.get(answer?.actor)?.name,answer?.title];
          add('关联检定 · '+[...context,check.name].filter(Boolean).map(inline).join('／'));
        }
      }
      function action(row:Row) {
        localActions.add(row.id);
        add(styled('action',bold('行动 · '+inline(row.name)+'（预估'+(row.duration_minutes??0)+'分钟）')),image(row.image_asset,row.name,row.id,'正文插图'));
        const guards=requirements([row.visibility,row.conditions].filter(Boolean),location?.id);
        if(guards.length)add('可行动条件 · '+inline(guards.join(' 且 ')));
        for(const node of row.plan?.steps??[])planStep(node,row.subject,undefined,row.name);
        if(pdf)add('<!-- pdf:action-end -->');
      }
      function ownerContent(owner:Row) {
        if(ownersShown.has(owner))return;
        ownersShown.add(owner);
        function available(condition:Record<string,any>|undefined) {
          if(!location||!condition||conditionAtLocation(condition,phase.id,location.id).value!==false)return true;
          deferredOwners.add(owner);
          return false;
        }
        for(const topic of topics.filter(t=>t.row.actor===owner.id)){
          if(!available(topic.row.conditions))continue;
          const replies=topic.replies.flatMap(row=>{
            if(!available(row.conditions))return [];
            const guarded=checks.filter(c=>c.source?.answer===row.id);
            const active=guarded.filter(c=>available(c.node?.conditions));
            if(guarded.length&&!active.length)return [];
            const unread=active.filter(c=>!coveredChecks.has(c.id));
            if(!location&&topic.shown.has(row.id)&&!unread.length)return [];
            return [{row,unread}];
          });
          if(!replies.length&&(topic.replies.length||!location&&topic.printed))continue;
          add(bold('对话 · '+inline(topic.title)));
          topic.printed=true;
          for(const {row,unread} of replies){
            topic.shown.add(row.id);
            const earlier=answerHomes.get(row.id);
            if(earlier&&!unread.length){add('回答见'+earlier+'。');continue;}
            if(!earlier)answerHomes.set(row.id,(location?'「'+inline(location.name)+'」的':'')+'「'+inline(topic.title)+'」');
            if(unread.length)for(const check of unread)showCheck(check);
            else add(quote(bold(inline(owner.name))+'　'+read(row,'body')));
          }
        }
        for(const capability of owner.properties?.capabilities??[]){
          if(!available(capability.conditions)||!available(capability.node?.conditions)||!location&&coveredCapabilities.has(capability))continue;
          coveredCapabilities.add(capability);
          add(styled('action',bold('操作 · '+inline(capability.label))));
          if(capability.node)planStep(capability.node,owner.id);
          if(pdf)add('<!-- pdf:action-end -->');
        }
        for(const row of where.actions)if(row.subject===owner.id&&!sceneActions.has(row)&&!localActions.has(row.id))action(row);
        for(const check of checks)if(check.source?.type==='item'&&check.source.item===owner.id&&
          check.source.location===location?.id&&!localChecks.has(check.id))showCheck(check);
      }
      function actor(id:string|undefined,availability='') {
        if(!id||introduced.has(id))return;
        const entity=entities.get(id);
        if(!entity||!where.actors.has(entity))return;
        introduced.add(id);
        add(styled('person',bold((entity===investigator?'调查员':'NPC')+' · '+inline(entity.name)+(entity.nickname?'｜'+inline(entity.nickname):''))),
          availability,image(entity.portrait_asset,entity.name,entity.id),styled('description',read(entity,'description')));
        ownerContent(entity);
      }
      function timeline(events:Row[],present:(id:string|undefined)=>void){
        const talks=new Map<string,Row[]>();
        for(const c of events.filter(c=>c.kind==='dialogue')){
          const k=conversationKey(c),talk=talks.get(k)??[];talk.push(c);talks.set(k,talk);
        }
        for(const c of events){
          const id=nodes.get(c.node),speaker=id?entities.get(id):undefined;
          if(c.kind==='dialogue'){
            const key=conversationKey(c),talk=talks.get(key);if(!talk)continue;
            talks.delete(key);
            talk.sort((a,b)=>a.round-b.round);
            for(const line of talk)for(const participant of [nodes.get(line.node),...(line.listeners??[])]){
              if(participant!==investigator?.id)present(participant);
            }
            add(bold('对话 · '+inline([c.scene,c.branch].filter(Boolean).join('／'))),
              talk.map(line=>quote(bold(inline(entities.get(nodes.get(line.node)!)?.name))+'　'+line.text)).join('\n>\n'));
          }else if(c.kind==='action'){
            present(id);add(bold('行动 · '+inline(speaker?.name)+'（预估'+storyboardDuration(c)+'分钟）'),c.text);
          }else if(c.kind==='status'){present(id);add(inline(speaker?.name)+' · '+({normal:'正常',abnormal:'异常',dead:'死亡'} as Record<string,string>)[c.status]);}
        }
      }
      if(location){
        const override=location.phase_descriptions?.find((o:Row)=>o.phase===phase.id&&o.mode==='override'&&!o.description_is_truth);
        usedTexts.add((override??location).description_ref);
        add(styled('scene','### '+inline(location.name)),image(location.scene_image_asset,location.name,location.id),styled('description',publicSceneBody(location,phase.id,texts)));
      }
      const shownObjects=new Set<string>();
      function ruleNote(rule:SceneLinkRule,current:SceneStage) {
        const result=(rule.results??[]).map(k=>outcomes[k]??k).join('或');
        const isCause=current.cause?.source===rule.source||rule.source.collection==='events'&&rule.source.id===current.event?.id;
        const guards=requirements(rule.conditions.filter(c=>c!==current.event?.trigger),
          rule.source.collection==='routes'?location?.id:undefined);
        if(rule.source.collection==='routes')return guards.join(' 且 ');
        const trigger=isCause?result:'「'+rule.name+'」'+(result==='任一结果'?'（任一结果）':result)+'后';
        return [trigger,...guards].filter(Boolean).join('，');
      }
      function renderStage(current:SceneStage) {
        const later=current!==opening;
        const {event,cause,minute,track}=current;
        const conditions=new Map([...current.rules].map(([id,rules])=>[id,[...new Set(rules.map(r=>ruleNote(r,current)).filter(Boolean))].join(' 或 ')]));
        const different=new Set(conditions.values());
        const sharedCondition=cause&&!event&&different.size===1?[...different][0]:'';
        if(later){
          const time=minute!==undefined?'第 '+minute+' 分钟':'';
          const title=event?.name??(cause?'完成「'+cause.name+'」后':current.objects.length?'对象在此出现时':'角色在此出场时');
          add('#### 场景变化 · '+[time||inline(title),track&&'线路「'+inline(track)+'」'].filter(Boolean).join(' · '));
          if(event){
            if(time)add(bold('事件 · '+inline(event.name)));
            const guards=requirements([event.trigger].filter(Boolean));
            if(guards.length)add('触发条件 · '+inline(guards.join(' 且 ')));
          }else if(time&&cause?.source.collection==='events')add(bold('事件 · '+inline(cause.name)));
          if(cause?.trigger?.kind==='event_completed')add('触发条件 · 事件「'+inline(descriptions.name(cause.trigger.event))+'」完成后');
          if(cause?.trigger?.kind==='time')add('行程 · '+inline(cause.name)+'（'+timeText(cause.trigger.at)+'）');
          if(sharedCondition)add('触发条件 · '+inline(sharedCondition));
        }else if(track)add(bold('线路 · '+inline(track)));
        function availability(id:string,label:string){
          const note=conditions.get(id);
          return note&&note!==sharedCondition?label+' · '+inline(note):'';
        }
        const shownHere=new Set<string>();
        function present(id:string|undefined){
          if(!id||!current.actors.has(id)||shownHere.has(id))return;
          shownHere.add(id);
          const note=availability(id,'出场条件');
          if(!introduced.has(id)){actor(id,note);return;}
          if(current.rules.has(id)||current.cues.some(c=>c.kind==='location'&&nodes.get(c.node)===id&&c.location===location?.id)){
            add(inline(entities.get(id)?.name)+'抵达'+inline(location?.name)+'。',note);
          }
        }
        const cues=current.cues;
        for(const c of cues)if(c.kind==='scene')add(styled('reading',c.text));
        for(const c of cues)if(c.kind==='location'&&c.location!==location?.id)
          add(inline(entities.get(nodes.get(c.node)!)?.name)+'离开这里'+(c.location?'，前往「'+inline(entities.get(c.location)?.name)+'」':'')+'。');
        if(event){
          const echoed=new Set(cues.flatMap(c=>cuePassages(c,entities.get(nodes.get(c.node)!)?.name)));
          function unique(body:string){
            const paragraphs=body.split(/\n\s*\n/);
            const remaining=paragraphs.filter(p=>!echoed.has(p.trim()));
            return remaining.length===paragraphs.length?body:remaining.join('\n\n');
          }
          for(const node of event.plan?.steps??[])planStep(node,undefined,unique);
        }
        group('场景对象',()=>{
          for(const obj of current.objects){
            if(obj.kind==='information'&&!obj.body)continue;
            const note=availability(obj.id,later?'出现条件':'发现条件');
            if(shownObjects.has(obj.id)){add(inline(obj.name)+'在此出现。',note);continue;}
            shownObjects.add(obj.id);
            const heading=bold(objectLabels[obj.kind]+' · '+inline(obj.name));
            if(obj.kind==='information'){
              placedInformation.add(obj.id);
              add(styled('object',heading),note,image(informationById.get(obj.id)?.image_asset,obj.name,obj.id,'正文插图'),obj.body);
            }else{
              const owner=entities.get(obj.id)!;
              add(styled('object',heading),note,image(owner.item_image_asset,obj.name,obj.id,'物品图'),read(owner,'description'));
              ownerContent(owner);
            }
          }
        },later);
        const activity=cues.filter(c=>c.kind!=='scene'&&c.kind!=='location');
        const investigatorCue=(c:Row)=>!!investigator&&nodes.get(c.node)===investigator.id&&c.kind!=='dialogue';
        group('NPC 与对话',()=>{
          timeline(activity.filter(c=>!investigatorCue(c)),present);
          for(const id of current.actors)if(id!==investigator?.id)present(id);
        },later);
        group('调查员行动与检定',()=>{
          present(investigator?.id);
          timeline(activity.filter(investigatorCue),present);
          if(!later&&location)ownerContent(location);
          for(const row of current.actions)if(!localActions.has(row.id))action(row);
        },later);
      }
      renderStage(opening);
      for(const change of changes)renderStage(change);
      if(where===other)for(const owner of deferredOwners){
        const at=lines.length;
        ownerContent(owner);
        if(lines.length>at)lines.splice(at,0,bold(inline(owner.name)));
      }
      for(const row of where.actions)if(!localActions.has(row.id))action(row);
      for(const check of checks)if(!coveredChecks.has(check.id)&&(where===other||check.source?.location===location?.id))showCheck(check);
      if(location)for(const e of rows(doc,'encounters') as Encounter[])if(e.phase===phase.id&&e.location===location.id)encounter(e);
      if(where===other&&lines.length>begin)lines.splice(begin,0,'### 幕内其他内容');
    }
    if(phase.outro)add(bold('幕末'),phase.outro);
    if(phase.note)add(bold('守密人笔记'),phase.note);
    if(index===phases.length-1||!phases.length)for(const e of rows(doc,'endings')){
      add('### 结局 · '+inline(e.name),read(e,'description'),read(e,'epilogue'));
    }
    chapters.push({name:String(index+1).padStart(Math.max(2,String(phases.length).length),'0')+' '+fileStem(name),markdown:lines.join('\n\n')});
  }
  const documents=layout==='whole'?[{name:fileStem(title),markdown:[opening,...chapters.map(c=>c.markdown)].join('\n\n')}]:
    chapters.map((c,i)=>({...c,markdown:(i===0?opening:'# '+inline(title))+'\n\n'+c.markdown}));
  const mentioned=new Set(documents.flatMap(c=>Array.from(c.markdown.matchAll(/\{\{content:([^}]+)\}\}/g),m=>m[1])));
  const referencedInfo=new Set(rows(doc,'information').filter(r=>mentioned.has(r.key)||mentioned.has(r.id)).map(r=>r.id));
  function section(heading:string,items:TruthEntry[]) {
    if(!items.length)return '';
    return '\n\n## '+heading+'\n\n'+items.map(item=>['### '+inline(item.title),inline(item.context),item.body].join('\n\n')).join('\n\n');
  }
  const last=documents[documents.length-1]!;
  for(const t of rows(doc,'texts'))if(!usedTexts.has(t.id) && t.body?.includes(prefix)){
    last.markdown+='\n\n### '+inline(t.name)+'\n\n'+t.body;
  }
  last.markdown+=section('调查员可能获知',entries.filter(e=>e.source.kind==='information'&&!e.isTruth&&!referencedInfo.has(e.source.id)&&!placedInformation.has(e.source.id)));
  for(const [i,chapter] of documents.entries()){
    const relevant=entries.filter(e=>e.isTruth && (layout==='whole'||(e.phase ? e.phase===phases[i]?.id : chapter===last)));
    chapter.markdown+=section('真相（守密人）',relevant);
  }
  // Visit the finished manuscript in reading order, including images in authored Markdown.
  const seen=new Set<string>();
  for(const chapter of documents){
    let source=chapter.markdown.replace(/\{\{content:([^}]+)\}\}/g,(match,key)=>info.get(key)??match);
    const tree=fromMarkdown(source);
    const definitions=new Map(tree.children.flatMap(n=>n.type==='definition'?[[n.identifier,n.url] as const]:[]));
    const edits:{start:number;end:number;value:string}[]=[];
    function visit(node:Nodes){
      const url=node.type==='imageReference'?definitions.get(node.identifier):'url' in node?node.url:undefined;
      if(url?.startsWith(prefix)&&node.position){
        const id=url.slice(prefix.length);
        const start=node.position.start.offset!,end=node.position.end.offset!;
        if(node.type==='image'||node.type==='imageReference'){
          const explicit=node.type==='image' && (node.title==='正文插图'||node.title==='物品图');
          if(!explicit && portraitAndSceneFiles.has(id)&&seen.has(id))edits.push({start,end,value:''});
          else if(node.type==='image')edits.push({start,end,value:'!['+inline(node.alt)+']('+assetPath(id)+')'});
          if(!explicit)seen.add(id);
        }else if(node.type==='link'||node.type==='definition'){
          // Links can contain inline formatting; replace only the URL.
          const offset=source.lastIndexOf(url,end-url.length);
          if(offset>=start)edits.push({start:offset,end:offset+url.length,value:assetPath(id)});
        }
      }
      if('children' in node)for(const child of node.children)visit(child);
    }
    visit(tree);
    for(const edit of edits.sort((a,b)=>b.start-a.start))source=source.slice(0,edit.start)+edit.value+source.slice(edit.end);
    chapter.markdown=source+'\n';
  }
  return documents;
}
