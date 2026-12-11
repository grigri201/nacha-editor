import {readFile} from 'node:fs/promises';
import {Unzip,UnzipInflate,UnzipPassThrough,strFromU8,strToU8,zipSync,type Zippable} from 'fflate';
import {sha256} from '../../packages/contracts/crypto.js';
import {decode,encode,type JsonValue} from '../../packages/contracts/codec.js';
import {isObject} from '../../packages/contracts/contracts.js';
import {list,object,text,type JsonObject} from '../../packages/contracts/json-data.js';
import {ACTION_MINUTES} from '../shared/action-timing.js';
import {
  ARCHIVE_FORMAT,
  ARCHIVE_MAX_BYTES,
  ARCHIVE_MAX_DOCUMENT_BYTES,
  ARCHIVE_MAX_ENTRIES,
  ARCHIVE_MAX_MANIFEST_BYTES,
  ARCHIVE_MIME_EXTENSIONS,
  ARCHIVE_VERSION,
  archiveName,
  isSafeZipEntryPath,
  isValidAssetArchivePath,
  isZipSignature,
  parseArchiveManifest,
  type ArchiveFileEntry,
  type ArchiveManifest,
} from '../shared/module-archive.js';
import {Invalid,compatibleDocument,uid} from './document.js';
import {detectMime,type ManagedFiles} from './files.js';
import {revision,type ImportedFileRecord,type Issue,type Store} from './store.js';

export interface ExportArchiveResult {
  bytes: Uint8Array;
  filename: string;
  revision: string;
}

export interface ImportArchiveResult {
  id: string;
  title: string;
  revision: string;
  issues: Issue[];
  imported_files: number;
}

