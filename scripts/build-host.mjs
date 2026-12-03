import {build} from 'esbuild'
await build({
  entryPoints:['editor/server-ts/workspace.ts'], outfile:'plugin/host/workspace.js',
  bundle:true, platform:'node', format:'esm', target:'node24', packages:'external',
})

import {spawnSync} from 'node:child_process'
import {resolve,join} from 'node:path'
const solo=resolve(process.env.SOLO_TRPG_SOURCE || '../solo-trpg')
const preview=spawnSync(process.execPath,[join(solo,'apps/web-ui/scripts/build-preview.mjs'),resolve('plugin/host/preview')],{cwd:solo,stdio:'inherit'})
if(preview.error)throw preview.error
if(preview.status!==0)throw Error('请准备匹配的 solo-trpg 源码及其 npm 依赖后重新构建模组预览')
