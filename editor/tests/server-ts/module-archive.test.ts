import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';
import {JsonFloat,encode} from '../../../packages/contracts/codec.js';
import {list,object,text} from '../../../packages/contracts/json-data.js';
import {openEditorStore} from '../../server-ts/local.js';
import {createApp} from '../../server-ts/app.js';
import {ManagedFiles} from '../../server-ts/files.js';
import {importModuleArchive} from '../../server-ts/module-archive.js';
import {revision} from '../../server-ts/store.js';
import {recordTemplate} from '../../server-ts/document-edits.js';
import {EditorBridge} from '../../server-ts/bridge.js';
import {editingTools} from '../../server-ts/editing-tools.js';
import {buildExport} from '../../src/export-bundle.js';
import {pixel} from '../fixtures/generated-image.js';
import {syntheticPdf} from '../fixtures/pdf.js';

async function* singleChunk(data: Uint8Array) {
  yield data;
}

test('模组 ZIP 备份支持完整导出与导入为全新模组，并重写内联图片、重建 PDF 索引且保留无损数值', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nacha-archive-'));
  const store = openEditorStore(':memory:');
  try {
    const app = createApp(store, root);
    const created = store.create('孤岛钟楼', '测试简介', '码头');
    const mid = text(created.id);

    // Upload a PNG image, a PDF, and an unreferenced orphan image.
    const uploadImg = await app.request(`http://nacha.internal/api/modules/${mid}/images`, {
      method: 'POST',
      headers: {host: 'nacha.internal', 'x-file-name': encodeURIComponent('钟楼.png')},
      body: pixel,
    });
    assert.equal(uploadImg.status, 200);
    const imgFile = await uploadImg.json();

    const pdfBytes = syntheticPdf();
    const uploadPdf = await app.request(`http://nacha.internal/api/modules/${mid}/files`, {
      method: 'POST',
      headers: {host: 'nacha.internal', 'x-file-name': encodeURIComponent('手记.pdf')},
      body: new Uint8Array(pdfBytes),
    });
    assert.equal(uploadPdf.status, 200);
    const pdfFile = await uploadPdf.json();

    const uploadOrphan = await app.request(`http://nacha.internal/api/modules/${mid}/images`, {
      method: 'POST',
      headers: {host: 'nacha.internal', 'x-file-name': encodeURIComponent('孤立图.png')},
      // Slightly different valid GIF so dedup does not collide with PNG.
      body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
    });
    assert.equal(uploadOrphan.status, 200);
    const orphanFile = await uploadOrphan.json();

    // Mutate document with linked assets, inline markdown image, PDF source, lossless BigInt/JsonFloat, and soft issue.
    const doc = store.load(mid);
    const location = list(doc.entities).map(object)[0]!;
    const imgAsset = recordTemplate('assets', {
      file_id: imgFile.id,
      name: imgFile.name,
      mime: imgFile.mime,
      size: imgFile.size,
      status: imgFile.status,
    });
    const pdfAsset = recordTemplate('assets', {
      file_id: pdfFile.id,
      name: pdfFile.name,
      mime: pdfFile.mime,
      size: pdfFile.size,
      status: pdfFile.status,
    });
    const actor = recordTemplate('entities', {
      kind: 'actor',
      name: '守塔人',
      portrait_asset: imgAsset.id!,
      editor_positions: {overview: {x: new JsonFloat(12.5), y: new JsonFloat(24)}},
    });
    location.scene_image_asset = imgAsset.id!;
    const ending = recordTemplate('endings', {
      name: '风暴降临',
      priority: 9007199254740993n,
      body: '雾气吞没了海岸。',
    });
    const source = recordTemplate('sources', {
      target: location.id!,
      asset: pdfAsset.id!,
      page: 1,
      paragraph: '第一段',
    });
    doc.opening = `序幕正文\n\n![钟楼](/api/modules/${mid}/files/${imgFile.id})`;
    doc.assets = [imgAsset, pdfAsset];
    doc.entities = [location, actor];
    doc.endings = [ending];
    doc.sources = [source];

    const saved = store.save(mid, doc, revision(store.load(mid)));
    assert.ok(saved.issues.length > 0, '预期保留半成品草稿的待完善提示');

    // Export checks: missing If-Match -> 428, stale If-Match -> 409, valid -> 200.
    const noMatch = await app.request(`http://nacha.internal/api/modules/${mid}/archive`, {
      method: 'POST',
      headers: {host: 'nacha.internal'},
    });
    assert.equal(noMatch.status, 428);

    const stale = await app.request(`http://nacha.internal/api/modules/${mid}/archive`, {
      method: 'POST',
      headers: {host: 'nacha.internal', 'if-match': '"stale"'},
    });
    assert.equal(stale.status, 409);

    const exported = await app.request(`http://nacha.internal/api/modules/${mid}/archive`, {
      method: 'POST',
      headers: {host: 'nacha.internal', 'if-match': `"${saved.revision}"`},
    });
    assert.equal(exported.status, 200);
    assert.equal(exported.headers.get('content-type'), 'application/zip');
    assert.match(exported.headers.get('content-disposition') ?? '', /_nacha_\d{8}\.zip/);

    const zipBytes = new Uint8Array(await exported.arrayBuffer());
    const unpacked = unzipSync(zipBytes);
    assert.ok(unpacked['manifest.json']);
    assert.ok(unpacked['module.json']);
    assert.ok(unpacked[`assets/${imgFile.id}.png`]);
    assert.ok(unpacked[`assets/${pdfFile.id}.pdf`]);
    assert.equal(unpacked[`assets/${orphanFile.id}.gif`], undefined, '不应打包未被引用的孤立附件');

    const manifest = JSON.parse(strFromU8(unpacked['manifest.json']!));
    assert.equal(manifest.archive_format, 'nacha-module');
    assert.equal(manifest.archive_version, 1);
    assert.equal(manifest.source_module_id, mid);
    assert.equal(manifest.files.length, 2);

    // Import back as a brand-new module with custom title.
    const importedRes = await app.request(
      'http://nacha.internal/api/modules/import?title=' + encodeURIComponent('孤岛钟楼（恢复）'),
      {
        method: 'POST',
        headers: {host: 'nacha.internal', 'content-type': 'application/zip'},
        body: zipBytes,
      },
    );
    assert.equal(importedRes.status, 201);
    const imported = await importedRes.json();
    assert.notEqual(imported.id, mid);
    assert.equal(imported.title, '孤岛钟楼（恢复）');
    assert.equal(imported.imported_files, 2);
    assert.ok(imported.issues.length > 0);

    // Verify restored document, URL rewrite, lossless numbers, binary files, and PDF search.
    const restoredDoc = store.load(imported.id);
    assert.equal(restoredDoc.title, '孤岛钟楼（恢复）');
    assert.equal(restoredDoc.opening, `序幕正文\n\n![钟楼](/api/modules/${imported.id}/files/${imgFile.id})`);
    const restoredEnding = list(restoredDoc.endings).map(object)[0]!;
    assert.equal(restoredEnding.priority, 9007199254740993n);
    const restoredActor = list(restoredDoc.entities).map(object).find(e => e.kind === 'actor')!;
    const pos = object(object(restoredActor.editor_positions).overview);
    assert.ok(pos.y instanceof JsonFloat && pos.y.value === 24);

    const imgRes = await app.request(`http://nacha.internal/api/modules/${imported.id}/files/${imgFile.id}`, {
      headers: {host: 'nacha.internal'},
    });
    assert.equal(imgRes.status, 200);
    assert.deepEqual(Buffer.from(await imgRes.arrayBuffer()), pixel);

    const pdfPageRes = await app.request(
      `http://nacha.internal/api/modules/${imported.id}/files/${pdfFile.id}/page?page=1`,
      {headers: {host: 'nacha.internal'}},
    );
    assert.equal(pdfPageRes.status, 200);
    const pdfPage = await pdfPageRes.json();
    assert.match(pdfPage.text, /Synthetic PDF text/);

    const searchRes = await app.request(
      `http://nacha.internal/api/modules/${imported.id}/search?q=Synthetic`,
      {headers: {host: 'nacha.internal'}},
    );
    assert.equal(searchRes.status, 200);
    const searchHits = await searchRes.json();
    assert.ok(Array.isArray(searchHits) && searchHits.length > 0);

    // Delete original module and verify imported module remains intact.
    const delOrig = await app.request(`http://nacha.internal/api/modules/${mid}`, {
      method: 'DELETE',
      headers: {host: 'nacha.internal'},
    });
    assert.equal(delOrig.status, 200);

    const imgAfterDel = await app.request(`http://nacha.internal/api/modules/${imported.id}/files/${imgFile.id}`, {
      headers: {host: 'nacha.internal'},
    });
    assert.equal(imgAfterDel.status, 200);
    assert.deepEqual(Buffer.from(await imgAfterDel.arrayBuffer()), pixel);
  } finally {
    store.close();
    await rm(root, {recursive: true, force: true});
  }
});

