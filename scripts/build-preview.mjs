// Build the desktop preview against the selected game checkout.
import {build as bundle} from 'esbuild';
import {build as viteBuild} from 'vite';
import {copyFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const solo=resolve(process.env.SOLO_TRPG_SOURCE || '../solo-trpg');
const ui=join(solo,'apps/web-ui'),preview=resolve('preview'),output=resolve('plugin/host/preview');
await mkdir(output,{recursive:true});
await viteBuild({root:ui,base:'/',configFile:join(ui,'vite.config.ts'),
  resolve:{alias:[{find:'/src/main.tsx',replacement:join(preview,'player/main.tsx')},{find:'solo-source',replacement:solo}],
    dedupe:['react','react-dom']},
  build:{outDir:join(output,'player'),emptyOutDir:true,sourcemap:false,reportCompressedSize:false},logLevel:'warn'});
await bundle({entryPoints:[join(preview,'server/preview-server.ts')],bundle:true,format:'esm',
  platform:'node',target:'node24',outfile:join(output,'runtime.mjs'),alias:{'solo-source':solo},
  plugins:[{name:'editor-draft-runtime',setup(build){
    build.onResolve({filter:/^#module-runtimes$/},()=>({path:'generic',namespace:'preview'}));
    build.onLoad({filter:/.*/,namespace:'preview'},()=>({contents:'export const runtimes = new Map()'}));
  }}]});
await copyFile(join(solo,'db/schema.sql'),join(output,'schema.sql'));
