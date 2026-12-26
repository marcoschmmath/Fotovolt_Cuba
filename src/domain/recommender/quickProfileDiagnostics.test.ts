import { describe, expect, it } from 'vitest';
import { createEssentialHouseholdProfile, ESSENTIAL_APPLIANCE_NAMES } from '../household/quickProfiles';
import { withCatalogEquipment } from '../catalog/equipmentDefaults';
import { createInitialState } from '../persistence/storage';
import { recommend } from './recommend';
import { systemParams } from '../system/types';
import { electricalDemand } from '../calculator/loads';

describe('recomendación a partir de los equipos seleccionados', () => {
  it('dimensiona una vivienda nueva con los cinco equipos iniciales marcados', () => {
    const state = withCatalogEquipment(createInitialState());
    const household = createEssentialHouseholdProfile();
    expect(household.appliances.map(({ name }) => name)).toEqual([...ESSENTIAL_APPLIANCE_NAMES]);

    const result = recommend(household, {
      panels: state.panels,
      batteries: state.batteries,
      inverters: state.inverters,
    }, systemParams(), 'essential');

    expect(result.kit).not.toBeNull();
    const demand = electricalDemand(household, systemParams());
    expect(result.kit!.inverter.ratedW).toBeGreaterThanOrEqual(demand.continuousW);
    expect(result.kit!.inverter.surgeW).toBeGreaterThanOrEqual(demand.peakW);
    expect(result.excluded).toEqual([]);
  }, 60_000);
});
