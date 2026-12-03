import {useEffect,useMemo,useState} from 'react';
import qrcode from 'qrcode-generator';
import {previewEndings} from '../shared/preview-endings';
import {previewAdjustments,adjustmentCounts} from '../shared/preview-adjustments';
import {attrs,type Row,type Issue} from './model';
import {api} from './api';
import {Button,Field,Input,Select} from './controls';

type Status={notes?:string[];addresses:string[];url:string|null;adjustments:ReturnType<typeof adjustmentCounts>|null;endings:ReturnType<typeof previewEndings>|null};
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
 const [status,setStatus]=useState<Status>(),[address,setAddress]=useState(''),[port,setPort]=useState('17832');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 const endpoint='/modules/'+encodeURIComponent(id)+'/preview';
 useEffect(()=>{
   const abort=new AbortController();
   api<Status>(endpoint,{signal:abort.signal}).then(s=>{
     if(abort.signal.aborted)return;
     setStatus(s);setAddress(s.url?new URL(s.url).hostname:s.addresses[0]??'');
     if(s.url)setPort(new URL(s.url).port);
   }).catch(e=>{if(!abort.signal.aborted)setError(e.message);});
   return ()=>abort.abort();
 },[endpoint,refresh]);
 async function toggle(){
   setBusy(true);setError('');
   try{
     const snapshot=status?.url?null:await prepare('preview');
     const options=snapshot?{method:'POST',headers:{'If-Match':'"'+snapshot.revision+'"'},body:JSON.stringify({
       port:Number(port),address:selected,...(snapshot.useSavedRevision?{useSavedRevision:true}:{})
     })}:{method:'DELETE'};
     setStatus(await api<Status>(endpoint,options));
   }catch(e){setError(e instanceof Error?e.message:String(e));setRefresh(n=>n+1);}
   finally{setBusy(false);}
 }
 const adjustments=status?.url?status.adjustments:adjustmentCounts(previewAdjustments(issues,entities,Object.keys(attrs)));
 const endingInfo=status?.url?status.endings:previewEndings(endings);
 const notes:string[]=status?.url?[...status.notes??[]]:[];
 if(adjustments){
   const {placeholderActors,manualExits,unplaced,dependents}=adjustments;
   if(placeholderActors)notes.push(`${placeholderActors} 名角色尚有空白的基础属性，本次试玩临时按 50 计算。`);
   if(manualExits)notes.push(`${manualExits} 幕尚未设置离幕条件，试玩时可手动离幕。`);
   if(unplaced)notes.push(`${unplaced} 个对象尚未放置，本次试玩开局时不会生成。`+(dependents?`另有 ${dependents} 个依赖这些对象的物品或角色也会延后生成。`:''));
 }
 if(endingInfo?.skipped.length)notes.push(`${status?.url?'本次试玩已跳过':'启动时将跳过'} ${endingInfo.skipped.length} 个尚未设置触发条件的结局：${endingInfo.skipped.join('、')}。`);
 if(endingInfo?.playable===0)notes.push('本次试玩可以继续探索，但无法触发结局。');
 const addresses=status?.addresses??[];
 const selected=status?.url?new URL(status.url).hostname:addresses.includes(address)?address:addresses[0]??'';
 return <>
   <div className="preview-endpoint">
     <Field label="局域网地址">{addresses.length>1&&!status?.url
       ?<Select value={selected} onChange={setAddress} options={addresses.map(ip=>[ip,ip])} empty={false} disabled={busy}/>
       :<input value={selected} readOnly/>}</Field>
     <span aria-hidden="true">:</span>
     <Field label="端口号"><Input type="number" min={1024} max={65535} value={port} onChange={setPort} disabled={busy||!!status?.url}/></Field>
   </div>
   {status?.url?<figure className="preview-invite">
     <InviteCode url={status.url}/>
     <figcaption>同局域网下扫码打开，或<a href={status.url} target="_blank" rel="noreferrer">打开预览地址</a></figcaption>
   </figure>:<p className="hint">{status&&!status.addresses.length?'请先连接局域网。':'启动时使用当前草稿的快照，后续编辑将在下次启动时生效。'}</p>}
   <details className="section preview-compatibility">
     <summary>模组兼容调整</summary>
     {notes.length?<ul>{notes.map(note=><li key={note}>{note}</li>)}</ul>:<p>{status?.url?'本次试玩无需兼容调整。':'当前未发现需要调整的内容。启动时还会校验试玩快照。'}</p>}
   </details>
   <Button variant="primary" disabled={busy||!status||(!status.url&&(!selected||!Number.isInteger(Number(port))||Number(port)<1024||Number(port)>65535))} onClick={()=>void toggle()}>{busy?'处理中…':status?.url?'关闭服务':'启动'}</Button>
   {error&&<p role="alert" className="error">{error}</p>}
   {!status&&error&&<Button onClick={()=>{setError('');setRefresh(n=>n+1);}}>重试</Button>}
 </>;
}
