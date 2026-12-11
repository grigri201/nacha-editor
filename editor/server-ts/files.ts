import { realpathSync,mkdirSync,openSync,writeFileSync,fsyncSync,closeSync,unlinkSync,statSync,rmSync } from 'node:fs';
import { resolve,dirname,join,basename,relative,isAbsolute,sep } from 'node:path';
import { sha256 } from '../../packages/contracts/crypto.js';
import { encode } from '../../packages/contracts/codec.js';
import { text,type JsonObject } from '../../packages/contracts/json-data.js';
import { Invalid,uid } from './document.js';
import { UUID } from './validation-context.js';
import { extractPdf } from './pdf.js';
import type { Store } from './store.js';
function canonical(path:string):string {try {return realpathSync(path);} catch(error) {if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; const parent = dirname(path); return parent === path ? path : join(canonical(parent),basename(path));}}
const within = (base:string,path:string) => {const rel = relative(base,path); return rel !== '..' && !rel.startsWith('..'+sep) && !isAbsolute(rel);};
export function detectMime(data:Uint8Array):string|null {
  const b = Buffer.from(data.buffer,data.byteOffset,data.byteLength);
  if (b.subarray(0,5).equals(Buffer.from('%PDF-'))) return 'application/pdf';
  if (b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (b.subarray(0,3).equals(Buffer.from([255,216,255]))) return 'image/jpeg';
  if (['GIF87a','GIF89a'].includes(b.subarray(0,6).toString('ascii'))) return 'image/gif';
  if (b.subarray(0,4).toString('ascii') === 'RIFF' && b.subarray(8,12).toString('ascii') === 'WEBP') return 'image/webp'; return null;
}
export class ManagedFiles {
  readonly root:string;
  constructor(readonly store:Store,root:string,readonly maxUpload = 128*1024*1024,readonly pdf:(data:Uint8Array)=>Promise<string[]> = extractPdf,readonly id:()=>string = uid) {this.root = canonical(resolve(root));}
  path(mid:string,fid:string):string {
    if (!UUID.test(mid) || !UUID.test(fid)) throw new Invalid('/file','文件标识不合法');
    const directory = canonical(join(this.root,'editor-'+mid,'assets')),path = canonical(join(directory,fid));
    if (!within(this.root,directory) || !within(directory,path)) throw new Invalid('/file','文件路径越界',403); return path;
  }
  exportDirectory(mid:string):string {
    if (!UUID.test(mid)) throw new Invalid('/export','模组标识不合法');
    const directory=join(this.root,'editor-'+mid,'exports');
    if (canonical(directory)!==directory) throw new Invalid('/export','导出目录路径无效',403);
    return directory;
  }
  exportedFile(mid:string,name:string):string {
    if (name!==basename(name) || !UUID.test(name.slice(0,36)) || name[36]!=='_' || !/\.(pdf|zip)$/.test(name)) throw new Invalid('/export','导出文件不存在',404);
    const path=join(this.exportDirectory(mid),name);
    if(canonical(path)!==path || !statSync(path,{throwIfNoEntry:false})?.isFile()) throw new Invalid('/export','导出文件不存在',404);
    return path;
  }
  async upload(mid:string,name:string,chunks:AsyncIterable<Uint8Array>,imageOnly = false):Promise<JsonObject> {
    this.store.load(mid);
    if ([...name].length > 255 || /[/\\\0\r\n]/.test(name)) throw new Invalid('/file','文件名不合法');
    let size = 0; const pieces:Uint8Array[] = [];
    for await (const chunk of chunks) {size += chunk.length; if (size > this.maxUpload) throw new Invalid('/file','单个资料超过配置的上传上限',413); pieces.push(chunk.slice());}
    const data = Buffer.concat(pieces),type = detectMime(data); if (!type) throw new Invalid('/file','仅接受 PDF、PNG、JPEG、GIF、WebP 文件');
    const digest = sha256(data);
    if (imageOnly) {
      if (!type.startsWith('image/')) throw new Invalid('/file','请选择 PNG、JPEG、GIF 或 WebP 图片');
      const existing = this.store.matchingImages(mid,digest,type).find(f => statSync(this.path(mid,text(f.id)),{throwIfNoEntry:false})?.isFile());
      if (existing) return {id:existing.id!,name:existing.name!,mime:type,size,status:'image',pages:0};
    }
    let pages:string[] = [],status = 'image';
    if (type === 'application/pdf') {try {pages = await this.pdf(data); status = pages.some(p => p.trim()) ? 'text' : 'no_text';} catch {pages = []; status = 'unreadable';}}
    const fid = this.id(),path = this.path(mid,fid); mkdirSync(dirname(path),{recursive:true}); let created = false;
    try {
      const fd = openSync(path,'wx'); created = true; try {writeFileSync(fd,data); fsyncSync(fd);} finally {closeSync(fd);}
      this.store.transaction(c => c.prepare('INSERT INTO files VALUES(?,?,?,?,?,?,?,?)').run(mid,fid,name,type,size,digest,encode(pages,false),status));
    } catch(error) {if (created) unlinkSync(path); throw error;}
    return {id:fid,name,mime:type,size,status,pages:pages.length};
  }
  metadata(mid:string,fid:string):JsonObject {const meta = this.store.fileMetadata(mid,fid); if (!meta) throw new Invalid('/file','资料不存在',404); return meta;}
  page(mid:string,fid:string,page = 1):JsonObject {
    return this.store.filePage(mid,fid,page);
  }
  file(mid:string,fid:string):{path:string;mime:string;name:string} {
    const meta = this.metadata(mid,fid),path = this.path(mid,fid); let exists = false;
    try {exists = statSync(path).isFile();} catch(error) {if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;}
    if (!exists) throw new Invalid('/file','受管文件缺失，请重新添加',404); return {path,mime:text(meta.mime),name:text(meta.name)};
  }
  async extractPdfPages(data:Uint8Array):Promise<{pages:string[];status:string}> {
    try {
      const pages = await this.pdf(data);
      return {pages,status:pages.some(p => p.trim()) ? 'text' : 'no_text'};
    } catch {
      return {pages:[],status:'unreadable'};
    }
  }
  writeImportedFile(mid:string,fid:string,data:Uint8Array):void {
    const path = this.path(mid,fid);
    mkdirSync(dirname(path),{recursive:true});
    const fd = openSync(path,'wx');
    try {writeFileSync(fd,data); fsyncSync(fd);} finally {closeSync(fd);}
  }
  removeModule(mid:string):void {
    if (!UUID.test(mid)) return;
    const directory = canonical(join(this.root,'editor-'+mid));
    if (!within(this.root,directory) || directory === this.root) throw new Invalid('/id','模组目录路径越界',403);
    rmSync(directory,{recursive:true,force:true});
  }
}
