import {ModulePreviews,previewSnapshot} from './preview.js';
import type {PreviewRuntimeCache} from './preview-runtime-cache.js';
import {readFile} from 'node:fs/promises';
import type {PdfFontCache} from './pdf-font-cache.js';
import {buildExport} from '../src/export-bundle.js';
import {createReadStream,statSync} from 'node:fs';
import {Readable} from 'node:stream';
import {saveExport} from './export-files.js';
import {exportModuleArchive,importModuleArchive} from './module-archive.js';
/** Editor HTTP adapter. Construction does not bind a port or create another instance. */
import { HTTPException } from 'hono/http-exception';
import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import { dirname,basename } from 'node:path';
import { encode,decode,type JsonValue } from '../../packages/contracts/codec.js';
import { list,object,text,type JsonObject } from '../../packages/contracts/json-data.js';
import { isObject } from '../../packages/contracts/contracts.js';
import { Invalid } from './document.js';
import { metadata,documentMetadata } from './catalog.js';
import { mechanismSource } from './catalog-source.js';
import { revision,type Store } from './store.js';
import { ManagedFiles } from './files.js';
import { search } from './search.js';
import { deletionImpact } from './author-queries.js';
import { registerModuleChanges } from './module-changes.js';
import { VERSION_HEADER, compiledServerVersion } from '../shared/build-version.js';
const storyboardCapabilities = ['storyboard','storyboard_scene','storyboard_objects','storyboard_images','storyboard_hotspots','storyboard_encounters','storyboard_truth','storyboard_live_views','storyboard_window_controls','module_change_events'];
export const CAPABILITIES = ['phase_exit','rule_catalog_snapshot','dialogue_objects','phases','actor_schedules','initial_placement','deletion_impact','module_export','module_archive','module_preview','lossless_draft_numbers',...storyboardCapabilities];
const json = (value:unknown,status = 200) => new Response(encode(value as JsonValue,false),{status,headers:{'content-type':'application/json'}});
async function* chunks(request:Request) {if (!request.body) return; const reader = request.body.getReader(); try {while (true) {const {done,value} = await reader.read(); if (done) return; yield value;}} finally {reader.releaseLock();}}
async function body(request:Request):Promise<JsonValue> {
  const parts:Uint8Array[] = []; let size = 0;
  for await (const part of chunks(request)) {size += part.length; if (size > 16*1024*1024) throw new Invalid('/','文档请求超过 16 MiB',413); parts.push(part);}
  try {return decode(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));} catch {throw new Invalid('/','JSON 无法解析');}
}
function unquote(value:string):string {return value.replace(/(?:%[0-9a-fA-F]{2})+/g,segment => new TextDecoder().decode(Uint8Array.from(segment.match(/%../g)!,x => Number.parseInt(x.slice(1),16))));}
export function createApp(store:Store,modulesRoot:string,options:{maxUpload?:number;shutdown?:AbortSignal;fonts?:PdfFontCache;previewRuntime?:PreviewRuntimeCache;version?:string;sseHeartbeatMs?:number} = {}) {
  const app = new Hono();
  const serverVersion = options.version ?? compiledServerVersion();
  const withVersion = (response:Response) => {if (serverVersion) response.headers.set(VERSION_HEADER,serverVersion); return response;};
  const files = new ManagedFiles(store,modulesRoot,options.maxUpload);
  const previews=new ModulePreviews(undefined,options.previewRuntime);
  options.shutdown?.addEventListener('abort',()=>previews.dispose(),{once:true});
  app.onError((error) => {if (error instanceof HTTPException) return withVersion(error.getResponse()); if (error instanceof Invalid) return withVersion(json({message:error.message,path:error.path},error.status)); throw error;});
  const methods:Array<[RegExp,string[]]> = [
    [/^\/api\/(health|catalog|module-changes)$/,['GET']], [/^\/api\/mechanisms\/[^/]+$/,['GET']],
    [/^\/api\/modules\/[^/]+\/preview$/,['GET','POST','DELETE']],
    [/^\/api\/preview-runtime$/,['GET','POST']],
    [/^\/api\/pdf-fonts$/,['GET','POST']], [/^\/api\/modules\/[^/]+\/pdf$/,['POST']],
    [/^\/api\/modules$/,['GET','POST']], [/^\/api\/modules\/import$/,['POST']], [/^\/api\/modules\/[^/]+$/,['GET','PUT','DELETE']],
    [/^\/api\/modules\/[^/]+\/archive$/,['POST']],
    [/^\/api\/modules\/[^/]+\/exports$/,['POST']], [/^\/api\/modules\/[^/]+\/exports\/[^/]+$/,['GET']],
    [/^\/api\/modules\/[^/]+\/(?:files|images)$/,['POST']], [/^\/api\/modules\/[^/]+\/files\/[^/]+(?:\/page)?$/,['GET']],
    [/^\/api\/modules\/[^/]+\/search$/,['GET']], [/^\/api\/modules\/[^/]+\/deletion-impact\/[^/]+$/,['GET']],
  ];
  app.use('/api/*',async (c,next) => {
    const path = c.req.path,route = methods.find(([pattern]) => pattern.test(path));
    if (route && !route[1].includes(c.req.method)) {const response = withVersion(json({detail:'Method Not Allowed'},405)); response.headers.set('Allow',route[1].join(', ')); return response;}
    if (path.endsWith('/') && methods.some(([pattern]) => pattern.test(path.slice(0,-1)))) {const url = new URL(c.req.url); url.pathname = path.slice(0,-1); return withVersion(c.redirect(url.toString(),307));}
    await next();
    if (serverVersion) c.res.headers.set(VERSION_HEADER,serverVersion);
  });
  app.get('/api/preview-runtime',async()=>json(await previews.runtimeStatus()));
  app.post('/api/preview-runtime',async()=>{const status=await previews.installRuntime();return json(status,status.ready?200:202);});
  app.get('/api/modules/:mid/preview',async c=>json(await previews.status(c.req.param('mid'))));
  app.delete('/api/modules/:mid/preview',async c=>json(await previews.stop(c.req.param('mid'))));
  app.post('/api/modules/:mid/preview',async c=>{
    const mid=c.req.param('mid'),args=object(await body(c.req.raw));
    if(typeof args.port!=='number'||!Number.isInteger(args.port)||args.port<1024||args.port>65535||typeof args.address!=='string')
      throw new Invalid('/port','请选择局域网地址并填写 1024–65535 之间的端口');
    return json(await previews.start(mid,args.port,args.address,()=>{
      const doc=store.load(mid);
      if(c.req.header('if-match')!=='"'+revision(doc)+'"')throw new Invalid('/revision','草稿已更新，请重新启动预览',409);
      const snapshot=previewSnapshot(doc,store,files);
      if(args.useSavedRevision===true)snapshot.notes.unshift('当前编辑尚未保存，本次使用最近一次保存的草稿。');
      return snapshot;
    }));
  });
  app.get('/api/health',() => json({app:'module-editor',schema_version:1,rule_id:'rule-coc7',capabilities:CAPABILITIES,max_upload_bytes:files.maxUpload,...(serverVersion?{version:serverVersion}:{})}));
  const moduleChanged=registerModuleChanges(app,store,options.shutdown,options.sseHeartbeatMs);
  if(options.fonts){
    const fonts=options.fonts;
    app.get('/api/pdf-fonts',async()=>json(await fonts.status()));
    app.post('/api/pdf-fonts',async()=>json(await fonts.install()));
    app.post('/api/modules/:mid/pdf',async c=>{
      const mid=c.req.param('mid'),layout=c.req.query('layout');
      if(layout!=='whole'&&layout!=='phases')throw new Invalid('/layout','请选择 PDF 范围');
      const doc=store.load(mid),expected=revision(doc);
      if(c.req.header('if-match')!=='"'+expected+'"')throw new Invalid('/revision','模组已更新，请刷新后重新导出',409);
      const paths=await fonts.requireFonts();
      const {pdfRenderer}=await import('./export-pdf.js');
      const assets=store.fileSummaries(mid).map(f=>({id:text(f.id),mime:text(f.mime)}));
      const skills=list(documentMetadata(doc).skills).map(object).map(s=>({code:text(s.code),name:text(s.name)}));
      const blob=await buildExport(doc,assets,skills,'pdf',layout,id=>readFile(files.file(mid,id).path),pdfRenderer(paths));
      if(revision(store.load(mid))!==expected)throw new Invalid('/revision','模组已更新，请刷新后重新导出',409);
      return new Response(blob);
    });
  }
  app.get('/api/catalog',c => {const mid = c.req.query('module_id'); return json(mid ? documentMetadata(store.load(mid)) : metadata());});
  app.get('/api/mechanisms/:code',c => {const result = mechanismSource(c.req.param('code')); if (!result) throw new Invalid('/code','通用机制不存在',404); return json(result);});
  app.get('/api/modules',() => json(store.listing()));
  app.post('/api/modules',async c => {
    const value=await body(c.req.raw);
    if(!isObject(value))throw new Invalid('/','请求须为对象');
    const doc=store.create(value.title,value.summary,value.location,value.opening);
    moduleChanged(text(doc.id),revision(doc));
    return json(doc);
  });
  app.post('/api/modules/import',async c => {
    const titleParam=c.req.query('title');
    const imported=await importModuleArchive(store,files,chunks(c.req.raw),titleParam!==undefined?{title:titleParam}:{});
    moduleChanged(imported.id,imported.revision);
    return json(imported,201);
  });
  app.post('/api/modules/:mid/archive',async c => {
    const expected=c.req.header('if-match')?.replace(/^"+|"+$/g,'');
    if(!expected)throw new Invalid('/revision','请先读取最新模组版本',428);
    const archive=await exportModuleArchive(store,files,c.req.param('mid'),{expectedRevision:expected,appVersion:serverVersion});
    return new Response(new Uint8Array(archive.bytes),{headers:{
      'Content-Type':'application/zip',
      'Content-Length':String(archive.bytes.byteLength),
      'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(archive.filename).replace(/[!'()*]/g,ch=>'%'+ch.charCodeAt(0).toString(16).toUpperCase()),
    }});
  });
  app.get('/api/modules/:mid',c => {
    const mid = c.req.param('mid'),document = store.load(mid),{issues} = store.validate(document);
    return json({document,revision:revision(document),issues,catalog:documentMetadata(document),capabilities:storyboardCapabilities,files:store.fileSummaries(mid)});
  });
  app.post('/api/modules/:mid/exports',async c=>{
    const {format,layout}=c.req.query();
    if((format!=='pdf'&&format!=='markdown')||(layout!=='whole'&&layout!=='phases'))
      throw new Invalid('/export','请选择导出格式和分幕方式');
    const mime=format==='pdf'&&layout==='whole'?'application/pdf':'application/zip';
    if(c.req.header('content-type')!==mime)throw new Invalid('/export','文件格式与导出选项不符',415);
    const expected=c.req.header('if-match');
    if(!expected)throw new Invalid('/revision','请先读取最新模组版本',428);
    return json(await saveExport(files,c.req.param('mid'),expected.replace(/^"|"$/g,''),format,layout,chunks(c.req.raw)));
  });
  app.get('/api/modules/:mid/exports/:filename',c=>{
    const filename=c.req.param('filename'),path=files.exportedFile(c.req.param('mid'),filename);
    return new Response(Readable.toWeb(createReadStream(path)) as ReadableStream<Uint8Array>,{headers:{
      'Content-Type':filename.endsWith('.pdf')?'application/pdf':'application/zip',
      'Content-Length':String(statSync(path).size),
      'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(filename.slice(37)).replace(/['()*]/g,ch=>'%'+ch.charCodeAt(0).toString(16)),
    }});
  });
  app.get('/api/modules/:mid/deletion-impact/:record',c=>{
    const doc = store.load(c.req.param('mid'));
    return json({revision:revision(doc),...deletionImpact(doc,c.req.param('record'),store.validate)});
  });
  app.put('/api/modules/:mid',async c => {
    const expected = c.req.header('if-match'); if (!expected) throw new Invalid('/revision','请先读取最新模组版本',428);
    try {
      const mid=c.req.param('mid'),saved=store.save(mid,await body(c.req.raw),expected.replace(/^"+|"+$/g,''));
      moduleChanged(mid,saved.revision);
      return json(saved);
    }
    catch(error) {if (error instanceof Invalid) throw error; if (error instanceof TypeError || error instanceof RangeError || error instanceof SyntaxError) throw new Invalid('/','数据结构不合法，请检查字段类型：'+(error instanceof RangeError ? 'RecursionError' : error instanceof SyntaxError ? 'ValueError' : 'TypeError')); throw error;}
  });
  app.delete('/api/modules/:mid',async c => {
    const mid=c.req.param('mid');
    const expected=c.req.header('if-match')?.replace(/^"+|"+$/g,'') ?? null;
    const current=store.load(mid);
    if (expected !== null && expected !== revision(current)) throw new Invalid('/revision','内容已被其他客户端修改，请刷新后重试',409);
    await previews.closeModule(mid);
    const deleted=store.delete(mid,expected);
    files.removeModule(mid);
    moduleChanged(mid,'deleted');
    return json({deleted:true,id:deleted.id,title:deleted.title});
  });
  app.post('/api/modules/:mid/images',async c => json(await files.upload(c.req.param('mid'),unquote(c.req.header('x-file-name') ?? '图片'),chunks(c.req.raw),true)));
  app.post('/api/modules/:mid/files',async c => json(await files.upload(c.req.param('mid'),unquote(c.req.header('x-file-name') ?? '资料'),chunks(c.req.raw))));
  app.get('/api/modules/:mid/files/:fid/page',c => {
    const raw = c.req.query('page') ?? '1';
    if (!/^[+-]?\d+$/.test(raw.trim())) return json({detail:[{type:'int_parsing',loc:['query','page'],msg:'Input should be a valid integer, unable to parse string as an integer',input:raw}]},422);
    return json(files.page(c.req.param('mid'),c.req.param('fid'),Number(raw)));
  });
  app.get('/api/modules/:mid/files/:fid',async (c,next) => {
    const file = files.file(c.req.param('mid'),c.req.param('fid'));
    const response = await serveStatic({root:dirname(file.path),path:basename(file.path)})(c,next);
    const res = response instanceof Response ? response : c.res; res.headers.set('Content-Type',file.mime); res.headers.set('Accept-Ranges','bytes');
    const quoted = encodeURIComponent(file.name).replace(/[!'()*]/g,x => '%'+x.charCodeAt(0).toString(16).toUpperCase());
    res.headers.set('Content-Disposition',quoted === file.name ? `inline; filename="${file.name}"` : `inline; filename*=utf-8''${quoted}`); return res;
  });
  app.get('/api/modules/:mid/search',c => json(search(store,c.req.param('mid'),c.req.query('q') ?? '')));
  app.notFound(() => withVersion(json({detail:'Not Found'},404)));
  return app;
}
