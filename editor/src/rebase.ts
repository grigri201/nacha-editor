import {copy,type Document} from './model';
import {equalDraft as equal} from './draft-json';
const object=(v:any):v is Record<string,any>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
/** 稳定 ID 三方合并；同字段冲突及双方不同排序须由作者处理，不猜测覆盖。 */
export function rebaseDocument(base:Document,local:Document,remote:Document):Document{
 function merge(b:any,l:any,r:any,path:string):any{
  if(equal(l,b))return copy(r);
  if(equal(r,b)||equal(l,r))return copy(l);
  if(object(b)&&object(l)&&object(r)){
   const result:Record<string,any>={};
   for(const key of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){
    const value=merge(b[key],l[key],r[key],path+'/'+key);if(value!==undefined)result[key]=value;
   }return result;
  }
  if([b,l,r].every(v=>Array.isArray(v)&&v.every(x=>object(x)&&typeof x.id==='string')&&new Set(v.map(x=>x.id)).size===v.length)){
   const ids=(rows:any[])=>rows.map(x=>x.id);const bi=ids(b),li=ids(l),ri=ids(r);
   if(!equal(bi,li)&&!equal(bi,ri)&&!equal(li,ri))throw Error('其他客户端修改了相同列表的顺序或成员：'+path+'；本地输入已保留，请核对后重新编辑。');
   const order=equal(bi,li)?ri:li;
   const maps=[b,l,r].map(rows=>new Map(rows.map((x:any)=>[x.id,x])));
   const values=new Map([...new Set<string>([...bi,...li,...ri])].map(id=>[id,merge(maps[0].get(id),maps[1].get(id),maps[2].get(id),path+'/'+id)]));
   return order.map((id:string)=>values.get(id)).filter((v:any)=>v!==undefined);
  }
  throw Error('其他客户端修改了同一字段：'+path+'；本地输入已保留，请核对后重新编辑。');
 }
 return merge(base,local,remote,'');
}
