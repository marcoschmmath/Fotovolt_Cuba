import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const offlineEntries = [
  'app/index.html',
  'src/screens/HouseholdWizard.tsx',
  'src/screens/SystemWizard.tsx',
  'src/screens/Simulation.tsx',
  'src/screens/Result.tsx',
  'src/screens/home/HomeEnergy.tsx',
];

export function offlineFlow(): Plugin {
  let root: string;
  return {
    name: 'offline-flow',
    apply: 'build',
    configResolved(config) { root = config.root; },
    async writeBundle({ dir }, bundle) {
      const output = dir ?? 'dist';
      const assets = new Set<string>();
      function include(file: string) {
        if (assets.has(file)) return;
        const chunk = bundle[file];
        if (!chunk || chunk.type !== 'chunk') thisError(file);
        assets.add(file);
        for (const asset of [...chunk.viteMetadata?.importedCss ?? [], ...chunk.viteMetadata?.importedAssets ?? []]) {
          assets.add(asset);
        }
        // Sólo dependencias estáticas: no seguir las rutas opcionales de Inicio.
        for (const dependency of chunk.imports) include(dependency);
      }
      function thisError(file: string): never {
        throw new Error(`Falta un recurso del flujo sin conexión: ${file}`);
      }
      for (const entry of offlineEntries) {
        const chunk = Object.values(bundle).find((file) => file.type === 'chunk' && file.facadeModuleId === join(root, entry));
        if (!chunk) thisError(entry);
        include(chunk.fileName);
      }
      // La hoja global no siempre aparece como dependencia con cssCodeSplit=false.
      for (const file of Object.keys(bundle)) if (file.endsWith('.css')) assets.add(file);
      // El worker está limitado a /app; los recursos build viven en /app/assets.
      const list = [...assets].sort().map((file) => file.startsWith('app/') ? file.slice(4) : file);
      const template = await readFile(join(root, 'public/app/sw.js'), 'utf8');
      const html = await readFile(join(output, 'app/index.html'), 'utf8');
      const jsonAssets = JSON.stringify(list);
      const version = createHash('sha256').update(template).update(html).update(jsonAssets).digest('hex').slice(0, 16);
      await mkdir(join(output, 'app'), { recursive: true });
      // Public resources referenced under /app/ must exist in the built app
      // directory; local preview and static hosts do not apply Cloudflare redirects.
      for (const directory of ['fonts', 'icons', 'images']) {
        await cp(join(root, 'public', directory), join(output, 'app', directory), {
          recursive: true,
          force: true,
        });
      }
      await writeFile(join(output, 'app/sw.js'), template
        .replace("'__BUILD_VERSION__'", JSON.stringify(version))
        .replace("['__BUILD_ASSETS__']", jsonAssets));
    },
  };
}
