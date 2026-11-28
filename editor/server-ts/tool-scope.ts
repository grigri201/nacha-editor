import {AsyncLocalStorage} from 'node:async_hooks';
export interface ToolScope {
  session:string;
  signal:AbortSignal;
  readFile:(path:string,limit:number)=>Promise<Uint8Array>;
  panelCall:(handle:string,method:string,args:object)=>Promise<unknown>;
}
export const toolContext=new AsyncLocalStorage<ToolScope>();
export function currentTool():ToolScope {
  const scope=toolContext.getStore();
  if (!scope) throw Error('需要 DSH 工具会话');
  scope.signal.throwIfAborted();
  return scope;
}
