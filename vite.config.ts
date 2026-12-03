import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const buildId=process.env.GITHUB_SHA||'local';
export default defineConfig({
  base: process.env.GITHUB_ACTIONS === 'true' ? '/attendance-app-v2/' : '/',
  define: {'import.meta.env.VITE_BUILD_ID':JSON.stringify(buildId)},
  plugins: [react(),{
    name:'attendance-version',
    transformIndexHtml(){return [{tag:'meta',attrs:{name:'attendance-build',content:buildId},injectTo:'head'}];},
    generateBundle(){this.emitFile({type:'asset',fileName:'version.json',source:JSON.stringify({version:buildId})});}
  }],
});
