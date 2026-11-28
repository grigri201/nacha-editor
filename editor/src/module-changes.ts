import {editorResource} from './api';

// A newer notification supersedes the read in flight. Retry a deferred refresh even
// if the author finishes their input after the last chat message.
export function watchModuleChanges(id:string|null,synchronize:(revision:string,signal:AbortSignal)=>Promise<boolean>) {
  const query=id===null?'':'?'+new URLSearchParams({module_id:id});
  const url=editorResource('/api/module-changes')+query;
  let request:AbortController|undefined;
  let retry:ReturnType<typeof setTimeout>|undefined;
  let reconnect:ReturnType<typeof setTimeout>|undefined;
  function receive(event:MessageEvent<string>){
    request?.abort();
    clearTimeout(retry);
    request=new AbortController();
    const {signal}=request;
    async function refresh() {
      let delay=450;
      try {
        if(await synchronize(event.data,signal))return;
      } catch {
        // The stream can stay connected while a snapshot request temporarily fails.
        delay=2500;
      }
      if(!signal.aborted)retry=setTimeout(refresh,delay);
    }
    void refresh();
  }
  function connect():EventSource {
    const stream=new window.EventSource(url);
    stream.onmessage=receive;
    stream.onerror=()=>{
      // A temporary HTTP error from the DSH proxy can stop native reconnection.
      if(stream.readyState===window.EventSource.CLOSED){
        stream.onerror=null;
        reconnect=setTimeout(()=>{events=connect();},2500);
      }
    };
    return stream;
  }
  let events=connect();
  return ()=>{
    clearTimeout(reconnect);clearTimeout(retry);request?.abort();
    events.onmessage=null;events.onerror=null;events.close();
  };
}
