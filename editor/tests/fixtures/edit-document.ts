import { newModule } from '../../server-ts/document.js';
import { recordTemplate } from '../../server-ts/document-edits.js';
import { list,object } from '../../../packages/contracts/json-data.js';
export function editDocument() {
  const doc = newModule('合成编辑夹具','通用文档行为','合成地点');
  const source = recordTemplate('entities',{kind:'actor',fallback:'无回答'}),target = recordTemplate('entities',{kind:'actor'});
  list(doc.entities).push(source,target);
  const keyword = recordTemplate('keywords',{actor:source.id!,name:'合成词'}),answer = recordTemplate('answers',{actor:source.id!,body:'合成回答'});
  doc.keywords = [keyword]; doc.answers = [answer];
  doc.dialogue_links = [recordTemplate('dialogue_links',{keyword:keyword.id!,answer:answer.id!})];
  doc.checks = [recordTemplate('checks',{source:{type:'answer',answer:answer.id!}})];
  doc.paths = [recordTemplate('paths',{from:object(list(doc.entities)[0]).id!,to:object(list(doc.entities)[0]).id!,direction:'both'})];
  return {doc,source,target,keyword,answer};
}