export async function exportModuleArchive(
  store: Store,
  files: ManagedFiles,
  mid: string,
  options: {expectedRevision?: string; appVersion?: string | null; now?: Date} = {},
): Promise<ExportArchiveResult> {
  const doc = store.load(mid);
  const currentRevision = revision(doc);
  if (options.expectedRevision !== undefined && options.expectedRevision !== currentRevision) {
    throw new Invalid('/revision', '模组已更新，请刷新后重新导出', 409);
  }

  const seenFileIds = new Set<string>();
  const manifestFiles: ArchiveFileEntry[] = [];
  const entries: Zippable = Object.create(null);

  for (const asset of list(doc.assets).map(object)) {
    const fid = text(asset.file_id);
    if (seenFileIds.has(fid)) continue;
    seenFileIds.add(fid);

    const meta = store.fileMetadata(mid, fid);
    if (!meta) throw new Invalid('/assets', '模组附件元数据缺失，无法完整导出：' + text(asset.name ?? fid), 404);
    const disk = files.file(mid, fid);
    const ext = ARCHIVE_MIME_EXTENSIONS[disk.mime];
    if (!ext) throw new Invalid('/assets', '模组包含不受支持的附件类型：' + disk.mime);

    const data = new Uint8Array(await readFile(disk.path));
    const actualMime = detectMime(data);
    if (actualMime !== disk.mime) {
      throw new Invalid('/assets', '模组附件内容与类型不匹配，无法完整导出：' + disk.name);
    }

    const path = `assets/${fid}.${ext}`;
    manifestFiles.push({
      id: fid,
      path,
      name: disk.name,
      mime: disk.mime,
      size: data.byteLength,
      sha256: sha256(data),
    });
    entries[path] = [data, {level: 0}];
  }

  // Re-verify revision after reading assets so concurrent edits cannot produce a torn archive.
  if (revision(store.load(mid)) !== currentRevision) {
    throw new Invalid('/revision', '模组已更新，请刷新后重新导出', 409);
  }

  const docBytes = strToU8(encode(doc, false));
  const now = options.now ?? new Date();
  const manifest: ArchiveManifest = {
    archive_format: ARCHIVE_FORMAT,
    archive_version: ARCHIVE_VERSION,
    app_version: options.appVersion ?? null,
    format_version: 1,
    rule_id: 'rule-coc7',
    exported_at: now.toISOString(),
    source_module_id: mid,
    title: text(doc.title),
    summary: typeof doc.summary === 'string' ? doc.summary : '',
    document_sha256: sha256(docBytes),
    files: manifestFiles,
  };

  entries['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  entries['module.json'] = docBytes;
  entries['assets/'] = new Uint8Array();

  return {
    bytes: zipSync(entries),
    filename: archiveName(text(doc.title), now) + '.zip',
    revision: currentRevision,
  };
}

function safeUnzipArchive(
  data: Uint8Array,
  maxUncompressedBytes: number,
  maxFileBytes: number,
): Map<string, Uint8Array> {
  if (!isZipSignature(data)) {
    throw new Invalid('/archive', '上传的文件不是有效的 ZIP 压缩包');
  }

  const extracted = new Map<string, Uint8Array>();
  const seenNames = new Set<string>();
  const incomplete = new Set<string>();
  let entryCount = 0;
  let totalUncompressed = 0;
  let failure: Error | null = null;

  const fail = (error: Error) => {
    if (!failure) failure = error;
    throw error;
  };

  const unzipper = new Unzip(file => {
    if (failure) return;
    entryCount += 1;
    if (entryCount > ARCHIVE_MAX_ENTRIES) {
      fail(new Invalid('/archive', '压缩包内文件数量超过上限'));
    }
    if (!isSafeZipEntryPath(file.name)) {
      fail(new Invalid('/archive', '压缩包包含不安全的文件路径：' + file.name));
    }
    if (seenNames.has(file.name)) {
      fail(new Invalid('/archive', '压缩包包含重复的文件条目：' + file.name));
    }
    seenNames.add(file.name);

    if (file.name.endsWith('/')) return;

    let entryLimit = 0;
    if (file.name === 'manifest.json') entryLimit = ARCHIVE_MAX_MANIFEST_BYTES;
    else if (file.name === 'module.json') entryLimit = ARCHIVE_MAX_DOCUMENT_BYTES;
    else if (isValidAssetArchivePath(file.name)) entryLimit = maxFileBytes;
    else return; // Ignore unrelated safe paths so missing manifest reports a clear message.

    if (file.compression !== 0 && file.compression !== 8) {
      fail(new Invalid('/archive', '压缩包使用了不受支持的压缩算法'));
    }
    if (file.originalSize !== undefined && file.originalSize > entryLimit) {
      fail(new Invalid('/archive', `压缩包内文件 ${file.name} 超过允许的大小上限`, 413));
    }

    const pieces: Uint8Array[] = [];
    let entryBytes = 0;
    incomplete.add(file.name);

    file.ondata = (err, chunk, final) => {
      if (failure) return;
      if (err) fail(new Invalid('/archive', 'ZIP 压缩包已损坏或解压失败'));
      if (chunk && chunk.byteLength > 0) {
        entryBytes += chunk.byteLength;
        totalUncompressed += chunk.byteLength;
        if (entryBytes > entryLimit) {
          fail(new Invalid('/archive', `压缩包内文件 ${file.name} 解压后超过大小上限`, 413));
        }
        if (totalUncompressed > maxUncompressedBytes) {
          fail(new Invalid('/archive', '压缩包解压后总大小超过允许上限', 413));
        }
        pieces.push(chunk.slice());
      }
      if (final) {
        incomplete.delete(file.name);
        extracted.set(file.name, Buffer.concat(pieces));
      }
    };
    file.start();
  });

  unzipper.register(UnzipPassThrough);
  unzipper.register(UnzipInflate);

  try {
    unzipper.push(data, true);
  } catch (error) {
    if (failure) throw failure;
    if (error instanceof Invalid) throw error;
    throw new Invalid('/archive', 'ZIP 压缩包已损坏或无法解析');
  }

  if (failure) throw failure;
  if (incomplete.size > 0) {
    throw new Invalid('/archive', 'ZIP 压缩包内容不完整，可能已被截断');
  }

  return extracted;
}

const MODULE_FILE_URL = /\/api\/modules\/([a-f0-9-]+)\/files\/([a-f0-9-]+)/g;

function rewriteModuleFileUrls(
  value: JsonValue,
  oldMid: string,
  newMid: string,
  validFileIds: ReadonlySet<string>,
  path = '',
): JsonValue {
  if (path === '/rule_catalog') return value;
  if (typeof value === 'string') {
    if (!value.includes('/api/modules/' + oldMid + '/files/')) return value;
    return value.replace(MODULE_FILE_URL, (full, mid: string, fid: string) =>
      mid === oldMid && validFileIds.has(fid) ? `/api/modules/${newMid}/files/${fid}` : full,
    );
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      value[i] = rewriteModuleFileUrls(value[i]!, oldMid, newMid, validFileIds, `${path}/${i}`);
    }
    return value;
  }
  if (isObject(value)) {
    for (const key of Object.keys(value)) {
      value[key] = rewriteModuleFileUrls(value[key]!, oldMid, newMid, validFileIds, `${path}/${key}`);
    }
  }
  return value;
}

