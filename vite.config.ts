import { readFileSync } from 'node:fs';
import { cp, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { offlineFlow } from './build/offlineFlow';
import { devServiceWorker } from './build/devServiceWorker';

const packageMeta = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

function androidOfflineBundle(): Plugin {
  return {
    name: 'android-offline-bundle',
    apply: 'build',
    async writeBundle(outputOptions) {
      const output = resolve(outputOptions.dir ?? 'dist-android');
      const appOutput = join(output, 'app');
      await mkdir(appOutput, { recursive: true });

      // Keep every /app resource inside the APK. The native WebView must not
      // depend on Cloudflare redirects or on a previously populated SW cache.
      for (const directory of ['images', 'fonts', 'icons']) {
        await cp(resolve('public', directory), join(appOutput, directory), {
          recursive: true,
          force: true,
        });
      }
      // Keep root-relative public image URLs available in the Android WebView too.
      await cp(resolve('public/images'), join(output, 'images'), {
        recursive: true,
        force: true,
      });
      await copyFile(
        resolve('public/app/manifest.webmanifest'),
        join(appOutput, 'manifest.webmanifest'),
      );

      // The web app lives at /app/; Capacitor opens this same bundle at /.
      const appIndex = join(appOutput, 'index.html');
      const html = await readFile(appIndex, 'utf8');
      await writeFile(
        join(output, 'index.html'),
        html.replace('href="/app/#/necesidades"', 'href="/#/necesidades"'),
      );
    },
  };
}

export default defineConfig(({ mode }) => {
  const androidBuild = mode === 'android';

  return {
    define: { __APP_VERSION__: JSON.stringify(packageMeta.version) },
    plugins: [
      react(),
      devServiceWorker(),
      {
        name: 'non-blocking-app-css',
        apply: 'build',
        transformIndexHtml: {
          order: 'post',
          handler: (html) => html.replace(
            /<link rel="stylesheet"(?=[^>]*href="\/app\/assets\/[^"]+\.css")/g,
            '<link rel="stylesheet" media="print" data-app-css',
          ),
        },
      },
      ...(androidBuild ? [androidOfflineBundle()] : [offlineFlow()]),
    ],
    base: '/',
    publicDir: androidBuild ? false : 'public',
    build: {
      outDir: androidBuild ? 'dist-android' : 'dist',
      target: 'es2020',
      cssCodeSplit: false,
      assetsDir: 'app/assets',
      rollupOptions: {
        input: androidBuild
          ? fileURLToPath(new URL('./app/index.html', import.meta.url))
          : {
              landing: fileURLToPath(new URL('./index.html', import.meta.url)),
              app: fileURLToPath(new URL('./app/index.html', import.meta.url)),
            },
      },
    },
  };
});
