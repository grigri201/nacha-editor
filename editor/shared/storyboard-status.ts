import {storyboardRoute} from './storyboard-route.js';

export const conditionLabels = {normal:'正常',abnormal:'异常',dead:'死亡'} as const;
export type Condition = keyof typeof conditionLabels;
export function isCondition(value:unknown):value is Condition {
  return typeof value==='string' && Object.hasOwn(conditionLabels,value);
}

type Fields = Record<string,unknown>;
type StatusDocument = {
  phases:Fields[]; storyboards:Fields[]; storyboard_nodes:Fields[];
  storyboard_markers:Fields[]; storyboard_cues:Fields[];
};

/** Carry the last condition on the selected route into subsequent phases. */
export function storyboardConditions(doc:StatusDocument,phase:string,minute:number) {
  const result=new Map<string,Condition>();
  const changes=doc.storyboard_cues.filter(c=>c.kind==='status');
  if(!changes.length)return result;
  const nodes=new Map(doc.storyboard_nodes.map(node=>[node.id,node]));
  for(const row of doc.phases){
    const board=doc.storyboards.find(board=>board.phase===row.id);
    if(board){
      const current=row.id===phase;
      const until=current?minute:Number(board.end_minute??Infinity);
      const markers=doc.storyboard_markers.filter(m=>m.storyboard===board.id).map(m=>({
        at_minute:Number(m.at_minute),track:String(m.track??''),
        ...(typeof m.selected_track==='string'?{selected_track:m.selected_track}:{}),
      }));
      const route=storyboardRoute(markers);
      const latest=new Map<string,number>();
      for(const cue of changes){
        const node=nodes.get(cue.node),at=Number(cue.at_minute);
        if(node?.storyboard!==board.id || typeof node?.entity!=='string' || at>until ||
          (cue.track??'')!==route.trackAt(at) || !isCondition(cue.status))continue;
        if(at>=(latest.get(node.entity)??-1)){
          latest.set(node.entity,at);
          result.set(node.entity,cue.status);
        }
      }
    }
    if(row.id===phase)break;
  }
  return result;
}
