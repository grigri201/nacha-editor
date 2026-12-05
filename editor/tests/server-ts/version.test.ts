import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openEditorStore} from '../../server-ts/local.js';
import {createApp} from '../../server-ts/app.js';
import {VERSION_HEADER} from '../../shared/build-version.js';

test('editor API exposes server build version on health, normal, and error responses', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'nacha-version-'));
  const store = openEditorStore(join(dir, 'editor.sqlite3'));
  t.after(() => {
    store.close();
    rmSync(dir, {recursive: true, force: true});
  });
  const version = '0.2.0+abc123def456';
  const app = createApp(store, join(dir, 'modules'), {version});

  const health = await app.fetch(new Request('http://nacha.internal/api/health'));
  assert.equal(health.status, 200);
  assert.equal(health.headers.get(VERSION_HEADER), version);
  const body = await health.json() as {app: string; version?: string};
  assert.equal(body.app, 'module-editor');
  assert.equal(body.version, version);

  const list = await app.fetch(new Request('http://nacha.internal/api/modules'));
  assert.equal(list.status, 200);
  assert.equal(list.headers.get(VERSION_HEADER), version);

  const methodNotAllowed = await app.fetch(new Request('http://nacha.internal/api/health', {method: 'POST'}));
  assert.equal(methodNotAllowed.status, 405);
  assert.equal(methodNotAllowed.headers.get(VERSION_HEADER), version);

  const invalid = await app.fetch(new Request('http://nacha.internal/api/modules/missing-module'));
  assert.equal(invalid.status, 404);
  assert.equal(invalid.headers.get(VERSION_HEADER), version);

  const notFound = await app.fetch(new Request('http://nacha.internal/api/does-not-exist'));
  assert.equal(notFound.status, 404);
  assert.equal(notFound.headers.get(VERSION_HEADER), version);
});
