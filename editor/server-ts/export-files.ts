import {mkdir,open,unlink} from 'node:fs/promises';
import {renameSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileStem,type ExportFormat,type Layout} from '../shared/export-format.js';
import {Invalid} from './document.js';
import {revision} from './store.js';
import type {ManagedFiles} from './files.js';

/** The panel supplies a finished file. Only publish it while its source revision is current. */
export async function saveExport(files:ManagedFiles,mid:string,expected:string,format:ExportFormat,layout:Layout,body:AsyncIterable<Uint8Array>){
  const doc=files.store.load(mid);
  function checkRevision(current:string){
    if(current!==expected)throw new Invalid('/revision','模组已更新，请刷新后重新导出',409);
  }
  checkRevision(revision(doc));
  const pdf=format==='pdf'&&layout==='whole';
  const name=fileStem(String(doc.title))+'-'+(layout==='whole'?'整本':'按幕')+(pdf?'.pdf':'.zip');
  const id=randomUUID(),filename=id+'_'+name;
  const directory=files.exportDirectory(mid);
  await mkdir(directory,{recursive:true});
  const staging=join(directory,'.preparing-'+id);
  const file=await open(staging,'wx');
  try{
    let size=0,signature=Buffer.alloc(0);
    try{
      for await(const chunk of body){
        size+=chunk.length;
        if(size>files.maxUpload)throw new Invalid('/export','导出文件超过服务的上传上限',413);
        if(signature.length<5)signature=Buffer.concat([signature,chunk.subarray(0,5-signature.length)]);
        await file.writeFile(chunk);
      }
      if(pdf && !signature.equals(Buffer.from('%PDF-')))
        throw new Invalid('/export','PDF 文件格式无效');
      if(!pdf && !signature.subarray(0,4).equals(Buffer.from([80,75,3,4])))throw new Invalid('/export','ZIP 文件格式无效');
      await file.sync();
    }finally{await file.close();}
    checkRevision(revision(files.store.load(mid)));
    renameSync(staging,join(directory,filename));
    return {filename,name,path:'modules/editor-'+mid+'/exports/'+filename};
  }catch(error){await unlink(staging);throw error;}
}
