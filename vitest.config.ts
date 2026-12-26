import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const packageMeta = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string };

export default defineConfig({
  // Keep test renders aligned with the version injected by vite.config.ts.
  define: {
    __APP_VERSION__: JSON.stringify(packageMeta.version),
  },
  test: {
    environment: 'node',
    environmentMatchGlobs: [
      ['**/uiFlows.test.tsx', 'happy-dom'],
    ],
    environmentOptions: {
      happyDOM: {
        url: 'http://localhost:3000',
      },
    },
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
