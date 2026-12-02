import {createHash,randomUUID} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat,mkdir,open,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import manifest from './pdf-font-manifest.json' with {type:'json'};
import {Invalid} from './document.js';

type Font=typeof manifest[number];
export class PdfFontCache {
  private downloading?:Promise<void>;
  private verified=new Map<string,string>();
  constructor(readonly directory:string,private readonly fetchFont:typeof fetch=fetch) {}

  private async available(font:Font) {
    const path=join(this.directory,font.file);
    try {
      const stat=await lstat(path,{bigint:true});
      if(!stat.isFile() || stat.size!==BigInt(font.bytes))return false;
      const stamp=[stat.ino,stat.mtimeNs,stat.ctimeNs].join('/');
      if(this.verified.get(path)===stamp)return true;
      const digest=createHash('sha256');
      for await(const chunk of createReadStream(path))digest.update(chunk);
      if(digest.digest('hex')!==font.sha256)return false;
      this.verified.set(path,stamp);
      return true;
    } catch(error) {
      if((error as NodeJS.ErrnoException).code==='ENOENT')return false;
      throw error;
    }
  }
  async status(){
    const missing=await Promise.all(manifest.map(async font=>await this.available(font)?0:font.bytes));
    const missingBytes=missing.reduce((a,b)=>a+b,0);
    return {ready:missingBytes===0,missingBytes,directory:this.directory};
  }
  async requireFonts(){
    if(!(await this.status()).ready)throw new Invalid('/pdf-fonts','请打开故事板的「导出模组」，选择 PDF 并点击「下载字体」，完成后再导出。',409);
    return manifest.map(font=>join(this.directory,font.file));
  }
  async install(){
    this.downloading??=this.downloadMissing().finally(()=>{delete this.downloading;});
    await this.downloading;
    return this.status();
  }
  private async downloadMissing(){
    await mkdir(this.directory,{recursive:true});
    for(const font of manifest){
      if(await this.available(font))continue;
      const destination=join(this.directory,font.file);
      const staging=destination+'.'+randomUUID()+'.part';
      const file=await open(staging,'wx',0o600);
      try {
        try {
          const response=await this.fetchFont(font.source,{signal:AbortSignal.timeout(180000)});
          if(!response.ok || !response.body)throw Error('下载源响应 '+response.status);
          const hash=createHash('sha256');
          let bytes=0;
          for await(const chunk of response.body){
            bytes+=chunk.length;
            if(bytes>font.bytes)throw Error('字体大小不符');
            hash.update(chunk);
            await file.writeFile(chunk);
          }
          if(bytes!==font.bytes || hash.digest('hex')!==font.sha256)throw Error('字体完整性校验失败');
        } finally {await file.close();}
        await rename(staging,destination);
      } catch(error) {
        await rm(staging,{force:true});
        throw new Invalid('/pdf-fonts','下载 '+font.file+' 失败，可重试。'+(error instanceof Error?error.message:''),502);
      }
    }
  }
}
