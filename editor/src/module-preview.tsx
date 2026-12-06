import {useEffect,useMemo,useState} from 'react';
import qrcode from 'qrcode-generator';
import {previewEndings} from '../shared/preview-endings';
import {previewAdjustments,adjustmentCounts} from '../shared/preview-adjustments';
import {attrs,type Row,type Issue} from './model';
import {api} from './api';
import {PreviewRepairSuggestion,type PreviewAdjustment} from './preview-repair-suggestion';
import {Button,Field,Input,Select} from './controls';

type RuntimePhase='missing'|'downloading'|'verifying'|'extracting'|'ready'|'error';
export type PreviewRuntimeStatus={
 ready:boolean;
 available:boolean;
 phase:RuntimePhase;
 directory:string;
 totalBytes:number;
 downloadedBytes:number;
 percent:number|null;
 error?:string;
};
type Status={
 notes?:string[];
 addresses:string[];
 url:string|null;
 adjustments:ReturnType<typeof adjustmentCounts>|null;
 endings:ReturnType<typeof previewEndings>|null;
 runtime?:PreviewRuntimeStatus;
};

const formatMB=(bytes:number)=>(bytes/1_000_000).toFixed(1);
const isRuntimeBusy=(runtime:PreviewRuntimeStatus|undefined)=>
 Boolean(runtime && (runtime.phase==='downloading'||runtime.phase==='verifying'||runtime.phase==='extracting'));

function InviteCode({url}:{url:string}){
 const path=useMemo(()=>{
   const qr=qrcode(0,'M');qr.addData(url);qr.make();
   const size=qr.getModuleCount(),cells=[];
   for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(qr.isDark(y,x))cells.push('M'+(x+4)+' '+(y+4)+'h1v1h-1z');
   return {size:size+8,cells:cells.join('')};
 },[url]);
 return <svg className="preview-qr" width="224" height="224" viewBox={'0 0 '+path.size+' '+path.size} role="img" aria-label="模组预览访问二维码" shapeRendering="crispEdges"><path d={path.cells} fill="currentColor"/></svg>;
}

