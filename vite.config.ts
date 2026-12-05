// Compile the DSH panel, including its isolated styles and bundled fonts.
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
const plugin = new URL('./plugin/',import.meta.url);
function readBuildStamp():string {
  const infoPath = new URL('./host/build-info.json',plugin);
  if (existsSync(infoPath)) {
    const parsed = JSON.parse(readFileSync(infoPath,'utf8')) as {stamp?:unknown};
    if (typeof parsed.stamp === 'string' && parsed.stamp.trim()) return parsed.stamp.trim();
  }
  const pkg = JSON.parse(readFileSync(new URL('./package.json',plugin),'utf8')) as {version?:unknown};
  return typeof pkg.version === 'string' && pkg.version.trim() ? pkg.version.trim() : '0.0.0';
}
export default defineConfig({
  root:fileURLToPath(plugin),
  base:'/solo-trpg-storyboard/',
  define:{
    __NACHA_UI_VERSION__:JSON.stringify(readBuildStamp()),
  },
  plugins:[react()],
  build:{license:{fileName:'licenses/frontend.md'},target:'es2022',rollupOptions:{
    input:fileURLToPath(new URL('panel.html',plugin)),
    output:{onlyExplicitManualChunks:true,manualChunks(id){
      return id.includes('/node_modules/')?'vendor':undefined;
    }},
  }},
});
