import { describe, expect, it } from 'vitest';

/**
 * Capas del proyecto: `domain/` contiene reglas y cálculos y no puede
 * depender de la interfaz (`ui/`, `screens/`, `app/`) ni de React.
 * Se lee el código fuente con `import.meta.glob` (sin módulos de Node, que
 * `tsc -b` no tipa en este proyecto).
 */
const sources = import.meta.glob<string>('../domain/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

describe('dependencias entre capas', () => {
  const files = Object.entries(sources);

  it('encuentra los archivos del dominio', () => {
    expect(files.length).toBeGreaterThan(10);
    expect(Object.keys(sources).some((path) => path.endsWith('learn/examples.ts'))).toBe(true);
  });

  it('el dominio no importa de ui/, screens/ ni app/', () => {
    const offenders = files.filter(([, code]) => /from\s+['"](\.\.?\/)+(ui|screens|app)\//.test(code)).map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it('el dominio no importa React', () => {
    const offenders = files.filter(([, code]) => /from\s+['"]react(-dom)?(\/[^'"]*)?['"]/.test(code)).map(([path]) => path);
    expect(offenders).toEqual([]);
  });
});
