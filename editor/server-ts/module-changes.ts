import type {Hono} from 'hono';
import {revision,type Store} from './store.js';

/** Subscribers receive the current revision on connect, including after a missed notification. */
export function registerModuleChanges(app:Hono,store:Store,shutdown?:AbortSignal) {
  const listeners=new Set<(id:string,revision:string)=>void>();
  const encoder=new TextEncoder();
  app.get('/api/module-changes',c=>{
    const id=c.req.query('module_id');
    const initial=id===undefined?'list':revision(store.load(id));
    const signal=shutdown?AbortSignal.any([c.req.raw.signal,shutdown]):c.req.raw.signal;
    let detach:()=>void;
    const stream=new ReadableStream<Uint8Array>({
      start(controller) {
        const send=(value:string)=>controller.enqueue(encoder.encode('data: '+value+'\n\n'));
        const changed=(moduleId:string,revision:string)=>{
          if(id===undefined)send('list');
          else if(id===moduleId)send(revision);
        };
        const abort=()=>{detach();controller.close();};
        detach=()=>{listeners.delete(changed);signal.removeEventListener('abort',abort);};
        if(signal.aborted){controller.close();return;}
        listeners.add(changed);
        signal.addEventListener('abort',abort,{once:true});
        send(initial);
      },
      cancel(){detach();},
    });
    return new Response(stream,{headers:{'Content-Type':'text/event-stream'}});
  });
  return (id:string,revision:string)=>{for(const changed of listeners)changed(id,revision);};
}
