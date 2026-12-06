import {createHash, randomUUID} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {lstat, mkdir, open, readdir, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {dirname, isAbsolute, join, normalize, resolve, sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {unzipSync} from 'fflate';
import {Invalid} from './document.js';

export type PreviewManifest = {
  version: string;
  file: string;
  bytes: number;
  sha256: string;
  sources: string[];
};

export type PreviewRuntimePhase = 'missing' | 'downloading' | 'verifying' | 'extracting' | 'ready' | 'error';

export type PreviewRuntimeStatus = {
  ready: boolean;
  available: boolean;
  phase: PreviewRuntimePhase;
  directory: string;
  totalBytes: number;
  downloadedBytes: number;
  percent: number | null;
  error?: string;
};

const REQUIRED_FILES = ['runtime.mjs', 'schema.sql', 'player/index.html'] as const;
const VERIFIED_FILE = '.verified.json';

export function readPreviewManifest(url: URL = new URL('./preview-manifest.json', import.meta.url)): PreviewManifest | null {
  try {
    if (!existsSync(url)) return null;
    const raw = JSON.parse(readFileSync(url, 'utf8')) as Partial<PreviewManifest>;
    if (
      typeof raw.version !== 'string' || !raw.version.trim() ||
      typeof raw.file !== 'string' || !raw.file.trim() ||
      typeof raw.bytes !== 'number' || !Number.isInteger(raw.bytes) || raw.bytes <= 0 ||
      typeof raw.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(raw.sha256) ||
      !Array.isArray(raw.sources) || raw.sources.length === 0 ||
      !raw.sources.every(item => typeof item === 'string' && /^https?:\/\//i.test(item))
    ) {
      return null;
    }
    return {
      version: raw.version.trim(),
      file: raw.file.trim(),
      bytes: raw.bytes,
      sha256: raw.sha256.toLowerCase(),
      sources: raw.sources,
    };
  } catch {
    return null;
  }
}

async function isRegularFile(path: string): Promise<boolean> {
  try {
    return (await lstat(path)).isFile();
  } catch {
    return false;
  }
}

function safeExtractPath(rootDir: string, entryName: string): string {
  if (!entryName || entryName.includes('\0') || entryName.includes(':')) {
    throw Error(`非法压缩包路径：${entryName}`);
  }
  const normalized = normalize(entryName.replaceAll('\\', '/'));
  if (isAbsolute(normalized) || normalized === '..' || normalized.startsWith('..' + sep) || normalized.startsWith('../')) {
    throw Error(`非法压缩包路径：${entryName}`);
  }
  const full = resolve(rootDir, normalized);
  const rootPrefix = resolve(rootDir) + sep;
  if (!full.startsWith(rootPrefix)) {
    throw Error(`非法压缩包路径：${entryName}`);
  }
  return full;
}

export class PreviewRuntimeCache {
  private installing?: Promise<void>;
  private phase: PreviewRuntimePhase = 'missing';
  private downloadedBytes = 0;
  private totalBytes = 0;
  private lastError?: string;

  constructor(
    readonly directory: string,
    private readonly manifest: PreviewManifest | null = readPreviewManifest(),
    private readonly fetchArchive: typeof fetch = fetch,
    private readonly options: {shutdown?: AbortSignal; bundledDir?: string; overrideUrl?: string} = {},
  ) {
    this.totalBytes = manifest?.bytes ?? 0;
  }

  private targetDir(manifest: PreviewManifest): string {
    return join(this.directory, manifest.sha256);
  }

  private async hasRequiredFiles(dir: string): Promise<boolean> {
    for (const rel of REQUIRED_FILES) {
      if (!(await isRegularFile(join(dir, rel)))) return false;
    }
    return true;
  }

  private async isInstalled(manifest: PreviewManifest): Promise<boolean> {
    const dir = this.targetDir(manifest);
    try {
      const verified = JSON.parse(await readFile(join(dir, VERIFIED_FILE), 'utf8')) as {sha256?: unknown};
      if (verified.sha256 !== manifest.sha256) return false;
      return await this.hasRequiredFiles(dir);
    } catch {
      return false;
    }
  }

  private async resolveBundledDir(): Promise<string | null> {
    const dir = this.options.bundledDir;
    if (!dir) return null;
    return (await this.hasRequiredFiles(dir)) ? dir : null;
  }

  private computePercent(downloaded: number, total: number): number | null {
    if (total <= 0) return null;
    return Math.max(0, Math.min(100, Math.floor((downloaded / total) * 100)));
  }

  async status(): Promise<PreviewRuntimeStatus> {
    if (this.installing) {
      return {
        ready: false,
        available: true,
        phase: this.phase,
        directory: this.directory,
        totalBytes: this.totalBytes,
        downloadedBytes: this.downloadedBytes,
        percent: this.phase === 'downloading' ? this.computePercent(this.downloadedBytes, this.totalBytes) : 100,
      };
    }
    if (!this.manifest) {
      const bundled = await this.resolveBundledDir();
      if (bundled) {
        return {
          ready: true,
          available: true,
          phase: 'ready',
          directory: bundled,
          totalBytes: 0,
          downloadedBytes: 0,
          percent: 100,
        };
      }
      return {
        ready: false,
        available: false,
        phase: 'missing',
        directory: this.directory,
        totalBytes: 0,
        downloadedBytes: 0,
        percent: null,
        error: '当前插件未配置试玩预览组件清单，请更新或重新构建 Nacha。',
      };
    }
    if (await this.isInstalled(this.manifest)) {
      this.phase = 'ready';
      this.downloadedBytes = this.manifest.bytes;
      this.totalBytes = this.manifest.bytes;
      delete this.lastError;
      return {
        ready: true,
        available: true,
        phase: 'ready',
        directory: this.directory,
        totalBytes: this.manifest.bytes,
        downloadedBytes: this.manifest.bytes,
        percent: 100,
      };
    }
    if (this.lastError) {
      return {
        ready: false,
        available: true,
        phase: 'error',
        directory: this.directory,
        totalBytes: this.manifest.bytes,
        downloadedBytes: this.downloadedBytes,
        percent: this.computePercent(this.downloadedBytes, this.manifest.bytes),
        error: this.lastError,
      };
    }
    return {
      ready: false,
      available: true,
      phase: 'missing',
      directory: this.directory,
      totalBytes: this.manifest.bytes,
      downloadedBytes: 0,
      percent: 0,
    };
  }

  async requireRuntimeUrl(): Promise<string> {
    if (this.manifest && (await this.isInstalled(this.manifest))) {
      return pathToFileURL(join(this.targetDir(this.manifest), 'runtime.mjs')).href;
    }
    const bundled = await this.resolveBundledDir();
    if (!this.manifest && bundled) {
      return pathToFileURL(join(bundled, 'runtime.mjs')).href;
    }
    throw new Invalid('/preview-runtime', '请先下载手机试玩预览组件，再启动预览。', 409);
  }

  async startInstall(): Promise<PreviewRuntimeStatus> {
    if (!this.manifest) {
      const bundled = await this.resolveBundledDir();
      if (bundled) return this.status();
      throw new Invalid('/preview-runtime', '当前插件未配置试玩预览组件清单，请更新或重新构建 Nacha。', 404);
    }
    if (await this.isInstalled(this.manifest)) {
      return this.status();
    }
    if (!this.installing) {
      const manifest = this.manifest;
      this.phase = 'downloading';
      this.downloadedBytes = 0;
      this.totalBytes = manifest.bytes;
      delete this.lastError;
      this.installing = this.downloadAndExtract(manifest)
        .catch(error => {
          this.phase = 'error';
          this.lastError = error instanceof Error ? error.message : String(error);
        })
        .finally(() => {
          delete this.installing;
        });
    }
    return this.status();
  }

  async waitForInstall(): Promise<PreviewRuntimeStatus> {
    if (this.installing) await this.installing;
    return this.status();
  }

  private candidateSources(manifest: PreviewManifest): string[] {
    const override = this.options.overrideUrl ?? process.env.NACHA_PREVIEW_URL;
    const sources: string[] = [];
    if (typeof override === 'string' && /^https?:\/\//i.test(override.trim())) {
      sources.push(override.trim());
    }
    for (const source of manifest.sources) {
      if (!sources.includes(source)) sources.push(source);
    }
    return sources;
  }

  private async downloadAndExtract(manifest: PreviewManifest): Promise<void> {
    await mkdir(this.directory, {recursive: true});
    const sources = this.candidateSources(manifest);
    let lastFailure = '无法下载预览组件';

    for (const source of sources) {
      if (this.options.shutdown?.aborted) throw Error('工作区已关闭');
      const stagingZip = join(this.directory, `.${manifest.file}.${randomUUID()}.part`);
      const stagingDir = join(this.directory, `.${manifest.sha256.slice(0, 12)}.${randomUUID()}.staging`);
      try {
        this.phase = 'downloading';
        this.downloadedBytes = 0;
        this.totalBytes = manifest.bytes;

        const timeout = AbortSignal.timeout(300_000);
        const signal = this.options.shutdown ? AbortSignal.any([this.options.shutdown, timeout]) : timeout;
        const response = await this.fetchArchive(source, {signal});
        if (!response.ok || !response.body) {
          throw Error(`下载源响应 ${response.status}`);
        }
        const contentLength = Number(response.headers.get('content-length'));
        if (Number.isInteger(contentLength) && contentLength > 0 && contentLength !== manifest.bytes) {
          throw Error('预览包大小与清单不符');
        }

        const hash = createHash('sha256');
        const handle = await open(stagingZip, 'wx', 0o600);
        try {
          for await (const chunk of response.body) {
            const bytes = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
            this.downloadedBytes += bytes.length;
            if (this.downloadedBytes > manifest.bytes) {
              throw Error('预览包大小超出清单预期');
            }
            hash.update(bytes);
            await handle.writeFile(bytes);
          }
        } finally {
          await handle.close();
        }

        this.phase = 'verifying';
        if (this.downloadedBytes !== manifest.bytes || hash.digest('hex') !== manifest.sha256) {
          throw Error('预览包完整性校验失败');
        }

        this.phase = 'extracting';
        const archiveBytes = new Uint8Array(await readFile(stagingZip));
        const extracted = unzipSync(archiveBytes);
        await mkdir(stagingDir, {recursive: true});
        for (const [entryName, content] of Object.entries(extracted)) {
          if (entryName.endsWith('/')) continue;
          const dest = safeExtractPath(stagingDir, entryName);
          await mkdir(dirname(dest), {recursive: true});
          await writeFile(dest, content);
        }

        if (!(await this.hasRequiredFiles(stagingDir))) {
          throw Error('预览包缺少必需的运行文件');
        }
        await writeFile(join(stagingDir, VERIFIED_FILE), JSON.stringify({version: manifest.version, sha256: manifest.sha256}) + '\n', 'utf8');

        const target = this.targetDir(manifest);
        await rm(target, {recursive: true, force: true});
        await rename(stagingDir, target);
        await rm(stagingZip, {force: true});
        await this.cleanupOldVersions(manifest.sha256);

        this.phase = 'ready';
        delete this.lastError;
        return;
      } catch (error) {
        await rm(stagingZip, {force: true}).catch(() => {});
        await rm(stagingDir, {recursive: true, force: true}).catch(() => {});
        if (this.options.shutdown?.aborted) throw Error('工作区已关闭');
        lastFailure = error instanceof Error ? error.message : String(error);
      }
    }

    throw Error(`下载试玩预览组件失败（${lastFailure}），请检查网络后重试。`);
  }

  private async cleanupOldVersions(keepSha256: string): Promise<void> {
    try {
      const entries = await readdir(this.directory, {withFileTypes: true});
      for (const entry of entries) {
        if (entry.name === keepSha256 || entry.name.startsWith('.')) continue;
        await rm(join(this.directory, entry.name), {recursive: true, force: true}).catch(() => {});
      }
    } catch {
      // Non-fatal cleanup error
    }
  }
}
