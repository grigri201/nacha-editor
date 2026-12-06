// Build the standalone desktop preview zip and write its manifest for on-demand download.
import {createHash} from 'node:crypto';
import {build as bundle} from 'esbuild';
import {zipSync} from 'fflate';
import {build as viteBuild} from 'vite';
import {copyFile, mkdir, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {join, relative, resolve} from 'node:path';

const solo = resolve(process.env.SOLO_TRPG_SOURCE || '../solo-trpg');
const ui = join(solo, 'apps/web-ui');
const preview = resolve('preview');
const staging = resolve('.build/preview-staging');
const hostDir = resolve('plugin/host');
const legacyEmbeddedPreview = join(hostDir, 'preview');
const artifactsDir = resolve('artifacts');
const pluginPkg = JSON.parse(await readFile(resolve('plugin/package.json'), 'utf8'));
const version = typeof pluginPkg.version === 'string' && pluginPkg.version.trim() ? pluginPkg.version.trim() : '0.0.0';
const fileName = `nacha-preview-v${version}.zip`;
const releaseBaseUrl = (process.env.NACHA_PREVIEW_BASE_URL || `https://github.com/grigri201/nacha-editor/releases/download/v${version}`).replace(/\/+$/, '');

await rm(staging, {recursive: true, force: true});
await mkdir(staging, {recursive: true});

await viteBuild({
  root: ui,
  base: '/',
  configFile: join(ui, 'vite.config.ts'),
  resolve: {
    alias: [
      {find: '/src/main.tsx', replacement: join(preview, 'player/main.tsx')},
      {find: 'solo-source', replacement: solo},
    ],
    dedupe: ['react', 'react-dom'],
  },
  build: {outDir: join(staging, 'player'), emptyOutDir: true, sourcemap: false, reportCompressedSize: false},
  logLevel: 'warn',
});

await bundle({
  entryPoints: [join(preview, 'server/preview-server.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node24',
  outfile: join(staging, 'runtime.mjs'),
  alias: {'solo-source': solo},
  plugins: [{
    name: 'editor-draft-runtime',
    setup(build) {
      build.onResolve({filter: /^#module-runtimes$/}, () => ({path: 'generic', namespace: 'preview'}));
      build.onLoad({filter: /.*/, namespace: 'preview'}, () => ({contents: 'export const runtimes = new Map()'}));
    },
  }],
});

await copyFile(join(solo, 'db/schema.sql'), join(staging, 'schema.sql'));

async function collectFiles(rootDir, currentDir = rootDir, entries = {}) {
  const names = (await readdir(currentDir, {withFileTypes: true})).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of names) {
    const fullPath = join(currentDir, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(rootDir, fullPath, entries);
    } else if (entry.isFile()) {
      const rel = relative(rootDir, fullPath).split('\\').join('/');
      entries[rel] = new Uint8Array(await readFile(fullPath));
    }
  }
  return entries;
}

const files = await collectFiles(staging);
const archive = Buffer.from(zipSync(files, {level: 9}));
const sha256 = createHash('sha256').update(archive).digest('hex');

await mkdir(artifactsDir, {recursive: true});
await mkdir(hostDir, {recursive: true});
const archivePath = join(artifactsDir, fileName);
await writeFile(archivePath, archive);

const manifest = {
  version,
  file: fileName,
  bytes: archive.length,
  sha256,
  sources: [`${releaseBaseUrl}/${fileName}`],
};
await writeFile(join(hostDir, 'preview-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

// Ensure the large preview bundle is never embedded inside the plugin package.
await rm(legacyEmbeddedPreview, {recursive: true, force: true});
await rm(staging, {recursive: true, force: true});

console.log(`Nacha preview bundle: ${archivePath} (${(archive.length / 1024 / 1024).toFixed(2)} MB, sha256=${sha256.slice(0, 12)})`);