export async function importModuleArchive(
  store: Store,
  files: ManagedFiles,
  chunks: AsyncIterable<Uint8Array>,
  options: {title?: string; maxArchiveBytes?: number} = {},
): Promise<ImportArchiveResult> {
  const maxArchiveBytes = options.maxArchiveBytes ?? ARCHIVE_MAX_BYTES;
  const pieces: Uint8Array[] = [];
  let compressedSize = 0;
  for await (const chunk of chunks) {
    compressedSize += chunk.byteLength;
    if (compressedSize > maxArchiveBytes) {
      throw new Invalid('/archive', '导入文件超过压缩包大小上限', 413);
    }
    pieces.push(chunk.slice());
  }
  const rawZip = Buffer.concat(pieces);

  const entries = safeUnzipArchive(rawZip, maxArchiveBytes, files.maxUpload);

  const manifestBytes = entries.get('manifest.json');
  if (!manifestBytes) {
    throw new Invalid('/archive', '该 ZIP 不是 Nacha 模组备份包（若为 Markdown 导出包，无法直接导入恢复）');
  }
  let manifest: ArchiveManifest;
  try {
    manifest = parseArchiveManifest(strFromU8(manifestBytes));
  } catch (error) {
    throw new Invalid('/archive', error instanceof Error ? error.message : '备份包清单不合法');
  }

  const docBytes = entries.get('module.json');
  if (!docBytes) {
    throw new Invalid('/archive', '备份包缺少 module.json 文档数据');
  }
  if (sha256(docBytes) !== manifest.document_sha256) {
    throw new Invalid('/archive', '备份包文档校验失败，文件可能已损坏或被修改');
  }

  let parsedDoc: JsonValue;
  try {
    parsedDoc = decode(new TextDecoder('utf-8', {fatal: true}).decode(docBytes));
  } catch {
    throw new Invalid('/archive', '备份包中的 module.json 无法解析');
  }
  if (!isObject(parsedDoc)) {
    throw new Invalid('/archive', '备份包中的模组文档必须是对象');
  }
  const oldMid = parsedDoc.id;
  if (typeof oldMid !== 'string' || oldMid !== manifest.source_module_id) {
    throw new Invalid('/archive', '备份包清单与文档的模组标识不一致');
  }

  const stagedFiles: Array<{record: ImportedFileRecord; bytes: Uint8Array}> = [];
  const validFileIds = new Set<string>();

  for (const entry of manifest.files) {
    const assetBytes = entries.get(entry.path);
    if (!assetBytes) {
      throw new Invalid('/archive', `备份包缺少附件文件：${entry.name}`);
    }
    if (assetBytes.byteLength !== entry.size || assetBytes.byteLength > files.maxUpload) {
      throw new Invalid('/archive', `备份包附件大小校验失败：${entry.name}`);
    }
    if (sha256(assetBytes) !== entry.sha256) {
      throw new Invalid('/archive', `备份包附件完整性校验失败：${entry.name}`);
    }
    const actualMime = detectMime(assetBytes);
    if (!actualMime || actualMime !== entry.mime) {
      throw new Invalid('/archive', `备份包附件内容与声明类型不符：${entry.name}`);
    }

    let pages: string[] = [];
    let status = 'image';
    if (actualMime === 'application/pdf') {
      const extracted = await files.extractPdfPages(assetBytes);
      pages = extracted.pages;
      status = extracted.status;
    }

    validFileIds.add(entry.id);
    stagedFiles.push({
      bytes: assetBytes,
      record: {
        id: entry.id,
        name: entry.name,
        mime: actualMime,
        size: assetBytes.byteLength,
        sha256: entry.sha256,
        pages,
        status,
      },
    });
  }

  const doc = compatibleDocument(parsedDoc);
  for (const cue of list(doc.storyboard_cues ?? []).map(object)) {
    if (
      cue.kind === 'action' &&
      typeof cue.duration_minutes === 'number' &&
      Number.isInteger(cue.duration_minutes) &&
      cue.duration_minutes >= 0 &&
      cue.duration_minutes < ACTION_MINUTES
    ) {
      cue.duration_minutes = ACTION_MINUTES;
    }
  }

  if (options.title !== undefined) {
    const trimmed = options.title.trim();
    if (!trimmed) throw new Invalid('/title', '请填写模组名称');
    if ([...trimmed].length > 8000) throw new Invalid('/title', '模组名称不能超过 8000 字符');
    doc.title = trimmed;
  }

  const newMid = uid();
  doc.id = newMid;
  rewriteModuleFileUrls(doc, oldMid, newMid, validFileIds);

  try {
    for (const file of stagedFiles) {
      files.writeImportedFile(newMid, file.record.id, file.bytes);
    }
    const saved = store.importModule(doc, stagedFiles.map(f => f.record));
    return {
      id: saved.id,
      title: saved.title,
      revision: saved.revision,
      issues: saved.issues,
      imported_files: stagedFiles.length,
    };
  } catch (error) {
    files.removeModule(newMid);
    throw error;
  }
}