export function ModulePreview({id,prepare,endings,issues,entities}:{id:string;issues:Issue[];entities:Row[];endings:Row[];prepare:(purpose:'preview')=>Promise<{revision:string;useSavedRevision?:boolean}>}){
 const [status,setStatus]=useState<Status>(),[runtime,setRuntime]=useState<PreviewRuntimeStatus>();
 const [address,setAddress]=useState(''),[port,setPort]=useState('17832');
 const [busy,setBusy]=useState(false),[startingDownload,setStartingDownload]=useState(false);
 const [error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 const endpoint='/modules/'+encodeURIComponent(id)+'/preview';
 useEffect(()=>{
   const abort=new AbortController();
   api<Status>(endpoint,{signal:abort.signal}).then(s=>{
     if(abort.signal.aborted)return;
     setStatus(s);
     setRuntime(s.runtime);
     setAddress(s.url?new URL(s.url).hostname:s.addresses[0]??'');
     if(s.url)setPort(new URL(s.url).port);
   }).catch(e=>{if(!abort.signal.aborted)setError(e.message);});
   return ()=>abort.abort();
 },[endpoint,refresh]);

 const runtimeBusy=isRuntimeBusy(runtime);
 useEffect(()=>{
   if(!runtimeBusy)return;
   let active=true;
   let timer:ReturnType<typeof setTimeout>|undefined;
   async function poll(){
     try{
       const next=await api<PreviewRuntimeStatus>('/preview-runtime');
       if(!active)return;
       setRuntime(next);
       if(next.ready){
         setStatus(prev=>prev?{...prev,runtime:next}:prev);
         return;
       }
       if(isRuntimeBusy(next)){
         timer=setTimeout(()=>void poll(),150);
       }
     }catch(e){
       if(active)setError(e instanceof Error?e.message:String(e));
     }
   }
   timer=setTimeout(()=>void poll(),150);
   return()=>{active=false;clearTimeout(timer);};
 },[runtimeBusy]);

 async function downloadRuntime(){
   if(startingDownload||runtimeBusy)return;
   setStartingDownload(true);setError('');
   try{
     const next=await api<PreviewRuntimeStatus>('/preview-runtime',{method:'POST'});
     setRuntime(next);
     if(next.ready)setStatus(prev=>prev?{...prev,runtime:next}:prev);
   }catch(e){
     setError(e instanceof Error?e.message:String(e));
     setRefresh(n=>n+1);
   }finally{setStartingDownload(false);}
 }

 async function toggle(){
   setBusy(true);setError('');
   try{
     const snapshot=status?.url?null:await prepare('preview');
     const options=snapshot?{method:'POST',headers:{'If-Match':'"'+snapshot.revision+'"'},body:JSON.stringify({
       port:Number(port),address:selected,...(snapshot.useSavedRevision?{useSavedRevision:true}:{})
     })}:{method:'DELETE'};
     const next=await api<Status>(endpoint,options);
     setStatus(next);
     if(next.runtime)setRuntime(next.runtime);
   }catch(e){setError(e instanceof Error?e.message:String(e));setRefresh(n=>n+1);}
   finally{setBusy(false);}
 }

 const adjustments=status?.url?status.adjustments:adjustmentCounts(previewAdjustments(issues,entities,Object.keys(attrs)));
 const endingInfo=status?.url?status.endings:previewEndings(endings);
 const changes:PreviewAdjustment[]=status?.url?Array.from(new Set(status.notes),note=>({note})):[];
 if(adjustments){
   const {placeholderActors,manualExits,unplaced,dependents}=adjustments;
   if(placeholderActors)changes.push({note:`${placeholderActors} 名角色尚有空白的基础属性，本次试玩临时按 50 计算。`,advice:'检查角色的 initial.attributes，列出缺失的基础属性。优先从已有角色卡补全数值，其余请作者确认。'});
   if(manualExits)changes.push({note:`${manualExits} 幕尚未设置离幕条件，试玩时可手动离幕。`,advice:'找到缺少 exit.condition 的幕，根据已有剧情确认推进到下一幕的事件或状态，并设置可达成的离幕条件。'});
   if(unplaced)changes.push({note:`${unplaced} 个对象尚未放置，本次试玩开局时不会生成。`+(dependents?`另有 ${dependents} 个依赖这些对象的物品或角色也会延后生成。`:''),advice:'逐一核对这些对象应当何时出场。为开局出场的对象设置有效地点或持有者，再检查依赖它们的物品和角色是否能按设计生成。'});
 }
 if(endingInfo?.skipped.length)changes.push({note:`${status?.url?'本次试玩已跳过':'启动时将跳过'} ${endingInfo.skipped.length} 个尚未设置触发条件的结局：${endingInfo.skipped.join('、')}。`,advice:'按上述结局名称核对草稿，根据已有剧情补全触发条件，并确认所引用的事件或状态可达。若多个结局可能同时满足，请作者确认优先级。'});
 if(endingInfo?.playable===0)changes.push({note:'本次试玩可以继续探索，但无法触发结局。',advice:'确认本次试玩是否需要结局。如果需要，查明已有结局未被载入的原因，恢复至少一个可触发的结局；草稿还没有结局时，先向作者确认设计。'});
 const addresses=status?.addresses??[];
 const selected=status?.url?new URL(status.url).hostname:addresses.includes(address)?address:addresses[0]??'';
 const runtimeReady=runtime?runtime.ready:true;

 return <>
   <div className="preview-endpoint">
     <Field label="局域网地址">{addresses.length>1&&!status?.url
       ?<Select value={selected} onChange={setAddress} options={addresses.map(ip=>[ip,ip])} empty={false} disabled={busy||!runtimeReady}/>
       :<input value={selected} readOnly/>}</Field>
     <span aria-hidden="true">:</span>
     <Field label="端口号"><Input type="number" min={1024} max={65535} value={port} onChange={setPort} disabled={busy||!runtimeReady||!!status?.url}/></Field>
   </div>
   {!runtimeReady&&runtime?<>
     {runtime.available?<>
       <p className="hint">手机试玩预览需要下载约 {formatMB(runtime.totalBytes)} MB 的预览组件。下载后会保存到 <code>{runtime.directory}</code>，后续可离线使用。</p>
       {runtimeBusy&&<div className="preview-progress" role="status" aria-live="polite">
         <div className="preview-progress-head">
           <span>{runtime.phase==='verifying'?'正在校验预览组件完整性…':runtime.phase==='extracting'?'正在解压预览组件…':'正在下载预览组件…'}</span>
           <span>{runtime.phase==='downloading'
             ?(runtime.percent!==null?`${runtime.percent}%（${formatMB(runtime.downloadedBytes)} / ${formatMB(runtime.totalBytes)} MB）`:`${formatMB(runtime.downloadedBytes)} MB`)
             :'100%'}</span>
         </div>
         <progress className="preview-progress-bar" max={100} value={runtime.phase==='downloading'?(runtime.percent??undefined):100}/>
       </div>}
       {runtime.phase==='error'&&runtime.error&&<p role="alert" className="error">{runtime.error}</p>}
       <Button variant="primary" disabled={startingDownload||runtimeBusy} onClick={()=>void downloadRuntime()}>
         {startingDownload?'正在开始下载…'
           :runtime.phase==='downloading'?`正在下载（${runtime.percent??0}%）…`
           :runtime.phase==='verifying'?'正在校验…'
           :runtime.phase==='extracting'?'正在解压…'
           :runtime.phase==='error'?'重试下载'
           :'下载预览组件'}
       </Button>
     </>:<p role="alert" className="error">{runtime.error||'当前插件未包含试玩预览组件清单，请更新插件后重试。'}</p>}
   </>:<>
     {status?.url?<figure className="preview-invite">
       <InviteCode url={status.url}/>
       <figcaption>同局域网下扫码打开，或<a href={status.url} target="_blank" rel="noreferrer">打开预览地址</a></figcaption>
     </figure>:<p className="hint">{status&&!status.addresses.length?'请先连接局域网。':'启动时使用当前草稿的快照，后续编辑将在下次启动时生效。'}</p>}
     <details className="section preview-compatibility">
       <summary>模组兼容调整</summary>
       {changes.length?<ul>{changes.map(change=><li key={change.note}>
         {change.note}
         <PreviewRepairSuggestion moduleId={id} adjustment={change}/>
       </li>)}</ul>:<p>{status?.url?'本次试玩无需兼容调整。':'当前未发现需要调整的内容。启动时还会校验试玩快照。'}</p>}
     </details>
     <Button variant="primary" disabled={busy||!status||(!status.url&&(!selected||!Number.isInteger(Number(port))||Number(port)<1024||Number(port)>65535))} onClick={()=>void toggle()}>{busy?'处理中…':status?.url?'关闭服务':'启动'}</Button>
   </>}
   {error&&<p role="alert" className="error">{error}</p>}
   {!status&&error&&<Button onClick={()=>{setError('');setRefresh(n=>n+1);}}>重试</Button>}
 </>;
}
