import {build} from 'esbuild'
import {readBuildInfo} from './write-build-info.mjs'
const buildInfo = readBuildInfo()
await build({
  entryPoints:['editor/server-ts/workspace.ts'], outfile:'plugin/host/workspace.js',
  bundle:true, platform:'node', format:'esm', target:'node24', packages:'external',
  define:{
    __NACHA_SERVER_VERSION__:JSON.stringify(buildInfo.stamp),
  },
})

await import('./build-preview.mjs')
