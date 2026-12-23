import { describe, expect, it } from 'vitest';
import { SHOWCASE } from './showcase';
import {
  kitsForEquipment,
  SHOWCASE_EXPLANATIONS,
  SHOWCASE_FEATURED,
  SHOWCASE_KITS,
  SHOWCASE_PHOTOS,
  STACKED_EQUIPMENT_PHOTOS,
  stackedEquipmentPhotoKey,
} from './showcaseMerchandising';
import { VERIFIED_INVERTERS } from './verifiedEquipment';

describe('merchandising del catálogo público', () => {
  it('no publica inversores cuya ficha verificada solo declara 220 V', () => {
    const publicInverters = SHOWCASE.filter((item) => item.kind === 'inverter');
    expect(publicInverters.filter((item) =>
      item.acVoltages?.length && item.acVoltages.every((voltage) => voltage === 220),
    )).toEqual([]);

    // La información técnica sigue disponible internamente para reconocer instalaciones existentes.
    expect(VERIFIED_INVERTERS.some((item) => item.id === 'ver-inv-solis-8')).toBe(true);
    expect(SHOWCASE.some((item) => item.id === 'ver-inv-solis-8')).toBe(false);
  });

  it('mantiene destacados del catálogo aunque no exista un kit técnicamente validado', () => {
    expect(SHOWCASE_KITS).toEqual([]);
    expect(kitsForEquipment('ver-inv-solis-8')).toEqual([]);
    expect(SHOWCASE_FEATURED).toHaveLength(2);
    for (const featured of SHOWCASE_FEATURED) {
      expect(SHOWCASE.some(({ id }) => id === featured.equipmentId)).toBe(true);
      if (featured.kitId) {
        expect(kitsForEquipment(featured.equipmentId).map(({ id }) => id)).toContain(featured.kitId);
      }
      expect(featured.title.trim()).not.toBe('');
      expect(featured.description.trim()).not.toBe('');
    }
    expect(SHOWCASE_FEATURED.map(({ equipmentId }) => equipmentId)).toEqual([
      'post-inv-felicity-5-110',
      'post-batt-felicity-11-7',
    ]);
  });

  it('permite una única foto para el conjunto físico de batería e inversor apilados', () => {
    const batteryId = 'battery-stack-test';
    const inverterId = 'inverter-stack-test';
    const key = stackedEquipmentPhotoKey(batteryId, inverterId);
    expect(key).toBe(`${batteryId}::${inverterId}`);
    expect(STACKED_EQUIPMENT_PHOTOS[key]).toBeUndefined();
  });

  it('admite fotos relativas de equipos del catálogo y explica todas las categorías', () => {
    for (const [id, { src, alt }] of Object.entries(SHOWCASE_PHOTOS)) {
      expect(SHOWCASE.some((item) => item.id === id)).toBe(true);
      expect(src).toMatch(/^images\/equipos\//);
      expect(src.split('/')).not.toContain('..');
      expect(alt.trim()).not.toBe('');
    }
    expect(Object.keys(SHOWCASE_EXPLANATIONS).sort()).toEqual(['battery', 'inverter', 'panel', 'powerStation']);
    for (const { description, example } of Object.values(SHOWCASE_EXPLANATIONS)) {
      expect(description.trim()).not.toBe('');
      expect(example.trim()).not.toBe('');
    }
  });
});
