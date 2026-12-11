import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { offlineFlow } from './build/offlineFlow';
import { devServiceWorker } from './build/devServiceWorker';

export default defineConfig({
  plugins: [react(), devServiceWorker(), {
    name: 'non-blocking-app-css',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => html.replace(
        /<link rel="stylesheet"(?=[^>]*href="[^"]+\.css")/g,
        '<link rel="stylesheet" media="print" data-app-css',
      ),
    },
  }, offlineFlow()],
  base: './',
  build: {
    target: 'es2020',
    cssCodeSplit: false,
  },
});
