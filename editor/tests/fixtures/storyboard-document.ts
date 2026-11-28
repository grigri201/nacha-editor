import { editDocument } from './edit-document.js';
import { recordTemplate } from '../../server-ts/document-edits.js';
import { object,list,text,type JsonObject } from '../../../packages/contracts/json-data.js';
import { COLLECTIONS,need } from '../../server-ts/document.js';
import type { ReferenceCheck } from '../../server-ts/storyboard.js';
export function storyboardDocument() {
  const {doc,source} = editDocument(),location = object(list(doc.entities)[0]),phase = recordTemplate('phases'),board = recordTemplate('storyboards',{phase:phase.id!,origin:{day:2,minute_of_day:0}});
  const actorNode = recordTemplate('storyboard_nodes',{storyboard:board.id!,entity:source.id!}),locationNode = recordTemplate('storyboard_nodes',{storyboard:board.id!,entity:location.id!});
  doc.phases = [phase]; doc.storyboards = [board]; doc.storyboard_nodes = [actorNode,locationNode];
  doc.storyboard_cues = [recordTemplate('storyboard_cues',{node:actorNode.id!,kind:'location',location:location.id!,at_minute:0}),recordTemplate('storyboard_cues',{node:actorNode.id!,kind:'action',text:'合成行动',at_minute:5}),recordTemplate('storyboard_cues',{node:actorNode.id!,kind:'location',location:null,at_minute:10})];
  doc.storyboard_markers = [recordTemplate('storyboard_markers',{storyboard:board.id!,at_minute:5,name:''})];
  return {doc,phase,board,actorNode,locationNode,location};
}
export function referenceCheck(doc:JsonObject):ReferenceCheck {
  const index = new Map(COLLECTIONS.flatMap(c => list(doc[c]).map(object).map(r => [text(r.id),{collection:c,row:r}] as const)));
  return (value,path,collections,kinds) => {const found = typeof value === 'string' ? index.get(value) : undefined; need(found,path,'引用不存在'); need(!collections || collections.has(found.collection),path,'引用类型错误'); need(!kinds || kinds.has(text(found.row.kind)),path,'对象类型不符合要求');};
}
