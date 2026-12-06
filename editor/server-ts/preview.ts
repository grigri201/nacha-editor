import {createHash,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {networkInterfaces} from 'node:os';
import {catalog} from '../../packages/coc7/catalog.js';
import {encode} from '../../packages/contracts/codec.js';
import {list,object,text,type JsonObject} from '../../packages/contracts/json-data.js';
import {Invalid} from './document.js';
import type {ManagedFiles} from './files.js';
import {previewEndings} from '../shared/preview-endings.js';
import {compilePreviewDraft,missingDraftReferences,type DraftRepairIssue} from './preview-draft-recovery.js';
import type {PreviewRuntimeCache,PreviewRuntimeStatus} from './preview-runtime-cache.js';
import {revision,type Store} from './store.js';

// Tunnel devices can carry ordinary private IPv4 addresses, just like Wi-Fi.
const tunnelName=/^(?:(?:utun|tun|tap|wg|ppp|ipsec|gif|stf|gre|gretap|sit|ipip)(?:$|[0-9_.-])|tailscale|wireguard|wintun|tunnel adapter)/i;
export function lanAddresses(interfaces=networkInterfaces()){
  const addresses=new Set<string>();
  for(const [name,entries] of Object.entries(interfaces)){
    if(tunnelName.test(name))continue;
    for(const entry of entries??[]){
      if(entry.family==='IPv4'&&!entry.internal)addresses.add(entry.address);
    }
  }
  return [...addresses];
}

export function previewSnapshot(doc:JsonObject,store:Store,managed:ManagedFiles){
  const version=revision(doc),notes=new Set<string>();
  const builtinCatalog=encode(catalog() as unknown as JsonObject,false);
  const files=new Map<string,Uint8Array>(),keys=new Map<string,string>();
  const issues=new Map<string,DraftRepairIssue>();
  const report=(issue:DraftRepairIssue)=>issues.set(issue.code+' '+issue.path,issue);
  let compiled:ReturnType<typeof compilePreviewDraft>;
  try{compiled=compilePreviewDraft(doc,version,store.validate,notes,report);}
  catch(error){
    missingDraftReferences(doc,report);
    if(!issues.size)report({path:error instanceof Invalid?error.path:'/',code:'INVALID_DRAFT'});
    notes.add('草稿编译：'+(error instanceof Error?error.message:String(error))+'。已切换基础试玩，仅保留公开开场与临时调查员。');
    const header={title:typeof doc.title==='string'?doc.title:'未命名模组',opening:typeof doc.opening==='string'?doc.opening:'',revision:version};
    return {repairIssues:[...issues.values()],basicMode:true,module:encode(header,false),catalog:builtinCatalog,notes:[...notes],adjustments:{},endings:{playable:0,skipped:[] as string[]},files,scenes:[]};
  }
  const {doc:draft,result}=compiled,mid=text(doc.id);
  const assets=new Map(list(draft.assets).map(object).map(asset=>[asset.id,asset]));
  function freeze(fid:string){
    const saved=keys.get(fid);
    if(saved)return saved;
    const file=managed.file(mid,fid),bytes=readFileSync(file.path);
    if(!file.mime.startsWith('image/'))throw new Invalid('/assets','正文内联配图需要图片文件');
    if(createHash('sha256').update(bytes).digest('hex')!==store.fileMetadata(mid,fid)?.sha256)
      throw new Invalid('/assets','附件内容与草稿记录不一致');
    const key=randomBytes(32).toString('base64url');
    files.set(key,bytes);keys.set(fid,key);return key;
  }
  function image(fid:unknown,label:string){
    try{
      if(typeof fid!=='string')throw new Invalid('/assets','缺少文件引用');
      return freeze(fid);
    }catch(error){
      if(!(error instanceof Invalid) && (error as NodeJS.ErrnoException).code!=='ENOENT')throw error;
      notes.add(label+'：'+(error as Error).message+'，本次略过此图片。');
      return null;
    }
  }
  const serialized=encode(result.package!,false).replace(/\/api\/modules\/([a-f\d-]+)\/files\/([a-f\d-]+)/gi,(_,moduleId:string,fid:string)=>{
    if(moduleId!==mid){notes.add('正文中的跨模组附件已略过。');return '/preview-files/unavailable';}
    return '/preview-files/'+(image(fid,'正文附件 '+fid)??'unavailable');
  });
  const scenes=list(draft.entities).map(object).filter(row=>row.kind==='location'&&row.scene_image_asset).flatMap(row=>{
    const name=text(row.name),file=image(assets.get(row.scene_image_asset)?.file_id,'地点「'+name+'」');
    return file?[{key:text(row.key??'u_'+text(row.id).replaceAll('-','')),name,file}]:[];
  });
  return {repairIssues:[...issues.values()],basicMode:false,notes:[...notes],adjustments:object(result.adjustments),endings:previewEndings(list(draft.endings??[]).map(object)),module:serialized,
    catalog:draft.rule_catalog?encode(object(draft.rule_catalog).catalog!,false):builtinCatalog,files,scenes};
}

interface Listener {url:string;notes?:string[];basicMode?:boolean;endingCount?:number;close():Promise<void>}
interface Runtime {
  lanAddresses():string[];
  startPreview(snapshot:ReturnType<typeof previewSnapshot>,mid:string,port:number,address:string,secret:string):Promise<Listener>;
}
const fallbackRuntimeUrl=new URL('./preview/runtime.mjs',import.meta.url);
const readyFallbackStatus:PreviewRuntimeStatus={ready:true,available:true,phase:'ready',directory:'',totalBytes:0,downloadedBytes:0,percent:100};
export class ModulePreviews {
  private secret=randomBytes(32).toString('hex');
  private live=new Map<string,{listener:Listener;notes:string[];adjustments:JsonObject;endings:ReturnType<typeof previewEndings>}>();
  private busy=new Set<string>();
  private disposed=false;
  constructor(private readonly customRuntime?:()=>Promise<Runtime>,private readonly runtimeCache?:PreviewRuntimeCache){}
  private async loadRuntime():Promise<Runtime>{
    if(this.customRuntime)return this.customRuntime();
    if(this.runtimeCache){
      const url=await this.runtimeCache.requireRuntimeUrl();
      return import(url) as Promise<Runtime>;
    }
    return import(fallbackRuntimeUrl.href) as Promise<Runtime>;
  }
  async runtimeStatus():Promise<PreviewRuntimeStatus>{
    if(this.runtimeCache)return this.runtimeCache.status();
    return readyFallbackStatus;
  }
  async installRuntime():Promise<PreviewRuntimeStatus>{
    if(this.runtimeCache)return this.runtimeCache.startInstall();
    return readyFallbackStatus;
  }
  async status(mid:string){
    const active=this.live.get(mid);
    const runtime=this.runtimeCache?await this.runtimeCache.status():undefined;
    const addresses=this.customRuntime?(await this.customRuntime()).lanAddresses():lanAddresses();
    return {url:active?.listener.url??null,notes:active?.notes??[],adjustments:active?.adjustments??null,endings:active?.endings??null,addresses,...(runtime?{runtime}:{})};
  }
  async start(mid:string,port:number,address:string,snapshot:()=>ReturnType<typeof previewSnapshot>){
    if(this.disposed||this.live.has(mid)||this.busy.has(mid))throw new Invalid('/preview','预览正在运行或切换中',409);
    this.busy.add(mid);
    try{
      const runtime=await this.loadRuntime();
      if(this.disposed)throw new Error('工作区已关闭');
      const frozen=snapshot();
      const listener=await runtime.startPreview(frozen,mid,port,address,this.secret);
      if(this.disposed){await listener.close();throw new Error('工作区已关闭');}
      const notes=[...frozen.notes,...(listener.notes??[])];
      const adjustments=listener.basicMode?{}:frozen.adjustments;
      const endings={skipped:listener.basicMode?[]:frozen.endings.skipped,playable:listener.endingCount??frozen.endings.playable};
      this.live.set(mid,{listener,notes,adjustments,endings});
      const runtimeStatus=this.runtimeCache?await this.runtimeCache.status():undefined;
      return {url:listener.url,notes,adjustments,endings,addresses:runtime.lanAddresses(),...(runtimeStatus?{runtime:runtimeStatus}:{})};
    }catch(error){
      if(error instanceof Invalid)throw error;
      const reason=(error as NodeJS.ErrnoException).code==='EADDRINUSE'?'端口已占用，请选择其他端口':error instanceof Error?error.message:String(error);
      throw new Invalid('/preview',reason);
    }finally{this.busy.delete(mid);}
  }
  async closeModule(mid:string){
    if(this.busy.has(mid))throw new Invalid('/preview','预览正在切换中',409);
    const listener=this.live.get(mid)?.listener;
    if(!listener)return;
    this.busy.add(mid);this.live.delete(mid);
    try{await listener.close();}finally{this.busy.delete(mid);}
  }
  async stop(mid:string){
    await this.closeModule(mid);
    return this.status(mid);
  }
  dispose(){
    this.disposed=true;
    for(const {listener} of this.live.values())void listener.close().catch(()=>console.error('模组预览关闭失败'));
    this.live.clear();
  }
}
