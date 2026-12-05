import {randomBytes} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const buildInfoPath = resolve('plugin/host/build-info.json');

export function readPluginVersion() {
  const pkg = JSON.parse(readFileSync(resolve('plugin/package.json'), 'utf8'));
  return typeof pkg.version === 'string' && pkg.version.trim() ? pkg.version.trim() : '0.0.0';
}

export function createBuildInfo() {
  const version = readPluginVersion();
  const buildId = randomBytes(6).toString('hex');
  return {
    version,
    buildId,
    stamp: `${version}+${buildId}`,
  };
}

export function writeBuildInfo() {
  const info = createBuildInfo();
  mkdirSync(dirname(buildInfoPath), {recursive: true});
  writeFileSync(buildInfoPath, JSON.stringify(info, null, 2) + '\n', 'utf8');
  return info;
}

export function readBuildInfo() {
  if (existsSync(buildInfoPath)) {
    const parsed = JSON.parse(readFileSync(buildInfoPath, 'utf8'));
    if (typeof parsed?.stamp === 'string' && parsed.stamp.trim()) return parsed;
  }
  return writeBuildInfo();
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const info = writeBuildInfo();
  console.log(`Nacha build stamp: ${info.stamp}`);
}
