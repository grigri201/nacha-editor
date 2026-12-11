import {createAdaptorServer} from '@hono/node-server';
import {createHash} from 'node:crypto';
import {appendFileSync,mkdirSync,readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {homedir,networkInterfaces} from 'node:os';
import {dirname,join} from 'node:path';
import {openPreviewGame,type PreviewSnapshot} from './preview-game.js';
import {previewAccess,privateHeaders,type PreviewAccessEvent} from './preview-access.js';
import {mediaType} from 'solo-source/packages/backend/src/images.js';

const media:Record<string,string>={html:'text/html; charset=utf-8',text:'text/plain; charset=utf-8',js:'text/javascript',css:'text/css',woff2:'font/woff2',png:'image/png',svg:'image/svg+xml'};
// Tunnel devices can carry ordinary private IPv4 addresses, just like Wi-Fi.
const tunnelName=/^(?:(?:utun|tun|tap|wg|ppp|ipsec|gif|stf|gre|gretap|sit|ipip)(?:$|[0-9_.-])|tailscale|wireguard|wintun|tunnel adapter)/i;

function resolvePreviewLogPath():string|null {
  const configured=process.env.NACHA_PREVIEW_LOG?.trim();
  if(configured==='off'||configured==='0'||configured==='false')return null;
  if(configured)return configured;
  if(process.env.NODE_TEST_CONTEXT)return null;
  return join(homedir(),'.dsh','nacha','preview.log');
}

function createPreviewLogger(){
  const logPath=resolvePreviewLogPath();
  let dirReady=false;
  return function log(event:string,fields:Record<string,unknown>){
    const entry={time:new Date().toISOString(),event,...fields};
    const line=JSON.stringify(entry);
    if(event!=='access'||fields.decision!=='allow'){
      console.warn('[nacha-preview]',line);
    }
    if(!logPath)return;
    try {
      if(!dirReady){mkdirSync(dirname(logPath),{recursive:true});dirReady=true;}
      appendFileSync(logPath,line+'\n','utf8');
    } catch {
      // Never fail preview requests due to log file write issues.
    }
  };
}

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
export async function startPreview(snapshot:PreviewSnapshot,moduleId:string,port:number,address:string,workspaceSecret:string){
  if(!Number.isInteger(port)||port<1024||port>65535||!lanAddresses().includes(address))throw Error('请选择本机局域网地址和 1024–65535 之间的端口');
  const origin='http://'+address+':'+port;
  const log=createPreviewLogger();
  const onAccess=(event:PreviewAccessEvent)=>{
    if(event.decision==='allow'&&event.pathname!=='/'&&event.pathname!=='/index.html')return;
    log('access',event as unknown as Record<string,unknown>);
  };
  const access=previewAccess(origin,moduleId,workspaceSecret,onAccess),epoch=access.epoch;
  const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
  const engineHash=createHash('sha256').update(readFileSync(new URL('./runtime.mjs',import.meta.url))).digest('hex');
  const template=readFileSync(new URL('./player/index.html',import.meta.url),'utf8');
  let resolved=snapshot;
  const newGame=()=>openPreviewGame(resolved,origin,schema,engineHash);
  let first:ReturnType<typeof newGame>|undefined=newGame(),closing=false;
  const {notes,basicMode,endingCount}=first.publication;
  const {report}=first.publication;
  const draftId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(moduleId)?moduleId:undefined;
  const repairs=report?'<script type="application/json" id="nacha-preview-repairs">'+JSON.stringify({...report,draftId}).replaceAll('<','\\u003c')+'</script>':'';
  const html=template.replace('</head>',()=>'<meta name="solo-link-access" content="1"><meta name="nacha-preview" content="'+epoch+'">'+repairs+'</head>');
  resolved=first.publication.resolved;
  const players=new Map<string,ReturnType<typeof newGame>>();
  async function handle(req:Request):Promise<Response>{
    if(closing)return new Response(null,{status:503,headers:privateHeaders});
    try {
      const id=access.authorize(req);
      if(id instanceof Response)return id;
      const url=new URL(req.url);
      if(req.method==='GET'&&url.pathname==='/preview-session')return new Response(epoch,{headers:{...privateHeaders,'Content-Type':media.text!}});
      if(url.pathname.startsWith('/api/')){
        let game=players.get(id);
        if(!game){game=first??newGame();first=undefined;players.set(id,game);}
        return game.fetch(req);
      }
      if(req.method!=='GET'&&req.method!=='HEAD')return new Response(null,{status:405,headers:privateHeaders});
      if(url.pathname==='/'||url.pathname==='/index.html')return new Response(req.method==='HEAD'?null:html,{headers:{...privateHeaders,'Content-Type':media.html!,
        'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'" }});
      if(/^\/preview-files\/[\w-]{43}$/.test(url.pathname)){
        const key=url.pathname.slice(15),bytes=resolved.files.get(key);
        if(bytes){return new Response(req.method==='HEAD'?null:new Uint8Array(bytes),{headers:{...privateHeaders,'Content-Type':mediaType(bytes)}});}
      }
      const asset=/^\/assets\/([\w.-]+)\.(js|css|woff2|png|svg)$/.exec(url.pathname);
      if(asset){
        try {const bytes=await readFile(new URL('./player'+url.pathname,import.meta.url));return new Response(req.method==='HEAD'?null:bytes,{headers:{...privateHeaders,'Content-Type':media[asset[2]!]!}});}
        catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
      }
      return new Response(null,{status:404,headers:privateHeaders});
    } catch(error){
      log('request_error',{origin,method:req.method,url:req.url.split('?')[0],error:error instanceof Error?error.message:String(error)});
      throw error;
    }
  }
  const active=new Set<Promise<Response>>();
  const server=createAdaptorServer({fetch:req=>{const work=handle(req);active.add(work);return work.finally(()=>active.delete(work));}});
  async function close(){
    closing=true;
    log('server_closed',{origin,moduleId});
    if(server.listening){
      const stopped=new Promise<void>(done=>server.close(()=>done()));
      if('closeAllConnections' in server)server.closeAllConnections();
      await stopped;
    }
    await Promise.allSettled(active);
    await Promise.all([...players.values(),...(first?[first]:[])].map(game=>game.close()));
    players.clear();first=undefined;
  }
  try {
    await new Promise<void>((done,reject)=>{server.once('error',reject);server.listen(port,address,()=>{server.off('error',reject);done();});});
    log('server_started',{origin,port,address,moduleId,cookieName:access.cookieName});
    return {url:access.url,close,notes,basicMode,endingCount};
  } catch(error){await close();throw error;}
}
