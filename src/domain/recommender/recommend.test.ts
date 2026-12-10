import { withVerifiedEquipment } from '../catalog/equipmentDefaults';
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from '../catalog/verifiedEquipment';
import { systemParams } from '../system/types';
import { DEFAULT_COOKING, cookingActivities, defaultCookingActivities, type HouseholdProfile } from '../household/types';
import { householdForTier } from '../household/tiers';
import { createInitialState, loadState, saveState } from '../persistence/storage';
import { evaluateSystem, hasUnservedEnergy } from '../simulator/scenarioGrid';
import { electricalDemand } from '../calculator/loads';
import { appliance } from '../../test/fixtures';
import { electricalCandidates, recommend } from './recommend';
import { createRequirement, type Kit } from './meets';

const params = systemParams();
const catalog = { panels: VERIFIED_PANELS, batteries: VERIFIED_BATTERIES, inverters: VERIFIED_INVERTERS };

function house(change: Partial<HouseholdProfile> = {}): HouseholdProfile {
  return {
    id: 'h',
    name: 'Casa',
    appliances: [
      appliance({ id: 'nevera', powerW: 150, hoursPerDay: 24, schedule: 'both' }),
      appliance({ id: 'tv', powerW: 120, hoursPerDay: 4, schedule: 'night', priority: 'discretionary' }),
      appliance({ id: 'arrocera', name: 'Arrocera', category: 'Cocina', powerW: 500, hoursPerDay: 0.7, schedule: 'day' }),
    ],
    cooking: { ...DEFAULT_COOKING },
    activities: defaultCookingActivities(),
    night: { essentialIds: ['nevera'] },
    voltage: 220,
    createdAt: '',
    updatedAt: '',
    ...change,
  };
}

describe('electricalDemand', () => {
  it('suma la cocina a la demanda de su misma ventana', () => {
    const { continuousW } = electricalDemand(house(), params);
    expect(continuousW).toBeGreaterThanOrEqual(900 + 150);
  });

  it('sin equipos de cocina no cuenta ninguna comida', () => {
    const withMeals = electricalDemand(house(), params).continuousW;
    const noCooking = house({ appliances: house().appliances.filter((item) => item.category !== 'Cocina') });
    expect(electricalDemand(noCooking, params).continuousW).toBeLessThan(withMeals);
    expect(cookingActivities(noCooking)).toEqual([]);
    expect(cookingActivities(house()).length).toBeGreaterThan(0);
  });
});

