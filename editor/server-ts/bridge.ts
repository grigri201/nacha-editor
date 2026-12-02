import {toolContext} from './tool-scope.js';
import { encode,decode,type JsonValue } from '../../packages/contracts/codec.js';
import { object,text,equal,type JsonObject } from '../../packages/contracts/json-data.js';
import { compatibleDocument,copy } from './document.js';
import {preserveTruthFields} from '../shared/truth.js';
import {clearOmittedImages,type Document} from '../src/model.js';
import { applyEdits,type Edit } from './document-edits.js';
import { UUID } from './validation-context.js';
export function identifier(value:unknown):string {if (typeof value !== 'string' || !UUID.test(value)) throw new Error('需要有效的 Editor UUID'); return value;}
export class AsyncLock {
  #tail:Promise<void> = Promise.resolve();
  async run<T>(callback:()=>Promise<T>):Promise<T> {
    const before = this.#tail; let release!:()=>void; this.#tail = new Promise<void>(resolve => {release = resolve;}); await before;
    try {return await callback();} finally {release();}
  }
}
interface History {past:Array<[JsonObject,JsonObject]>;future:Array<[JsonObject,JsonObject]>}
export interface BridgeRequest {json?:JsonValue;headers?:Record<string,string>;params?:Record<string,string|number>;content?:Uint8Array}
export class EditorBridge {
  readonly lock = new AsyncLock();
  readonly history = new Map<string,History>();
  releaseSession(session:string) {
    for (const key of this.history.keys()) if (JSON.parse(key)[0] === session) this.history.delete(key);
  }
  constructor(readonly origin:string,readonly fetcher:typeof fetch,readonly maxUpload = 128*1024*1024) {}
  async raw(method:string,path:string,options:BridgeRequest = {}):Promise<Response> {
    const url = new URL('/api'+path,this.origin); for (const [k,v] of Object.entries(options.params ?? {})) url.searchParams.set(k,String(v));
    const headers = new Headers(options.headers); const init:RequestInit = {method,headers,redirect:'manual',signal:toolContext.getStore()?.signal ?? AbortSignal.timeout(120000)};
    if ('json' in options) {headers.set('Content-Type','application/json'); init.body = encode(options.json!,false);}
    if (options.content) init.body = new Uint8Array(options.content);
    return this.fetcher(url,init);
  }
  async request(method:string,path:string,options:BridgeRequest = {}):Promise<JsonValue> {
    const response = await this.raw(method,path,options),raw = await response.text();
    if (!response.ok) {
      let detail:JsonObject; try {detail = object(decode(raw));} catch {detail = {message:'Editor HTTP '+response.status};}
      throw new Error(response.status+' '+(detail.path ?? '')+': '+(detail.message ?? '请求失败'));
    }
    return decode(raw);
  }
  async read(moduleId:string):Promise<JsonObject> {return object(await this.request('GET','/modules/'+identifier(moduleId)));}
  async current(moduleId:string,expectedRevision:string):Promise<JsonObject> {const snapshot = await this.read(moduleId); if (snapshot.revision !== expectedRevision) throw new Error('409 /revision: 内容已改变，请重新读取后编辑'); return snapshot;}
  async write(moduleId:string,before:JsonObject,input:JsonObject,expectedRevision:string,remember = true):Promise<JsonObject> {
    const document = compatibleDocument(input,before),result = object(await this.request('PUT','/modules/'+identifier(moduleId),{json:document,headers:{'If-Match':'"'+expectedRevision+'"'}}));
    if (remember && !equal(document,before)) {const history = this.getHistory(moduleId); history.past.push([copy(before),copy(document)]); history.past = history.past.slice(-20); history.future = [];}
    return {...result,module_id:moduleId};
  }
  private getHistory(id:string):History {const key = JSON.stringify([toolContext.getStore()?.session ?? null,id]);
    let history = this.history.get(key); if (!history) {history = {past:[],future:[]}; this.history.set(key,history);} return history;}
  edit(moduleId:string,expectedRevision:string,operations:Edit[]):Promise<JsonObject> {
    return this.lock.run(async () => {const snapshot = await this.current(moduleId,expectedRevision),before = object(snapshot.document),{document,created} = applyEdits(before,operations); return {...await this.write(moduleId,before,document,expectedRevision),created_ids:created};});
  }
  replace(moduleId:string,expectedRevision:string,document:JsonObject):Promise<JsonObject> {return this.lock.run(async () => {const snapshot = await this.current(moduleId,expectedRevision); return this.write(moduleId,object(snapshot.document),document,expectedRevision);});}
  restore(moduleId:string,expectedRevision:string,redo = false):Promise<JsonObject> {
    return this.lock.run(async () => {
      const snapshot = await this.current(moduleId,expectedRevision),history = this.getHistory(moduleId),source = redo ? history.future : history.past,target = redo ? history.past : history.future,entry = source.at(-1);
      if (!entry) throw new Error(redo ? '没有可重做的修改' : '没有可撤销的修改');
      const [before,after] = entry,current=object(snapshot.document);
      const expected=copy(redo?before:after),document=copy(redo?after:before);
      preserveTruthFields(expected,current,true);
      clearOmittedImages(expected as Document,current as Document);
      if (!equal(current,expected)) throw new Error('409: 其他客户端已修改内容，不能覆盖式撤销或重做');
      preserveTruthFields(document,current,true);
      clearOmittedImages(document as Document,current as Document);
      const result = await this.write(moduleId,current,document,expectedRevision,false); target.push(source.pop()!); return result;
    });
  }
}
