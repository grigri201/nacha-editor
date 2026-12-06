import {build} from 'esbuild'
import {rmSync} from 'node:fs'
import {readBuildInfo} from './write-build-info.mjs'
const buildInfo = readBuildInfo()
rmSync('plugin/host/preview', {recursive: true, force: true})
rmSync('plugin/host/preview-manifest.json', {force: true})
await build({
  entryPoints:['editor/server-ts/workspace.ts'], outfile:'plugin/host/workspace.js',
  bundle:true, platform:'node', format:'esm', target:'node24', packages:'external',
  define:{
    __NACHA_SERVER_VERSION__:JSON.stringify(buildInfo.stamp),
  },
})
