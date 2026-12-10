import { describe, expect, it, vi } from 'vitest';
import { checkInverterCompatibility } from '../calculator/inverter';
import { checkBalancedArrayConfiguration } from '../calculator/pv';
import { DEFAULT_PARAMS } from '../core/defaults';
import { SHOWCASE } from './showcase';
import {
  kitsForEquipment,
  SHOWCASE_EXPLANATIONS,
  SHOWCASE_FEATURED,
  SHOWCASE_KITS,
  SHOWCASE_PHOTOS,
} from './showcaseMerchandising';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from './verifiedEquipment';

describe('merchandising del catálogo público', () => {
  it('destaca un inversor y una batería, cada uno con un kit que lo incluye', () => {
    expect(SHOWCASE_FEATURED).toHaveLength(2);
    const kinds = SHOWCASE_FEATURED.map(({ equipmentId, kitId, title, description }) => {
      expect(kitsForEquipment(equipmentId).map(({ id }) => id)).toContain(kitId);
      expect(title.trim()).not.toBe('');
      expect(description.trim()).not.toBe('');
      return SHOWCASE.find(({ id }) => id === equipmentId)?.kind;
    });
    expect(kinds.sort()).toEqual(['battery', 'inverter']);
  });

  it('resuelve el kit de 220 V con los modelos y las cantidades exactas', () => {
    expect(SHOWCASE_KITS.map(({ id }) => id)).toEqual(['respaldo-esencial-220']);
    const [kit] = SHOWCASE_KITS;
    expect(kit).toMatchObject({
      voltage: 220,
      panel: { id: 'ver-panel-ja-420' },
      panelCount: 8,
      inverter: { id: 'ver-inv-solis-8' },
      battery: { id: 'ver-batt-must-5' },
      batteryCount: 1,
    });
    expect(kit.panel).toBe(VERIFIED_PANELS.find(({ id }) => id === kit.panel.id));
    expect(kit.inverter).toBe(VERIFIED_INVERTERS.find(({ id }) => id === kit.inverter.id));
    expect(kit.battery).toBe(VERIFIED_BATTERIES.find(({ id }) => id === kit.battery.id));
    for (const item of [kit.panel, kit.inverter, kit.battery]) {
      expect(SHOWCASE.some(({ id }) => id === item.id)).toBe(true);
      expect(kitsForEquipment(item.id)).toEqual([kit]);
    }
    expect(kitsForEquipment('ver-panel-ja-550')).toEqual([]);
    expect(kitsForEquipment('no-existe')).toEqual([]);
  });

  it('comprueba el campo solar y las cargas del ejemplo sin prometer BMS o autonomía', () => {
    const [kit] = SHOWCASE_KITS;
    const array = checkBalancedArrayConfiguration(kit.panel, kit.inverter, kit.panelCount, DEFAULT_PARAMS);
    expect(array).toMatchObject({ status: 'verified', feasible: true });
    expect(array.panelsPerString * array.totalStrings).toBe(kit.panelCount);
    for (const voltage of kit.voltage === 'both' ? [110, 220] as const : [kit.voltage]) {
      expect(kit.inverter.acVoltages).toContain(voltage);
    }
    expect(checkInverterCompatibility({
      ...kit,
      continuousW: 2000,
      peakW: 3000,
      params: DEFAULT_PARAMS,
    })).toMatchObject({ status: 'verified', compatible: true });
    expect(kit.checks.join(' ')).toMatch(/3360 Wp.*2000 W.*3000 W.*no se estima autonomía.*confirma.*BMS/i);
  });

  it('admite fotos relativas de equipos del catálogo y explica las tres categorías', () => {
    for (const [id, { src, alt }] of Object.entries(SHOWCASE_PHOTOS)) {
      expect(SHOWCASE.some((item) => item.id === id)).toBe(true);
      expect(src).toMatch(/^images\/equipos\//);
      expect(src.split('/')).not.toContain('..');
      expect(alt.trim()).not.toBe('');
    }
    expect(Object.keys(SHOWCASE_EXPLANATIONS).sort()).toEqual(['battery', 'inverter', 'panel']);
    for (const { description, example } of Object.values(SHOWCASE_EXPLANATIONS)) {
      expect(description.trim()).not.toBe('');
      expect(example.trim()).not.toBe('');
    }
  });

  it.each(['falta una ficha', 'no declara la tensión AC', 'el campo solar no es viable', 'la batería no cubre el pico'])(
    'oculta el kit y sus destacados si %s', async (problem) => {
      vi.resetModules();
      vi.doMock('./verifiedEquipment', () => ({
        VERIFIED_PANELS: problem === 'falta una ficha' ? [] : VERIFIED_PANELS,
        VERIFIED_INVERTERS: VERIFIED_INVERTERS.map((inverter) => ({
          ...inverter,
          acVoltages: problem === 'no declara la tensión AC' ? [] : inverter.acVoltages,
          maxPvInputW: problem === 'el campo solar no es viable' ? 1000 : inverter.maxPvInputW,
        })),
        VERIFIED_BATTERIES: VERIFIED_BATTERIES.map((battery) => ({
          ...battery,
          maxDischargeW: problem === 'la batería no cubre el pico' ? 1000 : battery.maxDischargeW,
        })),
      }));
      try {
        const merchandising = await import('./showcaseMerchandising');
        expect(merchandising.SHOWCASE_KITS).toEqual([]);
        expect(merchandising.SHOWCASE_FEATURED).toEqual([]);
        expect(merchandising.kitsForEquipment('ver-inv-solis-8')).toEqual([]);
      } finally {
        vi.doUnmock('./verifiedEquipment');
        vi.resetModules();
      }
    },
  );
});
