import { describe, expect, it } from 'vitest';
import { createQuickHouseholdProfile } from '../household/quickProfiles';
import { withCatalogEquipment } from '../catalog/equipmentDefaults';
import { createInitialState } from '../persistence/storage';
import { recommendAll } from './recommend';
import { systemParams } from '../system/types';
import { kitSize } from './recommend';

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
      console.info('[quick-profile]', id, results.map(({ tier, kit, reason }) => ({
        tier,
        kit: kit ? {
          inverter: kit.inverter.brand + ' ' + kit.inverter.model,
          inverterW: kit.inverter.ratedW,
          battery: kit.battery.brand + ' ' + kit.battery.model,
          batteryKwh: kitSize(kit).batteryKwh,
          pvW: kitSize(kit).pvW,
        } : null,
        reason,
      })));
      expect(results).toHaveLength(3);
    }
  }, 60_000);
});
