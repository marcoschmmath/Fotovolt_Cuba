import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const offlineEntries = [
  'index.html',
  'src/screens/HouseholdWizard.tsx',
  'src/screens/SystemWizard.tsx',
  'src/screens/Simulation.tsx',
  'src/screens/Result.tsx',
  'src/screens/home/HomeEnergy.tsx',
  'src/screens/home/HomeVerdict.tsx',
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
      const template = await readFile(join(root, 'public/sw.js'), 'utf8');
      const html = await readFile(join(output, 'index.html'), 'utf8');
      const list = JSON.stringify([...assets].sort());
      const version = createHash('sha256').update(template).update(html).update(list).digest('hex').slice(0, 16);
      await writeFile(join(output, 'sw.js'), template
        .replace("'__BUILD_VERSION__'", JSON.stringify(version))
        .replace("['__BUILD_ASSETS__']", list));
    },
  };
}
