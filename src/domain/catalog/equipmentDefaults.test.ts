import { describe, expect, it } from 'vitest';
import { createInitialState } from '../persistence/storage';
import { withCatalogEquipment } from './equipmentDefaults';
import { DEMO_BATTERIES, DEMO_INVERTERS, DEMO_PANELS } from './demoEquipment';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from './verifiedEquipment';

describe('catálogo local para recomendaciones', () => {
  it('incluye fichas verificadas y equipos demo antes de las plantillas genéricas', () => {
    const base = createInitialState();
    expect(base.panels.every((panel) => panel.isReference)).toBe(true);

    const prepared = withCatalogEquipment(base);
    expect(prepared.panels).toEqual([...VERIFIED_PANELS, ...DEMO_PANELS, ...base.panels]);
    expect(prepared.batteries.slice(0, VERIFIED_BATTERIES.length + DEMO_BATTERIES.length))
      .toEqual([...VERIFIED_BATTERIES, ...DEMO_BATTERIES]);
    expect(prepared.inverters.slice(0, VERIFIED_INVERTERS.length + DEMO_INVERTERS.length))
      .toEqual([...VERIFIED_INVERTERS, ...DEMO_INVERTERS]);
    expect(prepared.inverters[0].mppt[0]).not.toBe(VERIFIED_INVERTERS[0].mppt[0]);

    expect(prepared.panels.filter((item) => item.isDemo)).toHaveLength(DEMO_PANELS.length);
    expect(prepared.batteries.filter((item) => item.isDemo)).toHaveLength(DEMO_BATTERIES.length);
    expect(prepared.inverters.filter((item) => item.isDemo)).toHaveLength(DEMO_INVERTERS.length);
    expect(DEMO_INVERTERS.filter((item) => item.ratedW <= 1000)).toHaveLength(2);
  });

  it('conserva fichas editadas sin duplicarlas', () => {
    const base = createInitialState();
    const saved = { ...VERIFIED_PANELS[0], note: 'Nota de mi instalación' };
    base.panels.unshift(saved);
    const prepared = withCatalogEquipment(base);
    expect(prepared.panels.filter((panel) => panel.id === saved.id)).toEqual([saved]);
    expect(withCatalogEquipment(prepared).panels).toBe(prepared.panels);
  });
});