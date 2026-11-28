import { object,list,text,type JsonObject } from '../../../packages/contracts/json-data.js';
import { recordTemplate as make } from '../../server-ts/document-edits.js';
import { storyboardDocument } from './storyboard-document.js';

export function authorQueryFixture(moduleId:string) {
  const {doc,phase,board,location,actorNode} = storyboardDocument();
  doc.id=moduleId;
  object(list(doc.checks)[0]).trigger='answer';
  const [speaker,listener] = list(doc.entities).slice(1).map(object) as [JsonObject,JsonObject];
  const otherPhase=make('phases'), otherBoard=make('storyboards',{phase:otherPhase.id!});
  const otherNode=make('storyboard_nodes',{storyboard:otherBoard.id!,entity:speaker.id!});
  const listenerNode=make('storyboard_nodes',{storyboard:board.id!,entity:listener.id!});
  const otherLocation=make('entities',{kind:'location'});
  const event=make('events',{phase_scope:{mode:'selected',phase_ids:[otherPhase.id!]}});
  const path=make('paths',{from:otherLocation.id!,to:location.id!,direction:'one'});
  const atTime=make('actor_schedules',{actor:speaker.id!,from:otherLocation.id!,to:location.id!,trigger:{kind:'time',at:{day:1,minute_of_day:600}}});
  const atEvent=make('actor_schedules',{actor:speaker.id!,from:otherLocation.id!,to:location.id!,trigger:{kind:'event_completed',event:event.id!}});
  const disabled=make('actor_schedules',{actor:listener.id!,from:otherLocation.id!,to:location.id!,enabled:false});
  const away=make('actor_schedules',{actor:listener.id!,from:location.id!,to:otherLocation.id!});
  const branch=make('storyboard_markers',{storyboard:board.id!,at_minute:10,branches:[{target:'甲',condition:{kind:'always'}}],selected_track:'甲'});
  const cue=(node:JsonObject,minute:number,round:number,body:string,extra:JsonObject={})=>make('storyboard_cues',{
    kind:'dialogue',node:node.id!,at_minute:minute,round,scene:'合成交谈',text:body,branch:'',listeners:[],...extra
  });
  const lines=[
    cue(actorNode,10,1,'选择',{track:'甲',branch:'回应'}),
    cue(listenerNode,10,2,'回复',{track:'甲',listeners:[speaker.id!]}),
    cue(actorNode,10,1,'提问',{track:'甲'}),
    cue(listenerNode,10,1,'同时',{track:'甲'}),
    cue(actorNode,10,1,'另一线路'),
    cue(actorNode,2,1,'开头',{listeners:[listener.id!]}),
    cue(otherNode,0,1,'其他幕')
  ];
  doc.phases=[phase,otherPhase]; doc.storyboards=[board,otherBoard];
  list(doc.entities).push(otherLocation); list(doc.storyboard_nodes).push(listenerNode,otherNode);
  list(doc.storyboard_markers).push(branch); list(doc.storyboard_cues).push(...lines);
  doc.paths=[path]; doc.actor_schedules=[atTime,atEvent,disabled,away]; doc.events=[event];
  return {doc,id:text(doc.id),phase:text(phase.id),location:text(location.id),actor:text(speaker.id),listener:text(listener.id),
    node:text(listenerNode.id),event:text(event.id),path:text(path.id),atTime:text(atTime.id),atEvent:text(atEvent.id)};
}
