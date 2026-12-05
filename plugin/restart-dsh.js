import {execFileSync, spawn} from 'node:child_process'
import {existsSync, readlinkSync} from 'node:fs'
import {basename, join} from 'node:path'

const RESTART_LOCK_MS = 30000

const HELPER_SCRIPT = `
const {spawn, spawnSync} = require('node:child_process');
const [platform, rawPpid, appPath] = process.argv.slice(1);
const ppid = Number(rawPpid);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const alive = () => {
  try { process.kill(ppid, 0); return true; }
  catch (error) { return Boolean(error && error.code === 'EPERM'); }
};
function relaunch() {
  if (platform === 'darwin') {
    spawnSync('/usr/bin/open', ['-a', appPath], {stdio: 'ignore', timeout: 10000});
  } else {
    const child = spawn(appPath, [], {detached: true, stdio: 'ignore'});
    child.unref();
  }
}
(async () => {
  await sleep(250);
  if (!alive()) { relaunch(); return; }
  if (platform === 'darwin') {
    try { process.kill(ppid, 'SIGTERM'); } catch {}
    for (let i = 0; i < 8; i++) {
      await sleep(250);
      if (!alive()) break;
    }
    if (alive()) {
      spawnSync('/usr/bin/osascript', [
        '-e', 'on run argv',
        '-e', 'tell application (POSIX file (item 1 of argv) as text) to quit',
        '-e', 'end run',
        '--', appPath,
      ], {stdio: 'ignore', timeout: 5000});
    }
  } else if (platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(ppid)], {stdio: 'ignore', windowsHide: true, timeout: 5000});
  } else {
    try { process.kill(ppid, 'SIGTERM'); } catch {}
  }
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline && alive()) {
    await sleep(250);
  }
  if (alive()) return;
  await sleep(500);
  relaunch();
})();
`

export function detectDshDesktopTarget({
  platform = process.platform,
  ppid = process.ppid,
  execPath = process.execPath,
  connected = Boolean(process.connected),
  exists = existsSync,
  readlink = readlinkSync,
  execFile = execFileSync,
} = {}) {
  if (!connected || !Number.isInteger(ppid) || ppid <= 1) return null
  if (platform === 'darwin') {
    const fromExec = /^(.+\.app)\/Contents\//.exec(execPath)
    if (fromExec && exists(fromExec[1])) return {platform, ppid, appPath: fromExec[1]}
    try {
      const comm = String(execFile('/bin/ps', ['-o', 'comm=', '-p', String(ppid)], {encoding: 'utf8', timeout: 2000})).trim()
      const fromParent = /^(.+\.app)\/Contents\/MacOS\//.exec(comm)
      if (fromParent && exists(fromParent[1])) return {platform, ppid, appPath: fromParent[1]}
    } catch {
      return null
    }
    return null
  }
  if (platform === 'win32') {
    const match = /^(.+?)[\\/]resources[\\/]runtime[\\/]/i.exec(execPath)
    if (match) {
      const candidate = join(match[1], 'DeepSeek Harness.exe')
      if (exists(candidate)) return {platform, ppid, appPath: candidate}
    }
    return null
  }
  if (platform === 'linux') {
    try {
      const exe = String(readlink(`/proc/${ppid}/exe`)).replace(/ \(deleted\)$/, '')
      const name = basename(exe).toLowerCase()
      if (exe && exists(exe) && !['node', 'sh', 'bash', 'zsh', 'dash'].includes(name)) {
        return {platform, ppid, appPath: exe}
      }
    } catch {
      return null
    }
  }
  return null
}

export function createDshRestarter({
  detect = detectDshDesktopTarget,
  spawnProcess = spawn,
  nodePath = process.execPath,
  now = () => Date.now(),
} = {}) {
  let activeUntil = 0
  return function restartDsh() {
    const current = now()
    if (current < activeUntil) {
      return {ok: true, restarting: true, alreadyInProgress: true}
    }
    const target = detect()
    if (!target) {
      return {
        ok: false,
        supported: false,
        message: '当前运行环境不支持自动重启 DSH，请手动完全退出并重新打开 DSH。',
      }
    }
    try {
      const child = spawnProcess(
        nodePath,
        ['-e', HELPER_SCRIPT, target.platform, String(target.ppid), target.appPath],
        {detached: true, stdio: 'ignore', windowsHide: true},
      )
      child.unref?.()
      activeUntil = current + RESTART_LOCK_MS
      return {ok: true, restarting: true}
    } catch (error) {
      return {
        ok: false,
        supported: false,
        message: `自动重启 DSH 失败（${error instanceof Error ? error.message : String(error)}），请手动完全退出并重新打开 DSH。`,
      }
    }
  }
}
