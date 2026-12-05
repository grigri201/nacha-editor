import {useSyncExternalStore} from 'react';
import {VERSION_HEADER, compiledUiVersion} from '../shared/build-version';
import {pluginPath} from './dsh-frame';

export type VersionMismatch = {
  uiVersion: string;
  serverVersion: string | null;
};

export type VersionCheckSnapshot = {
  mismatch: VersionMismatch | null;
  open: boolean;
};

export type RestartDshResult = {
  ok: boolean;
  restarting?: boolean;
  supported?: boolean;
  message?: string;
};

const NON_APP_STATUSES = new Set([401, 403, 502, 503, 504]);
const COALESCE_WINDOW_MS = 200;

let uiVersionOverride: string | null | undefined = undefined;
let mismatch: VersionMismatch | null = null;
let open = false;
let snapshot: VersionCheckSnapshot = {mismatch: null, open: false};
const listeners = new Set<() => void>();

let apiActivitySeq = 0;
let scheduledTimer: ReturnType<typeof setTimeout> | undefined;
let inFlight: Promise<boolean> | null = null;
let inFlightStartedAt = 0;
let recheckQueued = false;

function emit() {
  snapshot = {mismatch, open};
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getUiVersion(): string | null {
  return uiVersionOverride !== undefined ? uiVersionOverride : compiledUiVersion();
}

export function getVersionCheckSnapshot(): VersionCheckSnapshot {
  return snapshot;
}

export function useVersionMismatch(): VersionCheckSnapshot {
  return useSyncExternalStore(subscribe, getVersionCheckSnapshot, getVersionCheckSnapshot);
}

export function dismissVersionMismatch() {
  if (!open) return;
  open = false;
  emit();
}

export function markApiRequestStarted() {
  apiActivitySeq++;
}

export function reportServerVersion(serverVersion: string | null): boolean {
  const uiVersion = getUiVersion();
  if (!uiVersion) return true;
  const normalized = typeof serverVersion === 'string' && serverVersion.trim() ? serverVersion.trim() : null;
  if (normalized === uiVersion) {
    if (mismatch !== null || open) {
      mismatch = null;
      open = false;
      emit();
    }
    return true;
  }
  const changed = !mismatch || mismatch.uiVersion !== uiVersion || mismatch.serverVersion !== normalized || !open;
  mismatch = {uiVersion, serverVersion: normalized};
  open = true;
  if (changed) emit();
  return false;
}

export function inspectResponseVersion(response: Response): boolean {
  const uiVersion = getUiVersion();
  if (!uiVersion) return true;
  const header = response.headers.get(VERSION_HEADER);
  if (header !== null && header.trim()) {
    return reportServerVersion(header.trim());
  }
  if (NON_APP_STATUSES.has(response.status)) return true;
  return reportServerVersion(null);
}

export function checkServerVersion(): Promise<boolean> {
  const uiVersion = getUiVersion();
  if (!uiVersion) return Promise.resolve(true);
  if (inFlight) {
    if (Date.now() - inFlightStartedAt >= COALESCE_WINDOW_MS) {
      recheckQueued = true;
    }
    return inFlight;
  }
  inFlightStartedAt = Date.now();
  const task = (async () => {
    try {
      const response = await fetch(pluginPath + 'api/health', {cache: 'no-store'});
      const header = response.headers.get(VERSION_HEADER);
      if (header !== null && header.trim()) {
        return reportServerVersion(header.trim());
      }
      if (response.ok) {
        try {
          const payload = await response.json();
          const bodyVersion = typeof payload?.version === 'string' && payload.version.trim() ? payload.version.trim() : null;
          if (bodyVersion || payload?.app === 'module-editor') {
            return reportServerVersion(bodyVersion);
          }
        } catch {
          return true;
        }
      }
      return inspectResponseVersion(response);
    } catch {
      return true;
    } finally {
      inFlight = null;
      if (recheckQueued) {
        recheckQueued = false;
        if (!open) void checkServerVersion();
      }
    }
  })();
  inFlight = task;
  return task;
}

export function schedulePostOperationVersionCheck() {
  if (!getUiVersion()) return;
  const seqAtEvent = apiActivitySeq;
  if (scheduledTimer !== undefined) clearTimeout(scheduledTimer);
  scheduledTimer = setTimeout(() => {
    scheduledTimer = undefined;
    if (apiActivitySeq !== seqAtEvent) return;
    void checkServerVersion();
  }, 0);
}

export async function requestDshRestart(): Promise<RestartDshResult> {
  try {
    const response = await fetch(pluginPath + 'restart-dsh', {method: 'POST', cache: 'no-store'});
    let data: any = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (response.ok && data?.ok !== false) {
      return {ok: true, restarting: true};
    }
    if (response.status === 404 || response.status === 405) {
      return {
        ok: false,
        supported: false,
        message: '当前运行中的旧版服务尚未支持自动重启，请手动完全退出并重新打开 DSH。',
      };
    }
    if (typeof data?.message === 'string' && data.message) {
      return {ok: false, supported: data.supported === true, message: data.message};
    }
    return {
      ok: false,
      supported: false,
      message: `无法自动重启 DSH（HTTP ${response.status}），请手动完全退出并重新打开 DSH。`,
    };
  } catch {
    return {
      ok: false,
      supported: false,
      message: '无法连接后端服务执行自动重启，请手动完全退出并重新打开 DSH。',
    };
  }
}

export function setUiVersionForTest(version: string | null | undefined) {
  uiVersionOverride = version;
}

export function resetVersionCheckForTest() {
  uiVersionOverride = undefined;
  mismatch = null;
  open = false;
  snapshot = {mismatch: null, open: false};
  apiActivitySeq = 0;
  if (scheduledTimer !== undefined) {
    clearTimeout(scheduledTimer);
    scheduledTimer = undefined;
  }
  inFlight = null;
  inFlightStartedAt = 0;
  recheckQueued = false;
  emit();
}
