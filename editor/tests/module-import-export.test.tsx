import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import React,{act} from 'react';
import {strToU8,zipSync} from 'fflate';
import {fixture} from './fixtures/workspace';
import {Context,type EditorContext} from '../src/context';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {url: 'http://nacha.internal'});
for (const key of [
  'window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement',
  'HTMLSelectElement', 'HTMLDialogElement', 'Event', 'MouseEvent', 'KeyboardEvent', 'navigator',
]) {
  Object.defineProperty(globalThis, key, {value: (dom.window as any)[key], configurable: true});
}
Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true, ResizeObserver: class { observe() {} disconnect() {} }});
dom.window.HTMLElement.prototype.setPointerCapture = function () {};
dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };

const {createRoot} = await import('react-dom/client');
const {ModuleExport} = await import('../src/module-export');
const {ModuleImport} = await import('../src/module-import');

const mount = document.getElementById('root')!;
const root = createRoot(mount);

async function render(node: React.ReactNode) {
  await act(async () => root.render(node));
}

function makeArchiveZip(overrides: Record<string, unknown> = {}) {
  const manifest = {
    archive_format: 'nacha-module',
    archive_version: 1,
    app_version: '0.2.1',
    format_version: 1,
    rule_id: 'rule-coc7',
    exported_at: '2026-12-11T09:30:00.000Z',
    source_module_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    title: '白雾庄园',
    summary: '庄园失踪案',
    document_sha256: '0'.repeat(64),
    files: [],
    ...overrides,
  };
  return zipSync({
    'manifest.json': strToU8(JSON.stringify(manifest)),
    'module.json': strToU8('{}'),
  });
}

test('ModuleExport 支持选择模组备份包并调用 /archive 接口保存 ZIP', async () => {
  const doc = fixture();
  const written: Blob[] = [];
  const pickerCalls: any[] = [];
  const fetchCalls: Array<{url: string; init?: RequestInit}> = [];
  const originalFetch = globalThis.fetch;

  (dom.window as any).showSaveFilePicker = async (opts: any) => {
    pickerCalls.push(opts);
    return {
      name: opts.suggestedName,
      createWritable: async () => ({
        write: async (blob: Blob) => { written.push(blob); },
        close: async () => {},
        abort: async () => {},
      }),
    };
  };

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    fetchCalls.push({url, init});
    if (url.includes('/pdf-fonts')) {
      return Response.json({ready: true, directory: '/tmp', missingBytes: 0});
    }
    if (url.endsWith(`/api/modules/${doc.id}/archive`)) {
      return new Response(new Uint8Array(makeArchiveZip()), {
        status: 200,
        headers: {'Content-Type': 'application/zip'},
      });
    }
    if (url.endsWith(`/api/modules/${doc.id}`)) {
      return Response.json({revision: 'rev-1'});
    }
    return new Response('{}', {status: 404});
  }) as typeof fetch;

  try {
    const ctx = {
      d: doc,
      files: [],
      catalog: {skills: []},
      issues: [],
    } as unknown as EditorContext;

    await render(
      <Context.Provider value={ctx}>
        <ModuleExport
          id={doc.id}
          prepare={async () => ({revision: 'rev-1', document: doc})}
          close={() => {}}
        />
      </Context.Provider>,
    );

    const select = mount.querySelector('select') as HTMLSelectElement;
    assert.ok(select);
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value')!.set!.call(select, 'archive');
      select.dispatchEvent(new dom.window.Event('change', {bubbles: true}));
    });

    assert.match(mount.textContent || '', /导入恢复为新模组/);

    const exportBtn = Array.from(mount.querySelectorAll('button')).find(b => b.textContent === '导出');
    assert.ok(exportBtn);
    await act(async () => { exportBtn.click(); });

    assert.equal(pickerCalls.length, 1);
    assert.match(pickerCalls[0].suggestedName, /_nacha_\d{8}\.zip$/);
    const archiveReq = fetchCalls.find(c => c.url.endsWith(`/api/modules/${doc.id}/archive`));
    assert.ok(archiveReq);
    assert.equal(archiveReq.init?.method, 'POST');
    assert.equal((archiveReq.init?.headers as Record<string, string>)['If-Match'], '"rev-1"');
    assert.equal(written.length, 1);
    assert.match(mount.textContent || '', /已保存/);
  } finally {
    globalThis.fetch = originalFetch;
    delete (dom.window as any).showSaveFilePicker;
    await render(null);
  }
});

