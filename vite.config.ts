import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { offlineFlow } from './build/offlineFlow';
import { devServiceWorker } from './build/devServiceWorker';

export default defineConfig({
  plugins: [react(), devServiceWorker(), {
    name: 'non-blocking-app-css',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => html.replace(
        /<link rel="stylesheet"(?=[^>]*href="\\/app\\/assets\\/[^"]+\\.css")/g,
        '<link rel="stylesheet" media="print" data-app-css',
      ),
    },
  }, offlineFlow()],
  // La landing no carga JS compilado. Los recursos de la aplicación viven
  // bajo /app para que su service worker pueda precargarlos sin controlar /.
  base: '/',
  build: {
    target: 'es2020',
    cssCodeSplit: false,
    assetsDir: 'app/assets',
    rollupOptions: {
      input: {
        landing: fileURLToPath(new URL('./index.html', import.meta.url)),
        app: fileURLToPath(new URL('./app/index.html', import.meta.url)),
      },
    },
  },
});
