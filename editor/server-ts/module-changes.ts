import type {Hono} from 'hono';
import {revision,type Store} from './store.js';

/** Subscribers receive the current revision on connect, including after a missed notification. */
export function registerModuleChanges(app:Hono,store:Store,shutdown?:AbortSignal,heartbeatMs = 20000) {
  const listeners=new Set<(id:string,revision:string)=>void>();
  const encoder=new TextEncoder();
  app.get('/api/module-changes',c=>{
    const id=c.req.query('module_id');
    const initial=id===undefined?'list':revision(store.load(id));
    const signal=shutdown?AbortSignal.any([c.req.raw.signal,shutdown]):c.req.raw.signal;
    let detach:()=>void=()=>{};
    const stream=new ReadableStream<Uint8Array>({
      start(controller) {
        let closed=false;
        let heartbeat:ReturnType<typeof setInterval>|undefined;
        const close=()=>{
          if(closed)return;
          closed=true;
          detach();
          try{controller.close();}catch{}
        };
        const enqueue=(chunk:string)=>{
          if(closed)return;
          try{controller.enqueue(encoder.encode(chunk));}
          catch{close();}
        };
        const send=(value:string)=>enqueue('data: '+value+'\n\n');
        const changed=(moduleId:string,revision:string)=>{
          if(id===undefined)send('list');
          else if(id===moduleId)send(revision);
        };
        detach=()=>{
          if(heartbeat){clearInterval(heartbeat);heartbeat=undefined;}
          listeners.delete(changed);
          signal.removeEventListener('abort',close);
        };
        if(signal.aborted){closed=true;controller.close();return;}
        listeners.add(changed);
        signal.addEventListener('abort',close,{once:true});
        if(heartbeatMs>0){
          heartbeat=setInterval(()=>enqueue(': keepalive\n\n'),heartbeatMs);
          heartbeat.unref?.();
        }
        send(initial);
      },
      cancel(){detach();},
    });
    return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store'}});
  });
  return (id:string,revision:string)=>{for(const changed of [...listeners])changed(id,revision);};
}
