import {useMemo,useState} from 'react';
import {truthEntries} from '../shared/truth';
import {api,editorResource} from './api';
import type {Document} from './model';
import {exportName,type ExportFormat,type Layout} from '../shared/export-format';
import {useEditor} from './context';
import {Button,Field,Modal,Select} from './controls';

type SavePicker=(options:{
 startIn:'downloads';suggestedName:string;types:{description:string;accept:Record<string,string[]>}[];
})=>Promise<FileSystemFileHandle>;

export function ModuleExport({id,prepare,close}:{id:string;prepare:()=>Promise<{revision:string;document:Document}>;close:()=>void}){
 const {d,files,catalog}=useEditor();
 const truths=useMemo(()=>truthEntries(d).filter(entry=>entry.isTruth).length,[d]);
 const [format,setFormat]=useState<ExportFormat>('pdf'),[pdfLayout,setPdfLayout]=useState<Layout>('whole');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('');
 async function generate(){
  setBusy(true);setError('');setSaved('');
  let choosingFile=true;
  try{
   const picker=(window as Window & {showSaveFilePicker?:SavePicker}).showSaveFilePicker;
   if(!picker)throw Error('当前窗口不支持选择保存位置，请在 DSH 桌面故事板中导出。');
   const layout=format==='pdf'?pdfLayout:'whole';
   const base=exportName(d.title,new Date());
   const singlePdf=format==='pdf'&&layout==='whole';
   const extension=singlePdf?'.pdf':'.zip';
   // Open the chooser during the click gesture, before saving the snapshot or loading assets.
   const file=await picker.call(window,{startIn:'downloads',suggestedName:base+extension,
    types:[{description:singlePdf?'PDF 文档':'ZIP 压缩包',accept:{[singlePdf?'application/pdf':'application/zip']:[extension]}}]});
   choosingFile=false;
   const snapshot=await prepare();
   const {buildExport}=await import('./export-bundle');
   const render=format==='pdf'?(await import('./export-pdf')).renderPdf:undefined;
   const blob=await buildExport(snapshot.document,files,catalog.skills,format,layout,async fid=>{
    const response=await fetch(editorResource('/api/modules/'+id+'/files/'+fid));
    if(!response.ok)throw Error('无法读取附件：'+(files.find(f=>f.id===fid)?.name??fid));
    return new Uint8Array(await response.arrayBuffer());
   },render,base);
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
 return <Modal title="导出模组" close={()=>{if(!busy)close();}}>
  <Field label="导出格式"><Select disabled={busy} empty={false} value={format} onChange={v=>{setFormat(v as ExportFormat);reset();}} options={[['pdf','PDF'],['markdown','Markdown + assets（ZIP）']]}/></Field>
  {format==='pdf'&&<Field label="PDF 范围"><Select disabled={busy} empty={false} value={pdfLayout} onChange={v=>{setPdfLayout(v as Layout);reset();}} options={[['whole','全模组导出'],['phases','按幕导出']]}/></Field>}
  {format==='markdown'&&truths>0&&<p className="hint">文末的「真相（守密人）」包含 {truths} 条真相。</p>}
  <Button variant="primary" disabled={busy} onClick={()=>void generate()}>{busy?'正在导出…':'导出'}</Button>
  {error&&<p className="error" role="alert">{error}</p>}
  {saved&&<p role="status">已保存 {saved}</p>}
 </Modal>;
}
