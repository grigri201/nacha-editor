import {rows,type Row} from './authoring-queries.js';

const informationFields = ['text','truth'] as const;
type InformationField = typeof informationFields[number];
type Fields = Record<string,any>;
type Draft = Record<string,unknown>;

export function informationIsTruth(info:Fields,field:InformationField):boolean {
  return info.truth_fields === undefined ? field === 'truth' : info.truth_fields.includes(field);
}

export function informationPassages(info:Fields,linkedBody:unknown) {
  return informationFields.flatMap(field=>{
    const body = field === 'text' ? linkedBody : info.truth;
    return typeof body === 'string' && body.trim() ? [{field,body,isTruth:informationIsTruth(info,field)}] : [];
  });
}

export function locationBody(location:Fields,texts:ReadonlyMap<string,unknown>):string {
  const body = location.description_ref ? texts.get(location.description_ref) : location.description;
  return String(body || location.properties?.public_description || '');
}

export function publicLocationBody(location:Fields,texts:ReadonlyMap<string,unknown>):string {
  const base=locationBody(location,texts);
  if (!location.description_is_truth) return base;
  const publicBody=location.properties?.public_description;
  return typeof publicBody==='string' && publicBody.trim()!==base.trim() ? publicBody : '';
}

export function publicSceneBody(location:Fields,phase:string,texts:ReadonlyMap<string,unknown>):string {
  const override = location.phase_descriptions?.find((r:Fields)=>r.phase===phase && r.mode==='override');
  return override && !override.description_is_truth ? locationBody(override,texts) : publicLocationBody(location,texts);
}

export type TruthSource =
  | {kind:'information';id:string;field:InformationField}
  | {kind:'location';id:string}
  | {kind:'phase';id:string;phase:string}
  | {kind:'scene';id:string};
export type TruthEntry = {source:TruthSource;title:string;context:string;body:string;isTruth:boolean;phase?:string};

export function truthEntries(doc:Draft):TruthEntry[] {
  const entries:TruthEntry[] = [];
  const texts = new Map(rows(doc,'texts').map(r=>[r.id,r.body]));
  const phases = new Map(rows(doc,'phases').map(r=>[r.id,r.name]));
  for (const info of rows(doc,'information')) {
    for (const part of informationPassages(info,texts.get(info.text))) {
      entries.push({source:{kind:'information',id:info.id,field:part.field},title:info.name||'未命名线索',context:'模组线索',body:part.body,isTruth:part.isTruth});
    }
  }
  const locations = new Map(rows(doc,'entities').filter(r=>r.kind==='location').map(r=>[r.id,r]));
  for (const location of locations.values()) {
    const title = location.name || '未命名地点';
    const body = locationBody(location,texts);
    if (body.trim()) entries.push({source:{kind:'location',id:location.id},title,context:'地点基础描述',body,isTruth:location.description_is_truth===true});
    for (const override of location.phase_descriptions??[]) {
      if (override.mode!=='override') continue;
      const body = locationBody(override,texts);
      if (body.trim()) entries.push({source:{kind:'phase',id:location.id,phase:override.phase},title,context:(phases.get(override.phase)||'未命名幕')+' · 分幕描述',phase:override.phase,body,isTruth:override.description_is_truth===true});
    }
  }
  const boards = new Map(rows(doc,'storyboards').map(r=>[r.id,r.phase]));
  const nodes = new Map(rows(doc,'storyboard_nodes').map(r=>[r.id,r]));
  for (const cue of rows(doc,'storyboard_cues')) {
    if (cue.kind!=='scene' || !cue.text?.trim()) continue;
    const node = nodes.get(cue.node),location = node && locations.get(node.entity);
    const phase = node && boards.get(node.storyboard);
    if (!location || !phase) continue;
    const context = [phases.get(phase)||'未命名幕',cue.track||'主线','+'+cue.at_minute+' 分钟'].join(' · ');
    entries.push({source:{kind:'scene',id:cue.id},title:location.name||'未命名地点',context,phase,body:cue.text,isTruth:cue.is_truth===true});
  }
  return entries;
}

export function setTruth(doc:Draft,source:TruthSource,enabled:boolean) {
  if (source.kind==='information') {
    const info = rows(doc,'information').find(r=>r.id===source.id);
    if (info) info.truth_fields = informationFields.filter(field=>field===source.field ? enabled : informationIsTruth(info,field));
  } else if (source.kind==='scene') {
    const cue = rows(doc,'storyboard_cues').find(r=>r.id===source.id && r.kind==='scene');
    if (cue) cue.is_truth = enabled;
  } else {
    const location = rows(doc,'entities').find(r=>r.id===source.id && r.kind==='location');
    const row = source.kind==='phase' ? location?.phase_descriptions?.find((r:Fields)=>r.phase===source.phase && r.mode==='override') : location;
    if (row) row.description_is_truth = enabled;
  }
}

/** Older clients can omit the classification. Match original records by stable ID, including overrides by phase. */
export function preserveTruthFields(doc:Draft,previous:Draft,restore=false) {
  function inherit(row:Fields,old:Fields|undefined,key:string,fallback:boolean|string[]) {
    if (row[key]!==undefined || old?.[key]===undefined) return;
    const value=restore ? fallback : old[key];
    row[key]=Array.isArray(value)?[...value]:value;
  }
  function pair(collection:'information'|'entities'|'storyboard_cues',apply:(row:Row,old?:Row)=>void) {
    const old = new Map(rows(previous,collection).map(r=>[r.id,r]));
    if (!old.size || !Array.isArray(doc[collection])) return;
    for (const row of rows(doc,collection)) if (row && typeof row==='object') apply(row,old.get(row.id));
  }
  pair('information',(row,old)=>{
    inherit(row,old,'truth_fields',['truth']);
  });
  pair('storyboard_cues',(row,old)=>{
    if (row.kind==='scene') inherit(row,old,'is_truth',false);
  });
  pair('entities',(row,old)=>{
    if (row.kind!=='location') return;
    inherit(row,old,'description_is_truth',false);
    if (!Array.isArray(row.phase_descriptions)) return;
    const prior = new Map<string,Fields>((old?.phase_descriptions??[]).map((r:Fields)=>[r.phase,r]));
    for (const r of row.phase_descriptions) if (r?.mode==='override') inherit(r,prior.get(r.phase),'description_is_truth',false);
  });
}