test('导入接口拦截非法 ZIP、Markdown 导出包、路径穿越、校验篡改与解压炸弹且不留脏数据', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nacha-archive-sec-'));
  const store = openEditorStore(':memory:');
  try {
    const app = createApp(store, root);
    const created = store.create('安全测试', '', '大厅');
    const mid = text(created.id);
    const rev = revision(store.load(mid));

    // Export a valid baseline archive first.
    const validRes = await app.request(`http://nacha.internal/api/modules/${mid}/archive`, {
      method: 'POST',
      headers: {host: 'nacha.internal', 'if-match': `"${rev}"`},
    });
    assert.equal(validRes.status, 200);
    const validZip = new Uint8Array(await validRes.arrayBuffer());
    const validEntries = unzipSync(validZip);
    const validManifest = JSON.parse(strFromU8(validEntries['manifest.json']!));

    const postImport = (body: Uint8Array) =>
      app.request('http://nacha.internal/api/modules/import', {
        method: 'POST',
        headers: {host: 'nacha.internal', 'content-type': 'application/zip'},
        body: new Uint8Array(body),
      });

    // 1. Not a ZIP
    const notZip = await postImport(strToU8('plain text'));
    assert.equal(notZip.status, 422);

    // 2. Markdown export ZIP (not a module archive)
    const mdBlob = await buildExport(store.load(mid), [], [], 'markdown', 'whole', async () => {
      throw Error('unexpected');
    });
    const mdRes = await postImport(new Uint8Array(await mdBlob.arrayBuffer()));
    assert.equal(mdRes.status, 422);
    assert.match((await mdRes.json()).message, /不是 Nacha 模组备份包/);

    // 3. Future archive version
    const futureZip = zipSync({
      'manifest.json': strToU8(JSON.stringify({...validManifest, archive_version: 99})),
      'module.json': validEntries['module.json']!,
    });
    const futureRes = await postImport(futureZip);
    assert.equal(futureRes.status, 422);
    assert.match((await futureRes.json()).message, /升级 Nacha/);

    // 4. Zip Slip path traversal
    const slipZip = zipSync({
      '../evil.txt': strToU8('pwned'),
      'manifest.json': validEntries['manifest.json']!,
      'module.json': validEntries['module.json']!,
    });
    const slipRes = await postImport(slipZip);
    assert.equal(slipRes.status, 422);
    assert.match((await slipRes.json()).message, /不安全的文件路径/);

    // 5. Tampered module.json (document_sha256 mismatch)
    const tamperedDocZip = zipSync({
      'manifest.json': validEntries['manifest.json']!,
      'module.json': strToU8(encode({...store.load(mid), title: '被篡改'}, false)),
    });
    const tamperedDocRes = await postImport(tamperedDocZip);
    assert.equal(tamperedDocRes.status, 422);
    assert.match((await tamperedDocRes.json()).message, /文档校验失败/);

    // 6. Spoofed MIME / missing file / invalid document references roll back cleanly
    const fakeFid = '11111111-1111-4111-8111-111111111111';
    const spoofBytes = strToU8('not a real png');
    const {sha256} = await import('../../../packages/contracts/crypto.js');
    const spoofManifest = {
      ...validManifest,
      files: [{
        id: fakeFid,
        path: `assets/${fakeFid}.png`,
        name: 'fake.png',
        mime: 'image/png',
        size: spoofBytes.byteLength,
        sha256: sha256(spoofBytes),
      }],
    };
    const spoofZip = zipSync({
      'manifest.json': strToU8(JSON.stringify(spoofManifest)),
      'module.json': validEntries['module.json']!,
      [`assets/${fakeFid}.png`]: spoofBytes,
    });
    const spoofRes = await postImport(spoofZip);
    assert.equal(spoofRes.status, 422);
    assert.match((await spoofRes.json()).message, /类型不符/);

    // 7. Invalid document (broken reference) fails in Store transaction and cleans up disk directory.
    const badDoc = store.load(mid);
    badDoc.start = {location: '22222222-2222-4222-8222-222222222222', time: {day: 1, minute_of_day: 480}};
    const badDocBytes = strToU8(encode(badDoc, false));
    const badDocZip = zipSync({
      'manifest.json': strToU8(JSON.stringify({
        ...validManifest,
        document_sha256: sha256(badDocBytes),
        files: [{
          id: fakeFid,
          path: `assets/${fakeFid}.png`,
          name: 'ok.png',
          mime: 'image/png',
          size: pixel.byteLength,
          sha256: sha256(pixel),
        }],
      })),
      'module.json': badDocBytes,
      [`assets/${fakeFid}.png`]: [new Uint8Array(pixel), {level: 0}],
    });
    const badDocRes = await postImport(badDocZip);
    assert.equal(badDocRes.status, 422);

    // 8. Zip bomb / decompressed size limit enforcement
    const files = new ManagedFiles(store, root);
    const hugeRepeating = new Uint8Array(256 * 1024).fill(65); // Compresses to < 1 KiB
    const bombZip = zipSync({
      'manifest.json': validEntries['manifest.json']!,
      'module.json': hugeRepeating,
    });
    assert.ok(bombZip.byteLength < 8 * 1024);
    await assert.rejects(
      () => importModuleArchive(store, files, singleChunk(bombZip), {maxArchiveBytes: 32 * 1024}),
      (err: any) => err?.status === 413 && /超过/.test(err?.message ?? ''),
    );

    // Confirm no extra modules or leftover directories exist.
    assert.equal(store.listing().length, 1);
    const dirs = await readdir(root);
    assert.deepEqual(dirs, [], '所有失败导入都不应遗留磁盘目录');
  } finally {
    store.close();
    await rm(root, {recursive: true, force: true});
  }
});

test('AI 与 MCP 工具暂不暴露模组 ZIP 导入导出工具', () => {
  const bridge = new EditorBridge('http://nacha.internal', async () => new Response('{}'));
  const names = [...editingTools(bridge).entries.keys()];
  assert.ok(!names.some(name => /archive|import_module/i.test(name)));
});
