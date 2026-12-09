import assert from 'node:assert/strict';
import type {TestContext} from 'node:test';

// jsdom has no EventSource. Deliver frames from the in-process Editor one at a
// time so the tests control disconnects and races with local edits.
export function installModuleStreams(t:TestContext) {
  const original=Object.getOwnPropertyDescriptor(window,'EventSource');
  const active=new Map<string|null,PanelStream>();
  class PanelStream {
    static readonly CLOSED=2;
    readonly scope:string|null;
    onmessage?: (event:{data:string})=>void;
    onerror?: ()=>void;
    readyState=1;
    connection=new AbortController();
    reader:Promise<ReadableStreamDefaultReader<Uint8Array>>;
    constructor(readonly url:string) {
      this.scope=new URL(url,window.location.href).searchParams.get('module_id');
      active.set(this.scope,this);
      this.reader=this.connect();
    }
    async connect() {
      const response=await fetch(this.url,{signal:this.connection.signal});
      assert.equal(response.headers.get('content-type'),'text/event-stream');
      return response.body!.getReader();
    }
    disconnect() {
      this.close();
      this.onerror?.();
    }
    async deliver() {
      const reader=await this.reader;
      while(true) {
        const frame=await reader.read();
        assert.equal(frame.done,false);
        const text=new TextDecoder().decode(frame.value);
        if(text.startsWith(':'))continue;
        const match=/^data: (.+)\n\n$/.exec(text);
        assert.ok(match);
        this.onmessage?.({data:match[1]});
        return match[1];
      }
    }
    close(){this.readyState=PanelStream.CLOSED;this.connection.abort();active.delete(this.scope);}
  }
  Object.defineProperty(window,'EventSource',{configurable:true,value:PanelStream});
  t.after(()=>{
    for(const stream of active.values())stream.close();
    if(original)Object.defineProperty(window,'EventSource',original);
    else Reflect.deleteProperty(window,'EventSource');
  });
  return (scope:string|null)=>{
    const stream=active.get(scope);
    assert.ok(stream,'缺少当前页面的通知连接');
    return stream;
  };
}
