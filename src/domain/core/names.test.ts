import { describe, expect, it } from 'vitest';
import { copyName, limitName, MAX_NAME_LENGTH } from './names';

describe('nombres en pantallas estrechas', () => {
  it('limita el texto sin partir un emoji', () => {
    expect(limitName('x'.repeat(MAX_NAME_LENGTH - 1) + '🚀')).toBe('x'.repeat(MAX_NAME_LENGTH - 1));
  });

  it('no acumula sufijos aunque se copie varias veces', () => {
    const name = copyName('Casa'.repeat(50));
    expect(name.length).toBeLessThanOrEqual(MAX_NAME_LENGTH);
    expect(copyName(name)).toBe(name);
    expect(copyName('Mi casa (copia) (copia)')).toBe('Mi casa (copia)');
  });
});
