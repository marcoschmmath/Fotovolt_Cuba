import { describe, expect, it } from 'vitest';
import { createQuickHouseholdProfile } from '../household/quickProfiles';
import { withCatalogEquipment } from '../catalog/equipmentDefaults';
import { createInitialState } from '../persistence/storage';
import { isLargerKit, kitSize, recommendAll } from './recommend';
import { systemParams } from '../system/types';
import { electricalDemand } from '../calculator/loads';
import { householdForTier } from '../household/tiers';

describe('diagnóstico de perfiles rápidos con catálogo sintético completo', () => {
  it('los perfiles rápido esencial y medio encuentran kits de tamaño razonable', () => {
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
        expect(electricalDemand(householdForTier(household, 'normal'), systemParams()).continuousW).toBeGreaterThan(1000);
        expect(results[1].kit!.inverter.ratedW).toBeGreaterThan(1000);
        expect(results[1].kit!.inverter.ratedW).toBeLessThanOrEqual(5000);
        expect(results[1].kit!.inverter.acVoltages).toContain(110);
        expect(isLargerKit(kitSize(results[1].kit!), kitSize(results[0].kit!))).toBe(true);
        expect(results[1].kit!.inverter.id).not.toBe(results[0].kit!.inverter.id);
      }
    }
  }, 60_000);
});
