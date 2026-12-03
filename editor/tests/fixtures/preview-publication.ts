import { newModule } from '../../server-ts/document.js';
import { recordTemplate } from '../../server-ts/document-edits.js';
import { object,list } from '../../../packages/contracts/json-data.js';
export function publicationDocument() {
  const doc = newModule('合成发布','独立通用夹具','合成地点'),location = object(list(doc.entities)[0]); location.key = 'room';
  const actor = recordTemplate('entities',{key:'player',name:'合成人物',kind:'actor',initial:{location:location.id!,attributes:{str:50,con:50,siz:50,dex:50,app:50,int:50,pow:50,edu:50},skills:{spot_hidden:50}},properties:{}});
  list(doc.entities).push(actor); object(doc.start).actor = actor.id!;
  const body = recordTemplate('texts',{key:'public',name:'正文',body:'可见正文'}),info = recordTemplate('information',{key:'clue',text:body.id!,truth:'作者真相'});
  doc.texts = [body]; doc.information = [info]; doc.actions = [recordTemplate('actions',{key:'inspect',name:'查看',plan:{format_version:1,steps:[{key:'step',branches:{automatic:{text:'{{content:'+info.id+'}}',effects:[]}}}]}})];
  return {doc,location,actor,body,info};
}
