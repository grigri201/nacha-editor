import {parseDraft} from './draft-json';
import {pluginPath} from './dsh-frame';
import {inspectResponseVersion,markApiRequestStarted} from './version-check';
import type {Catalog,Document,Issue} from './model';
export const editorResource = (path:string) => pluginPath + path.slice(1);
export async function api<T=any>(path:string,init:RequestInit={}):Promise<T>{
 markApiRequestStarted();
 const response=await fetch(editorResource('/api'+path),{...init,headers:{...(init.body&&typeof init.body==='string'?{'Content-Type':'application/json'}:{}),...init.headers}});
 inspectResponseVersion(response);
 if(!response.ok){
  let error:any;
  try{error=await response.json();}catch{error=null;}
  const prefix=typeof error?.path==='string'&&error.path?error.path+' · ':'';
  let detail='';
  if(typeof error?.message==='string'&&error.message)detail=error.message;
  else if(typeof error?.error==='string'&&error.error)detail=`${error.error} (${response.status})`;
  else if(typeof error?.detail==='string'&&error.detail)detail=response.status===405?`当前后端不支持此操作（405 ${error.detail}），如刚更新插件请完全退出并重启 DSH`:`${error.detail} (${response.status})`;
  else if(Array.isArray(error?.detail)){const msgs=error.detail.map((item:any)=>item?.msg).filter((msg:unknown):msg is string=>typeof msg==='string'&&!!msg);if(msgs.length)detail=`${msgs.join('；')} (${response.status})`;}
  throw new ApiError(prefix+(detail||`请求失败 (${response.status})`),response.status);
 }
 return parseDraft(await response.text()) as T;
}
export class ApiError extends Error{constructor(message:string,public status:number){super(message);}}

export type ModuleSnapshot={document:Document;revision:string;issues:Issue[];files:any[];catalog?:Catalog;capabilities?:string[]};
export const readModule=(id:string,signal?:AbortSignal)=>api<ModuleSnapshot>('/modules/'+encodeURIComponent(id),{signal});
