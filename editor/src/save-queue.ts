export type SaveState='saved'|'saving'|'failed';
/** 单页面串行队列；成功回包永远不覆盖输入；失败保留最新待写值。 */
export class SaveQueue<T,R> {
 private pending?:{value:T;version:number};private current?:Promise<boolean>;private timer?:ReturnType<typeof setTimeout>;private version=0;
 state:SaveState='saved';error='';
 constructor(private send:(value:T)=>Promise<R>,private report:(state:SaveState,error:string,result?:R)=>void,private delay=450){}
 enqueue(value:T){this.pending={value,version:++this.version};this.state='saving';this.report('saving','');clearTimeout(this.timer);this.timer=setTimeout(()=>void this.flush(),this.delay);}
 async flush():Promise<boolean>{
  clearTimeout(this.timer);
  if(this.current){await this.current;return this.pending&&this.state!=='failed'?this.flush():this.state==='saved';}
  if(!this.pending)return this.state==='saved';
  this.state='saving';this.error='';this.report('saving','');
  const task=async()=>{
   while(this.pending){const next=this.pending;this.pending=undefined;
    try{const result=await this.send(next.value);if(!this.pending){this.state='saved';this.report('saved','',result);}}
    catch(error){if(!this.pending)this.pending=next;this.state='failed';this.error=error instanceof Error?error.message:String(error);this.report('failed',this.error);return false;}
   }return true;
  };
  this.current=task();const ok=await this.current;this.current=undefined;clearTimeout(this.timer);return ok;
 }
 async retry(){if(!this.dirty)return true;this.state='saving';return this.flush();}
 async discard(){clearTimeout(this.timer);this.pending=undefined;if(this.current)await this.current;clearTimeout(this.timer);this.pending=undefined;this.state='saved';this.error='';}
 get dirty(){return !!this.pending||!!this.current||this.state!=='saved';}
}
