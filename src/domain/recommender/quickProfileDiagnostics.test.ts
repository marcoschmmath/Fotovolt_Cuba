import { describe, expect, it } from 'vitest';
import { createQuickHouseholdProfile } from '../household/quickProfiles';
import { householdEnergySummary } from '../calculator/loads';
import { withCatalogEquipment } from '../catalog/equipmentDefaults';
import { createInitialState } from '../persistence/storage';
import { recommendAll } from './recommend';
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
        const demand = electricalDemand(householdForTier(household, 'essential'), systemParams());
        expect(results[0].kit!.inverter.ratedW).toBeGreaterThanOrEqual(demand.continuousW);
        expect(results[0].kit!.inverter.surgeW).toBeGreaterThanOrEqual(demand.peakW);
      }
      if (id === 'whole' && results[2].kit) {
        const wholeDemand = electricalDemand(householdForTier(household, 'blackout'), systemParams());
        expect(results[2].kit!.inverter.ratedW).toBeGreaterThanOrEqual(wholeDemand.continuousW * 1.1);
        expect(results[2].kit!.inverter.surgeW).toBeGreaterThanOrEqual(wholeDemand.peakW);
      }
      if (id === 'comfort') {
        expect(results[0].kit).not.toBeNull();
        expect(results[1].kit).not.toBeNull();
        const essentialOnly = createQuickHouseholdProfile('essential');
        const essentialKit = recommendAll(essentialOnly, {
          panels: state.panels,
          batteries: state.batteries,
          inverters: state.inverters,
        }, systemParams())[0].kit!;
        const comfortEssential = results[0].kit!;
        // La referencia esencial de «Más comodidad» debe coincidir con el
        // perfil esencial independiente: la comparación empieza en la misma casa.
        expect([
          comfortEssential.panel.id, comfortEssential.panelCount,
          comfortEssential.battery.id, comfortEssential.batteryCount,
          comfortEssential.inverter.id,
        ]).toEqual([
          essentialKit.panel.id, essentialKit.panelCount,
          essentialKit.battery.id, essentialKit.batteryCount,
          essentialKit.inverter.id,
        ]);

        const essentialDemand = householdEnergySummary(householdForTier(household, 'essential'), systemParams());
        const comfortDemand = householdEnergySummary(householdForTier(household, 'normal'), systemParams());
        expect(comfortDemand.dailyKwh).toBeGreaterThan(essentialDemand.dailyKwh);
        // Los niveles describen cobertura, no tamaños mínimos: el kit puede
        // ser igual si ya cubre ambas selecciones, o cambiar si la demanda lo exige.
        expect(results[1].kit).not.toBeNull();
      }
    }
  }, 60_000);
});
