import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {zipSync} from 'fflate';
import {createApp} from '../../server-ts/app.js';
import {openEditorStore} from '../../server-ts/local.js';
import {PreviewRuntimeCache, type PreviewManifest} from '../../server-ts/preview-runtime-cache.js';

function makeArchive(files: Record<string, string>) {
  const encoded: Record<string, Uint8Array> = {};
  for (const [name, content] of Object.entries(files)) {
    encoded[name] = new TextEncoder().encode(content);
  }
  const bytes = Buffer.from(zipSync(encoded));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return {bytes, sha256};
}

test('PreviewRuntimeCache 按需下载、上报实时进度、校验 SHA-256、清理旧版并支持动态加载', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'nacha-preview-cache-'));
  t.after(() => rm(dir, {recursive: true, force: true}));

  // Simulate an older cached version that should be cleaned up after installing the new one
  await mkdir(join(dir, '0'.repeat(64)), {recursive: true});

  const archive = makeArchive({
    'runtime.mjs': 'export function lanAddresses(){return ["192.0.2.10"];}\nexport async function startPreview(){return {url:"http://192.0.2.10:17832/",async close(){}};}\n',
    'schema.sql': 'CREATE TABLE t (id INTEGER);',
    'player/index.html': '<!doctype html><html><head></head><body>ok</body></html>',
  });
  const manifest: PreviewManifest = {
    version: '0.2.0',
    file: 'nacha-preview-v0.2.0.zip',
    bytes: archive.bytes.length,
    sha256: archive.sha256,
    sources: ['https://example.invalid/nacha-preview-v0.2.0.zip'],
  };

  const mid = Math.floor(archive.bytes.length / 2);
  let releaseSecondChunk!: () => void;
  const secondChunkGate = new Promise<void>(resolve => { releaseSecondChunk = resolve; });
  let firstChunkDelivered!: () => void;
  const firstChunkReady = new Promise<void>(resolve => { firstChunkDelivered = resolve; });
  let fetchCalls = 0;

  const cache = new PreviewRuntimeCache(dir, manifest, async () => {
    fetchCalls++;
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(new Uint8Array(archive.bytes.subarray(0, mid)));
        firstChunkDelivered();
        await secondChunkGate;
        controller.enqueue(new Uint8Array(archive.bytes.subarray(mid)));
        controller.close();
      },
    });
    return new Response(stream, {
      status: 200,
      headers: {'content-length': String(archive.bytes.length)},
    });
  });

  const initial = await cache.status();
  assert.equal(initial.ready, false);
  assert.equal(initial.available, true);
  assert.equal(initial.phase, 'missing');
  assert.equal(initial.totalBytes, archive.bytes.length);
  await assert.rejects(() => cache.requireRuntimeUrl(), /下载手机试玩预览组件/);

  const started = await cache.startInstall();
  assert.equal(started.phase, 'downloading');
  // Concurrent install call should reuse the same download
  await cache.startInstall();
  await firstChunkReady;
  // Wait a microtask for stream consumer to observe chunk 1
  await new Promise(resolve => setTimeout(resolve, 15));

  const midStatus = await cache.status();
  assert.equal(midStatus.phase, 'downloading');
  assert.equal(midStatus.downloadedBytes, mid);
  assert.equal(midStatus.percent, Math.floor((mid / archive.bytes.length) * 100));

  releaseSecondChunk();
  const done = await cache.waitForInstall();
  assert.equal(fetchCalls, 1);
  assert.equal(done.ready, true);
  assert.equal(done.phase, 'ready');
  assert.equal(done.percent, 100);
  assert.equal(done.downloadedBytes, archive.bytes.length);

  // Old cached version directory cleaned up
  const entries = await readdir(dir);
  assert.deepEqual(entries, [manifest.sha256]);

  // Dynamic import works on extracted runtime
  const runtimeUrl = await cache.requireRuntimeUrl();
  const loaded = await import(runtimeUrl) as {lanAddresses: () => string[]};
  assert.deepEqual(loaded.lanAddresses(), ['192.0.2.10']);
});

test('PreviewRuntimeCache 拒绝篡改包与路径穿越，并通过 /api/preview-runtime 暴露状态', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'nacha-preview-bad-'));
  const store = openEditorStore(join(dir, 'editor.sqlite3'));
  t.after(() => {
    store.close();
    return rm(dir, {recursive: true, force: true});
  });

  const malicious = makeArchive({
    '../escape.txt': 'bad',
    'runtime.mjs': '',
    'schema.sql': '',
    'player/index.html': '',
  });
  const manifest: PreviewManifest = {
    version: '0.2.0',
    file: 'nacha-preview-v0.2.0.zip',
    bytes: malicious.bytes.length,
    sha256: malicious.sha256,
    sources: ['https://example.invalid/bad.zip'],
  };
  let mode: 'corrupt' | 'traversal' = 'corrupt';
  const cache = new PreviewRuntimeCache(join(dir, 'cache'), manifest, async () => {
    if (mode === 'corrupt') {
      const bad = Buffer.from(malicious.bytes);
      bad[0] = (bad[0] ?? 0) ^ 0xff;
      return new Response(bad, {status: 200});
    }
    return new Response(malicious.bytes, {status: 200});
  });

  const app = createApp(store, join(dir, 'modules'), {previewRuntime: cache});
  const doc = store.create('测试模组', '简介', '地点');

  const previewStatus = await app.fetch(new Request(`http://nacha.internal/api/modules/${String(doc.id)}/preview`));
  assert.equal(previewStatus.status, 200);
  const previewBody = await previewStatus.json() as {runtime?: {ready: boolean; phase: string}};
  assert.equal(previewBody.runtime?.ready, false);
  assert.equal(previewBody.runtime?.phase, 'missing');

  const post = await app.fetch(new Request('http://nacha.internal/api/preview-runtime', {method: 'POST'}));
  assert.equal(post.status, 202);
  const corruptDone = await cache.waitForInstall();
  assert.equal(corruptDone.phase, 'error');
  assert.match(corruptDone.error ?? '', /完整性校验失败/);

  mode = 'traversal';
  await cache.startInstall();
  const traversalDone = await cache.waitForInstall();
  assert.equal(traversalDone.phase, 'error');
  assert.match(traversalDone.error ?? '', /非法压缩包路径/);

  const statusRes = await app.fetch(new Request('http://nacha.internal/api/preview-runtime'));
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json() as {phase: string; error?: string};
  assert.equal(statusJson.phase, 'error');
  assert.match(statusJson.error ?? '', /非法压缩包路径/);
});
