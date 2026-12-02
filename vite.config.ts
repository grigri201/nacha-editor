// Compile the DSH panel, including its isolated styles and bundled fonts.
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
const plugin = new URL('./plugin/',import.meta.url);
export default defineConfig({
  root:fileURLToPath(plugin),
  base:'/solo-trpg-storyboard/',
  plugins:[react()],
  build:{license:{fileName:'licenses/frontend.md'},target:'es2022',rollupOptions:{
    input:fileURLToPath(new URL('panel.html',plugin)),
    output:{onlyExplicitManualChunks:true,manualChunks(id){
      return id.includes('/node_modules/')?'vendor':undefined;
    }},
  }},
});
