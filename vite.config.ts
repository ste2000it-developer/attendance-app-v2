import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // GitHub Pages serves this project beneath /attendance-app-v2/.
  // Keep the root base for normal local development.
  base: process.env.GITHUB_ACTIONS === 'true' ? '/attendance-app-v2/' : '/',
  define: {'import.meta.env.VITE_BUILD_ID':JSON.stringify(process.env.GITHUB_SHA||'local')},
  plugins: [react(),{name:'attendance-version',generateBundle(){this.emitFile({type:'asset',fileName:'version.json',source:JSON.stringify({version:process.env.GITHUB_SHA||'local'})});}}],
});