describe('recommend', () => {
  it('devuelve un kit que la pantalla de resultado también da por bueno', () => {
    const { kit } = recommend(house(), catalog, params, 'normal');
    expect(kit).not.toBeNull();
    const household = householdForTier(house(), 'normal');
    const usual = evaluateSystem({
      household,
      system: {
        id: 's', householdProfileId: 'h', name: '', panelId: kit!.panel.id, panelCount: kit!.panelCount,
        batteryId: kit!.battery.id, batteryCount: kit!.batteryCount, inverterId: kit!.inverter.id,
        installationType: 'hybrid', params, origin: 'user', createdAt: '', updatedAt: '',
      },
      panel: kit!.panel, battery: kit!.battery, inverter: kit!.inverter,
    }).behaviors.usual;
    expect(hasUnservedEnergy(usual.unservedKwhWorst)).toBe(false);
    expect(usual.balanceValid).toBe(true);
    expect(usual.energySustainable).toBe(true);
    expect(usual.cookingMealsUnmetWorst).toBe(0);
  });

  it('un kit que cubre la demanda estimada sólo se recomienda como provisional', () => {
    const knownProfile = house({ appliances: [appliance({ hoursPerDay: 2 })], activities: [] });
    const estimatedProfile = { ...knownProfile, appliances: [{ ...knownProfile.appliances[0], instantaneousPowerSource: 'estimated' as const }] };
    expect(recommend(knownProfile, catalog, params, 'normal').kit?.status).toBe('verified');
    expect(recommend(estimatedProfile, catalog, params, 'normal').kit?.status).toBe('partial');
  });

  it('el nivel elegido sobrevive a guardar y volver a cargar', () => {
    const state = createInitialState();
    state.households = [house()];
    state.installations = [{
      id: 's', householdProfileId: 'h', name: 'Kit', panelId: state.panels[0].id, panelCount: 4,
      batteryId: state.batteries[0].id, batteryCount: 1, inverterId: state.inverters[0].id,
      installationType: 'hybrid', params, origin: 'user', recommendationTier: 'essential', createdAt: '', updatedAt: '',
    }];
    saveState(state);
    expect(loadState().installations[0].recommendationTier).toBe('essential');
  });

  it('al recargar, los equipos verificados no pasan a ser plantillas', () => {
    const state = withVerifiedEquipment(createInitialState());
    state.panels[0].isReference = true; // versión antigua con ficha mal marcada
    saveState(state);
    const loaded = loadState();
    expect(loaded.panels[0].id).toBe(state.panels[0].id);
    expect(loaded.panels.filter((p) => p.id.startsWith('ver-')).some((p) => p.isReference)).toBe(false);
    expect(loaded.inverters.filter((i) => i.id.startsWith('ref-')).every((i) => i.isReference)).toBe(true);
    expect(recommend(house(), loaded, params, 'normal').kit).not.toBeNull();
  });

  it('indica qué equipos deja fuera cada nivel', () => {
    expect(recommend(house(), catalog, params, 'essential').excluded).toHaveLength(1);
  });

  it('no recomienda plantillas genéricas ni equipos de ofertas', () => {
    const result = recommend(
      house(),
      { ...catalog, inverters: VERIFIED_INVERTERS.map((i) => ({ ...i, id: `oferta-${i.id}` })) },
      params,
      'normal',
    );
    expect(result.kit).toBeNull();
  });

  // Vigila la suposición de la bisección: más paneles no empeoran el cumplimiento.
  const variants: Array<[string, HouseholdProfile, number]> = [
    ['sin combustible', house(), 0],
    ['con gas', house({ cooking: { ...DEFAULT_COOKING, fuelKind: 'gas', fuelConfirmed: true, substitution: 'fuel-first' } }), 0],
    ['con cargador de red', house(), 1500],
  ];
  it.each(variants)('el cumplimiento es monótono en paneles (%s)', (_name, household, gridChargerW) => {
    const small = {
      panels: VERIFIED_PANELS.slice(1, 2),
      batteries: VERIFIED_BATTERIES.slice(0, 1),
      inverters: VERIFIED_INVERTERS.filter((i) => i.id === 'ver-inv-growatt-5').map((i) => ({ ...i, gridChargerW })),
    };
    const { meets } = createRequirement(household, params, false);
    for (const { base, panelCounts } of electricalCandidates(household, small, params, () => 0)) {
      const outcomes = panelCounts.map((panelCount) => meets({ ...base, panelCount }));
      expect(outcomes).toEqual([...outcomes].sort((a, b) => Number(a) - Number(b)));
    }
  }, 60_000);

  it.each(variants)('encuentra el mismo mínimo que la fuerza bruta (%s)', (_name, household, gridChargerW) => {
    const small = {
      panels: VERIFIED_PANELS,
      batteries: VERIFIED_BATTERIES.slice(0, 1),
      inverters: VERIFIED_INVERTERS.filter((i) => i.id === 'ver-inv-growatt-5' || i.id === 'ver-inv-solis-8').map((i) => ({ ...i, gridChargerW })),
    };
    // Mismos pesos que usa el recomendador cuando no hay precios.
    const weight = (k: Kit) =>
      k.panelCount * k.panel.powerW * 0.25 + k.batteryCount * k.battery.nominalKwh * 250 + k.inverter.ratedW * 0.18;
    const { meets } = createRequirement(household, params, false);
    let brute = Infinity;
    for (const { base, panelCounts } of electricalCandidates(household, small, params, weight)) {
      for (const panelCount of panelCounts) {
        const kit = { ...base, panelCount };
        if (weight(kit) < brute && meets(kit)) brute = weight(kit);
      }
    }
    // El nivel «normal» sólo difiere de la casa completa por lo opcional.
    const complete = { ...household, appliances: household.appliances.map((a) => ({ ...a, priority: 'critical' as const })) };
    const found = recommend(complete, small, params, 'normal').kit;
    expect(brute).toBeLessThan(Infinity);
    expect(weight(found!)).toBeCloseTo(brute, 6);
  }, 60_000);
});
