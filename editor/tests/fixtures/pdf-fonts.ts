import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import manifest from '../../server-ts/pdf-font-manifest.json' with {type:'json'};

const require=createRequire(import.meta.url);
export const fixtureFontPaths=manifest.map(font=>require.resolve(new URL(font.source).pathname.slice(1).replace(/@0\.4\.\d+\//,'/')));
export async function offlineFontResponse(input:RequestInfo|URL){
  const index=manifest.findIndex(font=>font.source===String(input));
  if(index<0)throw Error('未知字体');
  return new Response(new Uint8Array(await readFile(fixtureFontPaths[index]!)));
}
