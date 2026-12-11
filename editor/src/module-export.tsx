import {ModulePreview} from './module-preview';
import {useEffect,useMemo,useState} from 'react';
import {truthEntries} from '../shared/truth';
import {api,editorResource} from './api';
import {inspectResponseVersion,markApiRequestStarted} from './version-check';
import type {Document} from './model';
import {exportName,type ExportFormat,type Layout} from '../shared/export-format';
import {archiveName} from '../shared/module-archive';
import {useEditor} from './context';
import {Button,Field,Modal,Select} from './controls';

type ModuleExportFormat=ExportFormat|'archive';

type SavePicker=(options:{
 startIn:'downloads';suggestedName:string;types:{description:string;accept:Record<string,string[]>}[];
})=>Promise<FileSystemFileHandle>;

export function ModuleExport({id,prepare,close}:{id:string;prepare:(purpose?:'preview')=>Promise<{revision:string;document:Document;useSavedRevision?:boolean}>;close:()=>void}){
 const [tab,setTab]=useState<'export'|'preview'>('export');
 const {d,files,catalog,issues}=useEditor();
 const truths=useMemo(()=>truthEntries(d).filter(entry=>entry.isTruth).length,[d]);
 const [format,setFormat]=useState<ModuleExportFormat>('pdf'),[pdfLayout,setPdfLayout]=useState<Layout>('whole');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('');
 type Fonts={ready:boolean;directory:string;missingBytes:number};
 const [fonts,setFonts]=useState<Fonts|null>(null);
 const [checking,setChecking]=useState(true),[downloading,setDownloading]=useState(false);
 const [check,setCheck]=useState(0);
 useEffect(()=>{
  if(tab!=='export'||format!=='pdf')return;
  let active=true;
  setChecking(true);setFonts(null);
  api<Fonts>('/pdf-fonts').then(result=>{if(active)setFonts(result);})
   .catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setChecking(false);});
  return ()=>{active=false;};
 },[tab,format,check]);
 async function downloadFonts(){
  setDownloading(true);setError('');
  try{setFonts(await api<Fonts>('/pdf-fonts',{method:'POST'}));}
  catch(e){setError(e instanceof Error?e.message:String(e));setCheck(n=>n+1);}
  finally{setDownloading(false);}
 }
 async function generate(){
  setBusy(true);setError('');setSaved('');
  let choosingFile=true;
  try{
   const picker=(window as Window & {showSaveFilePicker?:SavePicker}).showSaveFilePicker;
   if(!picker)throw Error('当前窗口不支持选择保存位置，请在 DSH 桌面故事板中导出。');
   const layout=format==='pdf'?pdfLayout:'whole';
   const now=new Date();
   const base=format==='archive'?archiveName(d.title,now):exportName(d.title,now);
   const singlePdf=format==='pdf'&&layout==='whole';
   const extension=singlePdf?'.pdf':'.zip';
   // Open the chooser during the click gesture, before saving the snapshot or loading assets.
   const file=await picker.call(window,{startIn:'downloads',suggestedName:base+extension,
    types:[{description:singlePdf?'PDF 文档':format==='archive'?'Nacha 模组备份包（ZIP）':'ZIP 压缩包',accept:{[singlePdf?'application/pdf':'application/zip']:[extension]}}]});
   choosingFile=false;
   const snapshot=await prepare();
   let blob:Blob;
   if(format==='archive'){
    markApiRequestStarted();
    const response=await fetch(editorResource('/api/modules/'+id+'/archive'),{
     method:'POST',headers:{'If-Match':'"'+snapshot.revision+'"'},
    });
    inspectResponseVersion(response);
    if(!response.ok){
     let failure:any=null;
     try{failure=await response.json();}catch{}
     throw Error(failure?.message||'无法导出模组备份包');
    }
    blob=await response.blob();
   }else if(format==='pdf'){
    markApiRequestStarted();
    const response=await fetch(editorResource('/api/modules/'+id+'/pdf?layout='+layout),{
     method:'POST',headers:{'If-Match':'"'+snapshot.revision+'"'},
    });
    inspectResponseVersion(response);
    if(!response.ok){
     const failure=await response.json();
     if(failure.path==='/pdf-fonts')setCheck(n=>n+1);
     throw Error(failure.message||'无法生成 PDF');
    }
    blob=await response.blob();
   }else{
    const {buildExport}=await import('./export-bundle');
    blob=await buildExport(snapshot.document,files,catalog.skills,format,layout,async fid=>{
     markApiRequestStarted();
     const response=await fetch(editorResource('/api/modules/'+id+'/files/'+fid));
     inspectResponseVersion(response);
     if(!response.ok)throw Error('无法读取附件：'+(files.find(f=>f.id===fid)?.name??fid));
     return new Uint8Array(await response.arrayBuffer());
    },undefined,base);
   }
   const current=await api<{revision:string}>('/modules/'+id);
   if(current.revision!==snapshot.revision)throw Error('模组已更新，请刷新后重新导出。');
   const stream=await file.createWritable();
   try{await stream.write(blob);await stream.close();}
   catch(e){await stream.abort().catch(()=>{});throw e;}
   setSaved(file.name);
  }catch(e){
   if(!(choosingFile && e instanceof Error && e.name==='AbortError'))setError(e instanceof Error?e.message:String(e));
  }finally{setBusy(false);}
 }
 function reset(){setError('');setSaved('');}
 return <Modal title="导出模组" close={()=>{if(!busy&&!downloading)close();}}>
  <div role="tablist" className="row" aria-label="模组导出方式">
   {(['export','preview'] as const).map(t=><Button key={t} id={'export-tab-'+t} role="tab" aria-selected={tab===t} aria-controls="export-panel" tabIndex={tab===t?0:-1} variant={tab===t?'primary':''} disabled={busy||downloading} onKeyDown={e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();const next=e.key==='Home'?'export':e.key==='End'?'preview':t==='export'?'preview':'export';
    setTab(next);document.getElementById('export-tab-'+next)?.focus();
   }} onClick={()=>setTab(t)}>{t==='export'?'文件导出':'模组预览'}</Button>)}
  </div>
  <section id="export-panel" role="tabpanel" aria-labelledby={'export-tab-'+tab}>
  {tab==='preview'?<ModulePreview entities={d.entities} issues={issues} endings={d.endings} id={id} prepare={prepare}/>:<>
  <Field label="导出格式"><Select disabled={busy||downloading} empty={false} value={format} onChange={v=>{setFormat(v as ModuleExportFormat);reset();}} options={[['pdf','PDF'],['markdown','Markdown + assets（ZIP）'],['archive','模组备份包（ZIP，可重新导入）']]}/></Field>
  {format==='pdf'&&<Field label="PDF 范围"><Select disabled={busy||downloading} empty={false} value={pdfLayout} onChange={v=>{setPdfLayout(v as Layout);reset();}} options={[['whole','全模组导出'],['phases','按幕导出']]}/></Field>}
  {format==='markdown'&&truths>0&&<p className="hint">文末的「真相（守密人）」包含 {truths} 条真相。</p>}
  {format==='archive'&&<p className="hint">打包完整的模组数据与全部图片、PDF 资料，可在 Nacha 首页直接导入恢复为新模组。</p>}
  {format==='pdf'&&!fonts?.ready ? <>
   {fonts&&<p className="hint">PDF 导出需要下载约 {(fonts.missingBytes/1_000_000).toFixed(1)} MB 的中文字体。字体将保存到 <code>{fonts.directory}</code>，后续可离线导出。</p>}
   {checking?<p role="status">正在检查 PDF 字体…</p>:fonts?
    <Button variant="primary" disabled={downloading} onClick={()=>void downloadFonts()}>{downloading?'正在下载字体…':'下载字体'}</Button>:
    <Button onClick={()=>{setError('');setCheck(n=>n+1);}}>重新检查字体</Button>}
  </>:<Button variant="primary" disabled={busy} onClick={()=>void generate()}>{busy?'正在导出…':'导出'}</Button>}
  {error&&<p className="error" role="alert">{error}</p>}
  {saved&&<p role="status">已保存 {saved}</p>}
  </>}</section>
 </Modal>;
}
