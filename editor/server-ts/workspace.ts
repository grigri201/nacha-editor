import {PdfFontCache} from './pdf-font-cache.js';
import {PreviewRuntimeCache,readPreviewManifest} from './preview-runtime-cache.js';
import {existsSync,readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {isAbsolute,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openEditorStore} from './local.js';
import {createApp} from './app.js';
import {EditorBridge} from './bridge.js';
import {editingTools} from './editing-tools.js';
import {toolContext} from './tool-scope.js';
import {compiledServerVersion} from '../shared/build-version.js';

interface Paths {database:string;modules:string}
function paths():Paths {
  const home=join(homedir(),'.dsh','nacha');
  const file=join(home,'config.json');
  if (!existsSync(file)) return {database:join(home,'editor.sqlite3'),modules:join(home,'modules')};
  const saved:Partial<Paths>=JSON.parse(readFileSync(file,'utf8'));
  if (typeof saved.database!=='string' || !isAbsolute(saved.database) ||
      typeof saved.modules!=='string' || !isAbsolute(saved.modules)) throw Error('Nacha 配置需要 database 和 modules 的绝对路径');
  if (!existsSync(saved.database) || !existsSync(saved.modules)) throw Error('Nacha 配置指向的现有数据库或资料目录不存在');
  return {database:saved.database,modules:saved.modules};
}
export function openWorkspace() { return createWorkspace(paths(),new PdfFontCache(join(homedir(),'.dsh','nacha','fonts')),join(homedir(),'.dsh','nacha','preview')); }
export function createWorkspace(config:Paths,fonts:PdfFontCache,previewCacheDir?:string) {
  const store=openEditorStore(config.database);
  const stop=new AbortController();
  const serverVersion=compiledServerVersion();
  const previewRuntime=previewCacheDir?new PreviewRuntimeCache(previewCacheDir,readPreviewManifest(),fetch,{
    shutdown:stop.signal,
    bundledDir:fileURLToPath(new URL('./preview',import.meta.url)),
  }):undefined;
  try {
    const app=createApp(store,config.modules,{shutdown:stop.signal,fonts,...(previewRuntime?{previewRuntime}:{}),...(serverVersion?{version:serverVersion}:{})});
    const dispatch:typeof fetch=async (input,init)=>app.fetch(new Request(input,init));
    const bridge=new EditorBridge('http://nacha.internal',dispatch);
    const tools=editingTools(bridge);
    return {fetch:dispatch,tools:tools.entries,context:toolContext,maxUpload:bridge.maxUpload,version:serverVersion,
      releaseSession:(session:string)=>bridge.releaseSession(session),
      close(){if(!stop.signal.aborted){stop.abort();store.close();}}};
  } catch(error) {stop.abort();store.close();throw error;}
}
