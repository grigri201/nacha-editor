import {strToU8,zipSync,type Zippable} from 'fflate';
import {manuscript} from '../shared/export-manuscript.js';
import type {ExportFormat,Layout} from '../shared/export-format.js';

export type ExportAsset={id:string;mime:string;path:string;bytes:Uint8Array};
export type PdfRenderer=(markdown:string,assets:ReadonlyMap<string,ExportAsset>)=>Promise<Uint8Array>;
const extensions:Record<string,string>={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif','application/pdf':'pdf'};

export async function buildExport(doc:Record<string,unknown>,files:{id:string;mime:string}[],skills:{code:string;name:string}[],
 format:ExportFormat,layout:Layout,read:(id:string)=>Promise<Uint8Array>,renderPdf?:PdfRenderer,wholeName?:string){
 const byId=new Map(files.map(f=>[f.id,f]));
 const used=new Map<string,{id:string;mime:string;path:string}>();
 const chapters=manuscript(doc,layout,id=>{
  const file=byId.get(id),ext=file&&extensions[file.mime];
  if(!file||!ext)throw Error('找不到导出所需的附件：'+id);
  const path='assets/'+id+'.'+ext;
  used.set(id,{...file,path});
  return path;
 },new Map(skills.map(s=>[s.code,s.name])),format==='pdf');
 const assets=new Map<string,ExportAsset>();
 const entries:Zippable=Object.create(null);
 for(const file of used.values()){
  const bytes=await read(file.id);
  assets.set(file.path,{...file,bytes});
  if(format==='markdown')entries[file.path]=[bytes,{level:0}];
 }
 if(format==='markdown')entries['assets/']=new Uint8Array();
 for(const chapter of chapters){
  if(format==='markdown')entries[(layout==='whole'&&wholeName?wholeName:chapter.name)+'.md']=strToU8(chapter.markdown);
  else{
   if(!renderPdf)throw Error('PDF 排版组件未加载');
   const bytes=await renderPdf(chapter.markdown,assets);
   if(layout==='whole')return new Blob([new Uint8Array(bytes)],{type:'application/pdf'});
   entries[chapter.name+'.pdf']=[bytes,{level:0}];
  }
 }
 return new Blob([new Uint8Array(zipSync(entries))],{type:'application/zip'});
}
