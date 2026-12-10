import { describe, expect, it } from 'vitest';
import { createInitialState } from '../persistence/storage';
import { withVerifiedEquipment } from './equipmentDefaults';
import { VERIFIED_PANELS, VERIFIED_INVERTERS } from './verifiedEquipment';

describe('fichas técnicas bajo demanda', () => {
  it('no están en el estado inicial y aparecen antes de las plantillas al preparar el catálogo', () => {
    const base = createInitialState();
    expect(base.panels.every((panel) => panel.isReference)).toBe(true);
    const prepared = withVerifiedEquipment(base);
    expect(prepared.panels).toEqual([...VERIFIED_PANELS, ...base.panels]);
    expect(prepared.inverters[0].mppt[0]).not.toBe(VERIFIED_INVERTERS[0].mppt[0]);
  });

  it('conserva una ficha editada sin duplicarla', () => {
    const base = createInitialState();
    const saved = { ...VERIFIED_PANELS[0], note: 'Nota de mi instalación' };
    base.panels.unshift(saved);
    const prepared = withVerifiedEquipment(base);
    expect(prepared.panels.filter((panel) => panel.id === saved.id)).toEqual([saved]);
    expect(withVerifiedEquipment(prepared).panels).toBe(prepared.panels);
  });
});
