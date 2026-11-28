import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,readFileSync,readdirSync,mkdirSync,symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openEditorStore } from '../../server-ts/local.js';
import { ManagedFiles } from '../../server-ts/files.js';
import { extractPdf } from '../../server-ts/pdf.js';
import { casefold,search } from '../../server-ts/search.js';
import { recordTemplate } from '../../server-ts/document-edits.js';
import { syntheticPdf } from '../fixtures/pdf.js';
import { text } from '../../../packages/contracts/json-data.js';
async function* chunks(data:Uint8Array) {yield data.subarray(0,5); yield data.subarray(5);}
test('PDF.js extracts a synthetic page without consuming caller bytes',async () => {const bytes = syntheticPdf(),before = bytes.slice(),pages = await extractPdf(bytes); assert.equal(pages.length,1); assert.match(pages[0]!,/Synthetic PDF text/); assert.deepEqual(bytes,before);});
test('managed uploads preserve metadata, extraction failure status and file rollback',async () => {
  const root = mkdtempSync(join(tmpdir(),'editor-files-')),store = openEditorStore(':memory:');
  try {
    const doc = store.create('文件校验','','地点'),mid = text(doc.id),files = new ManagedFiles(store,root),pdf = syntheticPdf(),result = await files.upload(mid,'合成.pdf',chunks(pdf));
    assert.equal(result.status,'text'); assert.match(text(files.page(mid,text(result.id)).text),/Synthetic PDF text/); assert.deepEqual(readFileSync(files.file(mid,text(result.id)).path),Buffer.from(pdf));
    assert.throws(() => files.page(mid,text(result.id),2),/页码/); await assert.rejects(() => files.upload(mid,'../bad',chunks(pdf)),/文件名/);
    await assert.rejects(() => new ManagedFiles(store,root,2).upload(mid,'large',chunks(pdf)),{status:413});
    const unreadable = await files.upload(mid,'bad.pdf',chunks(Buffer.from('%PDF-invalid'))); assert.equal(unreadable.status,'unreadable'); assert.equal(files.page(mid,text(unreadable.id)).text,'');
    const before = readdirSync(join(root,'editor-'+mid,'assets')).length;
    store.connection.exec("CREATE TRIGGER reject_file BEFORE INSERT ON files BEGIN SELECT RAISE(ABORT,'synthetic failure'); END");
    await assert.rejects(() => files.upload(mid,'rollback.pdf',chunks(pdf)),/synthetic failure/); assert.equal(readdirSync(join(root,'editor-'+mid,'assets')).length,before);
  } finally {store.close(); rmSync(root,{recursive:true,force:true});}
});
test('image reads and deduplication skip PDF page bodies, and page lookup stays scoped to its file',async()=>{
  const root=mkdtempSync(join(tmpdir(),'editor-file-lookup-')),store=openEditorStore(':memory:');
  try {
    const mid=text(store.create('Synthetic').id),files=new ManagedFiles(store,root,10000,async()=>['first','second']);
    const {pixel}=await import('../fixtures/generated-image.js');
    const image=await files.upload(mid,'fixture.png',chunks(pixel),true),pdf=await files.upload(mid,'fixture.pdf',chunks(syntheticPdf()));
    assert.equal(store.fileSummaries(mid).find(row=>row.id===pdf.id)?.page_count,2);
    const {constants}=await import('node:sqlite');
    store.connection.setAuthorizer((action,table,column)=>action===constants.SQLITE_READ && table==='files' && column==='pages' ? constants.SQLITE_DENY : constants.SQLITE_OK);
    assert.equal(files.file(mid,text(image.id)).mime,'image/png');
    assert.equal((await files.upload(mid,'duplicate.png',chunks(pixel),true)).id,image.id);
    store.connection.setAuthorizer(null);
    store.connection.prepare('UPDATE files SET pages=? WHERE module_id=? AND id=?').run('unrelated document',mid,text(image.id));
    assert.equal(files.page(mid,text(pdf.id),2).text,'second');
    assert.throws(()=>files.page(mid,text(pdf.id),3),{status:422});
    assert.throws(()=>files.file(text(store.create('Other').id),text(image.id)),{status:404});
  } finally {store.close();rmSync(root,{recursive:true,force:true});}
});
test('managed paths reject escaping symlinks and searches use frozen Unicode casefold and attached pages',async () => {
  const root = mkdtempSync(join(tmpdir(),'editor-search-')),store = openEditorStore(':memory:');
  try {
    const doc = store.create('搜索校验','','地点'),mid = text(doc.id),files = new ManagedFiles(store,root),upload = await files.upload(mid,'source.pdf',chunks(syntheticPdf()));
    assert.deepEqual(search(store,mid,'Synthetic PDF'),[]);
    doc.assets = [recordTemplate('assets',{file_id:upload.id!,name:'资料',mime:'application/pdf'})]; doc.notes = [recordTemplate('notes',{body:'😀 Straße Σςσ'} )]; store.save(mid,doc);
    assert.equal(search(store,mid,'Synthetic PDF')[0]!.page,1); assert.ok(search(store,mid,'STRASSE').length); assert.equal(casefold('Σςσ Straße'),'σσσ strasse');
    assert.throws(() => search(store,mid,'ß'.repeat(101)),/200/);
    const other = text(store.create('路径校验','','地点').id),outside = join(root,'..','outside-'+randomUUID()); mkdirSync(outside); mkdirSync(join(root,'editor-'+other)); symlinkSync(outside,join(root,'editor-'+other,'assets'));
    try {assert.throws(() => files.path(other,randomUUID()),{status:403});} finally {rmSync(outside,{recursive:true,force:true});}
  } finally {store.close(); rmSync(root,{recursive:true,force:true});}
});

test('同模组图片导入并发复用文件，物品引用在保存与重新读取后一致',async()=>{
  const root=mkdtempSync(join(tmpdir(),'editor-image-')),store=openEditorStore(':memory:');
  try {
    const {pixel}=await import('../fixtures/generated-image.js');
    const {createApp}=await import('../../server-ts/app.js');
    const app=createApp(store,root),doc=store.create('配图接口','','地点'),mid=text(doc.id);
    const url='http://nacha.internal/api/modules/'+mid+'/images';
    const post=(name:string,data:Uint8Array)=>app.request(url,{method:'POST',headers:{host:'nacha.internal','x-file-name':name},body:new Uint8Array(data)});
    const responses=await Promise.all([post('first.png',pixel),post('second.png',pixel)]);
    const [f,g]=await Promise.all(responses.map(r=>r.json()));
    assert.equal(responses[0]!.status,200);assert.equal(f.id,g.id);assert.equal(store.files(mid).length,1);
    assert.equal((await post('bad.png',syntheticPdf())).status,422);assert.equal(store.files(mid).length,1);
    const asset=recordTemplate('assets',{file_id:f.id,name:f.name,mime:f.mime});
    doc.assets=[asset];const item=recordTemplate('entities',{kind:'item',item_image_asset:asset.id!});
    (doc.entities as typeof item[]).push(item);
    store.save(mid,doc);const first=store.load(mid);
    delete item.item_image_asset;store.save(mid,doc);assert.deepEqual(store.load(mid),first);
    item.item_image_asset=null;doc.assets=[];store.save(mid,doc);assert.equal(store.load(mid).assets instanceof Array,true);
  }finally{store.close();rmSync(root,{recursive:true,force:true});}
});
