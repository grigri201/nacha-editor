import {useMemo,useRef,useState,type DragEvent} from 'react';
import {FileZip,Info,UploadSimple,WarningCircle} from '@phosphor-icons/react';
import {ARCHIVE_MAX_BYTES,inspectArchiveManifest,type ArchiveManifest} from '../shared/module-archive';
import {editorResource} from './api';
import {Button,Field,Input,Modal} from './controls';
import type {ModuleListItem} from './module-home';
import {inspectResponseVersion,markApiRequestStarted} from './version-check';

export interface ImportedModuleReceipt {
  id: string;
  title: string;
  revision: string;
  issues: {path: string; message: string; code?: string}[];
  imported_files: number;
}

const exportTimeFormat = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatExportedAt(value: string): string {
  if (!value) return '未知';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : exportTimeFormat.format(date);
}

export function ModuleImport({
  modules,
  close,
  onImported,
}: {
  modules: ModuleListItem[];
  close: () => void;
  onImported: (result: ImportedModuleReceipt) => Promise<void> | void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<{file: File; bytes: Uint8Array; manifest: ArchiveManifest} | null>(null);
  const [title, setTitle] = useState('');
  const [dragging, setDragging] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const existingSameSource = useMemo(
    () => (selected ? modules.find(item => item.id === selected.manifest.source_module_id) : undefined),
    [modules, selected],
  );

  async function pickFile(file: File | undefined) {
    if (!file || busy) return;
    setInspecting(true);
    setError('');
    try {
      if (file.size > ARCHIVE_MAX_BYTES) {
        throw new Error(`所选文件超过最大限制（${formatBytes(ARCHIVE_MAX_BYTES)}）`);
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const manifest = inspectArchiveManifest(bytes);
      setSelected({file, bytes, manifest});
      setTitle(manifest.title || '导入的模组');
    } catch (e) {
      setSelected(null);
      setTitle('');
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setInspecting(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy || inspecting) return;
    const file = event.dataTransfer.files?.[0];
    void pickFile(file);
  }

  async function submit() {
    if (!selected || !title.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      markApiRequestStarted();
      const params = new URLSearchParams({title: title.trim()});
      const response = await fetch(editorResource('/api/modules/import?' + params.toString()), {
        method: 'POST',
        headers: {'Content-Type': 'application/zip'},
        body: new Blob([new Uint8Array(selected.bytes)], {type: 'application/zip'}),
      });
      inspectResponseVersion(response);
      if (!response.ok) {
        let detail: any = null;
        try {detail = await response.json();} catch {}
        const prefix = typeof detail?.path === 'string' && detail.path ? detail.path + ' · ' : '';
        throw new Error(prefix + (detail?.message || detail?.error || `导入失败 (${response.status})`));
      }
      const result = (await response.json()) as ImportedModuleReceipt;
      await onImported(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="导入模组" close={() => {if (!busy) close();}}>
      <div className="module-import">
        <div className="module-import-notice" role="note">
          <Info size={18} aria-hidden />
          <div>
            <strong>导入将创建全新的模组</strong>
            <p>本次操作不会覆盖或修改工作区中已有的模组；导入后的模组将获得独立标识并保留全部图片与 PDF 资料。</p>
          </div>
        </div>

        <div
          className={'module-import-drop' + (dragging ? ' dragging' : '')}
          onDragOver={e => {e.preventDefault(); if (!busy && !inspecting) setDragging(true);}}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <input
            ref={inputRef}
            className="file-input"
            type="file"
            accept=".zip,application/zip"
            aria-label="选择模组备份 ZIP 文件"
            disabled={busy || inspecting}
            onChange={e => void pickFile(e.target.files?.[0])}
          />
          <FileZip size={28} weight="light" aria-hidden />
          <p>{selected ? `${selected.file.name}（${formatBytes(selected.file.size)}）` : '拖拽 Nacha 模组备份包（.zip）到此处，或点击下方按钮选择'}</p>
          <Button
            icon={UploadSimple}
            disabled={busy || inspecting}
            onClick={() => inputRef.current?.click()}
          >
            {inspecting ? '正在读取备份包…' : selected ? '重新选择 ZIP 文件' : '选择 ZIP 文件'}
          </Button>
        </div>

        {selected && (
          <>
            <dl className="version-mismatch-meta">
              <div><dt>源模组名称</dt><dd>{selected.manifest.title || '未命名模组'}</dd></div>
              {selected.manifest.summary && <div><dt>模组简介</dt><dd>{selected.manifest.summary}</dd></div>}
              <div><dt>包含附件</dt><dd>{selected.manifest.files.length} 个</dd></div>
              <div><dt>导出时间</dt><dd>{formatExportedAt(selected.manifest.exported_at)}</dd></div>
            </dl>

            {existingSameSource && (
              <p className="module-import-warning" role="status">
                <WarningCircle size={16} aria-hidden />
                <span>当前工作区已存在同源模组「{existingSameSource.title || '未命名模组'}」，导入后将作为全新模组保留两份数据。</span>
              </p>
            )}

            <Field label="导入后的模组名称">
              <Input
                value={title}
                disabled={busy}
                onChange={setTitle}
                placeholder="请输入模组名称"
              />
            </Field>
          </>
        )}

        {error && <p className="error" role="alert">{error}</p>}

        <div className="row end">
          <Button disabled={busy} onClick={close}>取消</Button>
          <Button
            icon={UploadSimple}
            variant="primary"
            disabled={!selected || !title.trim() || busy || inspecting}
            onClick={() => void submit()}
          >
            {busy ? '正在导入…' : '导入为新模组'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
