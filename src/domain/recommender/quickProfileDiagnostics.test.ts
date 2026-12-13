import { describe, expect, it } from 'vitest';
import { createQuickHouseholdProfile } from '../household/quickProfiles';
import { withCatalogEquipment } from '../catalog/equipmentDefaults';
import { createInitialState } from '../persistence/storage';
import { recommendAll } from './recommend';
import { systemParams } from '../system/types';

describe('diagnóstico de perfiles rápidos con catálogo sintético completo', () => {
  it('registra qué kits encuentran los tres perfiles', () => {
    const state = withCatalogEquipment(createInitialState());
    for (const id of ['essential', 'comfort', 'whole'] as const) {
      const household = createQuickHouseholdProfile(id);
      const results = recommendAll(household, {
        panels: state.panels,
        batteries: state.batteries,
        inverters: state.inverters,
      }, systemParams());
      expect(results).toHaveLength(3);
      if (id === 'essential') {
        expect(results[0].kit).not.toBeNull();
        expect(results[0].kit!.inverter.ratedW).toBeLessThanOrEqual(1000);
      }
      if (id === 'comfort') {
        expect(results[0].kit).not.toBeNull();
        expect(results[1].kit).not.toBeNull();
        expect(results[1].kit!.inverter.ratedW).toBeLessThanOrEqual(5000);
        expect(results[1].kit!.inverter.acVoltages).toContain(110);
      }
    }
  }, 60_000);
});
