import data from './casefold-data.json' with {type:'json'};
import { object,list,text,type JsonObject } from '../../packages/contracts/json-data.js';
import { COLLECTIONS,Invalid,walk } from './document.js';
import type { Store } from './store.js';
const folds:Readonly<Record<string,string>> = data.mapping;
export function casefold(value:string):string {return [...value].map(c => folds[c] ?? c).join('');}
const slice = (v:string,start:number,end:number) => [...v].slice(start,end).join('');
function position(value:string,q:string):number {const folded = casefold(value),index = folded.indexOf(q); return index < 0 ? -1 : [...folded.slice(0,index)].length;}
export function search(store:Store,mid:string,query = ''):JsonObject[] {
  const doc = store.load(mid),q = casefold(query.trim()); if (!q) return []; if ([...q].length > 200) throw new Invalid('/q','搜索词最多 200 字');
  const results:JsonObject[] = [];
  for (const collection of COLLECTIONS) for (const r of list(doc[collection]).map(object)) {
    for (const [path,value] of walk(r)) if (typeof value === 'string' && !path.endsWith('/id') && !path.endsWith('/key')) {
      const i = position(value,q); if (i < 0) continue;
      results.push({collection,id:r.id!,path,title:r.name || r.title || slice(text(r.body ?? ''),0,32) || slice(text(r.text ?? ''),0,32) || collection,snippet:slice(value,Math.max(0,i-40),i+100)}); break;
    }
  }
  const attached = new Map(list(doc.assets).map(object).map(a => [a.file_id,a]));
  for (const f of store.files(mid)) {const asset = attached.get(f.id); if (!asset) continue; for (const [index,value] of list(f.pages).entries()) {const body = text(value),i = position(body,q); if (i >= 0) results.push({collection:'assets',id:asset.id!,page:index+1,title:f.name!,snippet:slice(body,Math.max(0,i-40),i+100)});}}
  return results.slice(0,200);
}
