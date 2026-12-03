import {useEffect,useMemo,useState} from 'react';
import qrcode from 'qrcode-generator';
import {previewEndings} from '../shared/preview-endings';
import {previewAdjustments,adjustmentCounts} from '../shared/preview-adjustments';
import {attrs,type Row,type Issue} from './model';
import {api} from './api';
import {Button,Field,Input,Select} from './controls';

type Status={addresses:string[];url:string|null;adjustments:ReturnType<typeof adjustmentCounts>|null;endings:ReturnType<typeof previewEndings>|null};
function InviteCode({url}:{url:string}){
 const path=useMemo(()=>{
   const qr=qrcode(0,'M');qr.addData(url);qr.make();
   const size=qr.getModuleCount(),cells=[];
   for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(qr.isDark(y,x))cells.push('M'+(x+4)+' '+(y+4)+'h1v1h-1z');
   return {size:size+8,cells:cells.join('')};
 },[url]);
 return <svg width="224" height="224" viewBox={'0 0 '+path.size+' '+path.size} role="img" aria-label="模组预览访问二维码" shapeRendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d={path.cells} fill="black"/></svg>;
}
export function ModulePreview({id,prepare,endings,issues,entities}:{id:string;issues:Issue[];entities:Row[];endings:Row[];prepare:()=>Promise<{revision:string}>}){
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
     const options=status?.url?{method:'DELETE'}:{
       method:'POST',headers:{'If-Match':'"'+(await prepare()).revision+'"'},body:JSON.stringify({port:Number(port),address:selected})};
     setStatus(await api<Status>(endpoint,options));
   }catch(e){setError(e instanceof Error?e.message:String(e));setRefresh(n=>n+1);}
   finally{setBusy(false);}
 }
 const adjustments=status?.url?status.adjustments:adjustmentCounts(previewAdjustments(issues,entities,Object.keys(attrs)));
 const endingInfo=status?.url?status.endings:previewEndings(endings);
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
   {status?.url?<><InviteCode url={status.url}/><p className="hint">用同一局域网中的手机扫码游玩。关闭服务会清除本次存档。</p>
     <a href={status.url} target="_blank" rel="noreferrer">打开预览地址</a></>:
     <p className="hint">{status&&!status.addresses.length?'请先连接局域网。':'启动时使用当前草稿的快照，后续编辑将在下次启动时生效。'}</p>}
   {adjustments&&<div className="hint" role="note">
     {adjustments.placeholderActors>0&&<p>{adjustments.placeholderActors} 名角色尚有空白的基础属性，本次试玩临时按 50 计算。</p>}
     {adjustments.manualExits>0&&<p>{adjustments.manualExits} 幕尚未设置离幕条件，试玩时可手动离幕。</p>}
     {adjustments.unplaced>0&&<p>{adjustments.unplaced} 个对象尚未放置，本次试玩开局时不会生成。{adjustments.dependents>0&&'另有 '+adjustments.dependents+' 个依赖这些对象的物品或角色也会延后生成。'}</p>}
   </div>}
   {endingInfo&&(endingInfo.skipped.length>0||endingInfo.playable===0)&&<div role="status" className="hint">
     {endingInfo.skipped.length>0&&<p>{status?.url?'本次试玩已跳过':'启动时将跳过'} {endingInfo.skipped.length} 个尚未设置触发条件的结局：{endingInfo.skipped.join('、')}。</p>}
     {endingInfo.playable===0&&<p>本次试玩可以继续探索，但无法触发结局。</p>}
   </div>}
   <Button variant="primary" disabled={busy||!status||(!status.url&&(!selected||!Number.isInteger(Number(port))||Number(port)<1024||Number(port)>65535))} onClick={()=>void toggle()}>{busy?'处理中…':status?.url?'关闭服务':'启动'}</Button>
   {error&&<p role="alert" className="error">{error}</p>}
   {!status&&error&&<Button onClick={()=>{setError('');setRefresh(n=>n+1);}}>重试</Button>}
 </>;
}
