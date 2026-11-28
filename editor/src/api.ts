import {parseDraft} from './draft-json';
import {pluginPath} from './dsh-frame';
import type {Catalog,Document,Issue} from './model';
export const editorResource = (path:string) => pluginPath + path.slice(1);
export async function api<T=any>(path:string,init:RequestInit={}):Promise<T>{
 const response=await fetch(editorResource('/api'+path),{...init,headers:{...(init.body&&typeof init.body==='string'?{'Content-Type':'application/json'}:{}),...init.headers}});
 if(!response.ok){let error;try{error=await response.json();}catch{error={message:`请求失败 (${response.status})`};}throw new ApiError((error.path?error.path+' · ':'')+(error.message||'请求失败'),response.status);}
 return parseDraft(await response.text()) as T;
}
export class ApiError extends Error{constructor(message:string,public status:number){super(message);}}

export type ModuleSnapshot={document:Document;revision:string;issues:Issue[];files:any[];catalog?:Catalog;capabilities?:string[]};
export const readModule=(id:string,signal?:AbortSignal)=>api<ModuleSnapshot>('/modules/'+encodeURIComponent(id),{signal});
