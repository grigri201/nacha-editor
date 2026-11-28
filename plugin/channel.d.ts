export class BoardChannel {
  owns(session:string,key:unknown):boolean;
  attach(session:string,key:string,send:(call:{id:string;method:string;args:unknown})=>void):()=>void;
  call(session:string,method:string,args:unknown,signal:AbortSignal):Promise<unknown>;
  reply(session:string,key:unknown,id:string,result:{value?:unknown;error?:string}):boolean;
}
