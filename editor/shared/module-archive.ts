import {strFromU8,unzipSync} from 'fflate';

export const ARCHIVE_FORMAT = 'nacha-module';
export const ARCHIVE_VERSION = 1;
export const ARCHIVE_MAX_BYTES = 512 * 1024 * 1024;
export const ARCHIVE_MAX_ENTRIES = 1000;
export const ARCHIVE_MAX_MANIFEST_BYTES = 4 * 1024 * 1024;
export const ARCHIVE_MAX_DOCUMENT_BYTES = 16 * 1024 * 1024;
export const ARCHIVE_MIME_EXTENSIONS: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
};

const SHA256_HEX = /^[0-9a-f]{64}$/;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export interface ArchiveFileEntry {
  id: string;
  path: string;
  name: string;
  mime: string;
  size: number;
  sha256: string;
}

export interface ArchiveManifest {
  archive_format: typeof ARCHIVE_FORMAT;
  archive_version: number;
  app_version: string | null;
  format_version: number;
  rule_id: string;
  exported_at: string;
  source_module_id: string;
  title: string;
  summary: string;
  document_sha256: string;
  files: ArchiveFileEntry[];
}

export function archiveName(title: string, date: Date): string {
  const day = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('');
  const safe = title.replace(/[<>:"/\\|?*\p{Cc}]/gu, ' ').trim().replace(/^[. ]+|[. ]+$/g, '') || '未命名';
  // Leave room for "_nacha_YYYYMMDD.zip" (19 bytes) within a 255-byte filename.
  const encoder = new TextEncoder();
  let stem = '';
  let bytes = 0;
  for (const char of safe) {
    bytes += encoder.encode(char).length;
    if (bytes > 236) break;
    stem += char;
  }
  return `${stem}_nacha_${day}`;
}

export function isZipSignature(data: Uint8Array): boolean {
  return data.length >= 4 && data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04;
}

export function isSafeZipEntryPath(name: string): boolean {
  if (!name || name.startsWith('/') || /[\0\\\r\n]/.test(name)) return false;
  const trimmed = name.endsWith('/') ? name.slice(0, -1) : name;
  if (!trimmed) return false;
  const parts = trimmed.split('/');
  return parts.every(part => part.length > 0 && part !== '.' && part !== '..');
}

export function isValidAssetArchivePath(path: string): boolean {
  if (!isSafeZipEntryPath(path) || path.endsWith('/')) return false;
  const parts = path.split('/');
  return parts.length === 2 && parts[0] === 'assets' && /^[a-zA-Z0-9._-]+$/.test(parts[1]!);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function parseArchiveManifest(raw: Uint8Array | string): ArchiveManifest {
  let parsed: unknown;
  try {
    const text = typeof raw === 'string' ? raw : new TextDecoder('utf-8', {fatal: true}).decode(raw);
    parsed = JSON.parse(text);
  } catch {
    throw new Error('备份包清单 manifest.json 无法解析');
  }
  if (!isPlainObject(parsed) || parsed.archive_format !== ARCHIVE_FORMAT) {
    throw new Error('该 ZIP 不是 Nacha 模组备份包（若为 Markdown 导出包，无法直接导入恢复）');
  }
  const version = parsed.archive_version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new Error('不支持的模组备份包版本');
  }
  if (version > ARCHIVE_VERSION) {
    throw new Error('该模组备份包版本高于当前 Nacha，请升级 Nacha 后再导入');
  }
  if (parsed.format_version !== 1 || parsed.rule_id !== 'rule-coc7') {
    throw new Error('该模组备份包的格式版本或规则体系不受当前版本支持');
  }
  if (typeof parsed.source_module_id !== 'string' || !UUID_V4.test(parsed.source_module_id)) {
    throw new Error('备份包中的源模组标识不合法');
  }
  if (typeof parsed.title !== 'string') {
    throw new Error('备份包缺少有效的模组名称');
  }
  if (parsed.summary !== undefined && typeof parsed.summary !== 'string') {
    throw new Error('备份包中的模组简介格式不合法');
  }
  if (typeof parsed.document_sha256 !== 'string' || !SHA256_HEX.test(parsed.document_sha256)) {
    throw new Error('备份包缺少有效的文档校验摘要');
  }
  if (!Array.isArray(parsed.files)) {
    throw new Error('备份包缺少有效的附件清单');
  }
  const files: ArchiveFileEntry[] = [];
  const seenIds = new Set<string>();
  const seenPaths = new Set<string>();
  for (const item of parsed.files) {
    if (!isPlainObject(item)) throw new Error('备份包附件清单条目格式不合法');
    const {id, path, name, mime, size, sha256} = item;
    if (typeof id !== 'string' || !UUID_V4.test(id) || seenIds.has(id)) {
      throw new Error('备份包附件标识不合法或重复');
    }
    if (typeof path !== 'string' || !isValidAssetArchivePath(path) || seenPaths.has(path)) {
      throw new Error('备份包附件路径不合法或重复');
    }
    if (typeof name !== 'string' || !name || [...name].length > 255 || /[/\\\0\r\n]/.test(name)) {
      throw new Error('备份包附件文件名不合法');
    }
    if (typeof mime !== 'string' || !Object.hasOwn(ARCHIVE_MIME_EXTENSIONS, mime)) {
      throw new Error('备份包包含不受支持的附件类型：' + String(mime));
    }
    if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0) {
      throw new Error('备份包附件大小元数据不合法');
    }
    if (typeof sha256 !== 'string' || !SHA256_HEX.test(sha256)) {
      throw new Error('备份包附件校验摘要不合法');
    }
    seenIds.add(id);
    seenPaths.add(path);
    files.push({id, path, name, mime, size, sha256});
  }
  return {
    archive_format: ARCHIVE_FORMAT,
    archive_version: version,
    app_version: typeof parsed.app_version === 'string' ? parsed.app_version : null,
    format_version: 1,
    rule_id: 'rule-coc7',
    exported_at: typeof parsed.exported_at === 'string' ? parsed.exported_at : '',
    source_module_id: parsed.source_module_id,
    title: parsed.title,
    summary: typeof parsed.summary === 'string' ? parsed.summary : '',
    document_sha256: parsed.document_sha256,
    files,
  };
}

export function inspectArchiveManifest(bytes: Uint8Array): ArchiveManifest {
  if (!isZipSignature(bytes)) {
    throw new Error('所选文件不是有效的 ZIP 压缩包');
  }
  let manifestOversized = false;
  let manifestFound = false;
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter(file) {
        if (file.name !== 'manifest.json') return false;
        manifestFound = true;
        if (file.originalSize > ARCHIVE_MAX_MANIFEST_BYTES) {
          manifestOversized = true;
          return false;
        }
        return true;
      },
    });
  } catch {
    throw new Error('ZIP 压缩包已损坏或无法读取');
  }
  if (manifestOversized) throw new Error('备份包清单过大，无法读取');
  if (!manifestFound || !entries['manifest.json']) {
    throw new Error('该 ZIP 不是 Nacha 模组备份包（若为 Markdown 导出包，无法直接导入恢复）');
  }
  return parseArchiveManifest(strFromU8(entries['manifest.json']));
}