test('ModuleImport 弹窗始终提醒将导入为全新模组，拦截非法包并提交合法备份包', async () => {
  const originalFetch = globalThis.fetch;
  const fetchCalls: Array<{url: string; init?: RequestInit}> = [];
  const receipts: any[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    fetchCalls.push({url: String(input), init});
    return Response.json(
      {id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', title: '白雾庄园（新）', revision: 'rev-new', issues: [], imported_files: 0},
      {status: 201},
    );
  }) as typeof fetch;

  try {
    await render(
      <ModuleImport
        modules={[{id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', title: '白雾庄园', summary: '', updated: Date.now()}]}
        close={() => {}}
        onImported={r => { receipts.push(r); }}
      />,
    );

    // Reminder is always shown inside the modal.
    assert.match(mount.textContent || '', /导入将创建全新的模组/);
    assert.match(mount.textContent || '', /不会覆盖或修改工作区中已有的模组/);

    const fileInput = mount.querySelector('input[type="file"]') as HTMLInputElement;
    assert.ok(fileInput);

    // 1. Selecting a non-Nacha Markdown ZIP fails pre-check without network call.
    const mdZip = zipSync({'模组.md': strToU8('# hello')});
    const fakeMdFile = {
      name: 'md.zip',
      size: mdZip.byteLength,
      arrayBuffer: async () => mdZip.buffer.slice(mdZip.byteOffset, mdZip.byteOffset + mdZip.byteLength),
    };
    await act(async () => {
      Object.defineProperty(fileInput, 'files', {value: [fakeMdFile], configurable: true});
      fileInput.dispatchEvent(new dom.window.Event('change', {bubbles: true}));
    });
    assert.match(mount.textContent || '', /不是 Nacha 模组备份包/);
    assert.equal(fetchCalls.length, 0);

    // 2. Selecting a valid archive ZIP displays preview + same-source warning and enables import.
    const validZip = makeArchiveZip();
    const fakeValidFile = {
      name: '白雾庄园_nacha_20261211.zip',
      size: validZip.byteLength,
      arrayBuffer: async () => validZip.buffer.slice(validZip.byteOffset, validZip.byteOffset + validZip.byteLength),
    };
    await act(async () => {
      Object.defineProperty(fileInput, 'files', {value: [fakeValidFile], configurable: true});
      fileInput.dispatchEvent(new dom.window.Event('change', {bubbles: true}));
    });
    assert.match(mount.textContent || '', /白雾庄园/);
    assert.match(mount.textContent || '', /已存在同源模组「白雾庄园」/);

    const titleInput = mount.querySelector('input:not([type="file"])') as HTMLInputElement;
    assert.ok(titleInput);
    assert.equal(titleInput.value, '白雾庄园');
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(titleInput, '白雾庄园（新）');
      titleInput.dispatchEvent(new dom.window.Event('input', {bubbles: true}));
    });

    const submitBtn = Array.from(mount.querySelectorAll('button')).find(b => b.textContent?.includes('导入为新模组'));
    assert.ok(submitBtn);
    await act(async () => { submitBtn.click(); });

    assert.equal(fetchCalls.length, 1);
    assert.match(fetchCalls[0]!.url, /\/api\/modules\/import\?title=/);
    assert.equal(fetchCalls[0]!.init?.method, 'POST');
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].id, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  } finally {
    globalThis.fetch = originalFetch;
    await render(null);
  }
});
