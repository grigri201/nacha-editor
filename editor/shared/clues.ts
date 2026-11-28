import {record,references,type Document} from '../src/model.js';
import {informationIsTruth,setTruth,type TruthSource} from './truth.js';

type ClueSource=Extract<TruthSource,{kind:'information'}>;
export function saveClue(doc:Document,input:{name:string;body:string;isTruth:boolean;source?:ClueSource;original?:string}):ClueSource {
  const {source,isTruth}=input,name=input.name.trim(),body=input.body.trim();
  if(!name||!body)throw Error('请填写线索标题和正文');
  if(!source){
    const text=record('texts',{name,body:isTruth?'':body});
    const info=record('information',{name,text:text.id,truth:isTruth?body:''});
    doc.texts.push(text);
    doc.information.push(info);
    return {kind:'information',id:info.id,field:isTruth?'truth':'text'};
  }
  const info=doc.information.find(row=>row.id===source.id);
  if(!info)throw Error('这条线索已删除');
  const linked=doc.texts.find(row=>row.id===info.text);
  const current=source.field==='truth'?info.truth:linked?.body;
  if(input.original!==undefined && (input.original ? current!==input.original : current?.trim()))
    throw Error('正文已更新，请返回列表核对后再编辑。');
  info.name=name;
  if(source.field==='truth')info.truth=body;
  else if(!linked||linked.body!==body){
    // Changing this clue must preserve a shared passage at every other reference.
    const shared=linked&&references(doc,linked.id).some(ref=>ref.collection!=='information'||ref.id!==info.id||ref.path!=='/text');
    if(shared||!linked){
      const own=record('texts',{name,body});
      doc.texts.push(own);
      info.text=own.id;
    }else linked.body=body;
  }
  if(informationIsTruth(info,source.field)!==isTruth)setTruth(doc,source,isTruth);
  return source;
}
