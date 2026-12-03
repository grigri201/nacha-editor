import {build} from 'esbuild'
await build({
  entryPoints:['editor/server-ts/workspace.ts'], outfile:'plugin/host/workspace.js',
  bundle:true, platform:'node', format:'esm', target:'node24', packages:'external',
})

await import('./build-preview.mjs')
