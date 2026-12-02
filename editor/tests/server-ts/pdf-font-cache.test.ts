import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PdfFontCache} from '../../server-ts/pdf-font-cache.js';
import manifest from '../../server-ts/pdf-font-manifest.json' with {type:'json'};
import {offlineFontResponse} from '../fixtures/pdf-fonts.js';

test('PDF 字体中断后保留已校验文件，合并并发下载，离线重用并检测损坏',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'nacha-fonts-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const calls:string[]=[];
  const cache=new PdfFontCache(dir,async url=>{
    calls.push(String(url));
    if(calls.length===2)return new Response('中断');
    return offlineFontResponse(url);
  });
  await assert.rejects(cache.install(),/完整性校验失败/);
  const first=manifest[0]!;
  assert.deepEqual(await readdir(dir),[first.file]);
  assert.equal((await cache.status()).missingBytes,manifest.slice(1).reduce((n,f)=>n+f.bytes,0));
  await Promise.all([cache.install(),cache.install()]);
  assert.equal(calls.length,manifest.length+1);
  const offline=new PdfFontCache(dir,async()=>{throw Error('离线');});
  assert.equal((await offline.install()).ready,true);
  await writeFile(join(dir,first.file),Buffer.alloc(first.bytes));
  assert.equal((await offline.status()).missingBytes,first.bytes);
  await assert.rejects(offline.requireFonts(),/下载字体/);
});
