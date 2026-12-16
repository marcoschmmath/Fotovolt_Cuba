import { withCatalogEquipment } from '../catalog/equipmentDefaults';
import { createQuickHouseholdProfile } from '../household/quickProfiles';
import { DEMO_BATTERIES, DEMO_INVERTERS, DEMO_PANELS } from '../catalog/demoEquipment';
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
import { assessBatteryBalance, createKitSelectionPriority, dominatesModuleCounts, electricalCandidates, kitModuleCounts, paretoKitFrontier, recommend } from './recommend';
import { createRequirement, type Kit } from './meets';

const params = systemParams();
const catalog = {
  panels: [...DEMO_PANELS, ...VERIFIED_PANELS],
  batteries: [...DEMO_BATTERIES, ...VERIFIED_BATTERIES],
  inverters: [...DEMO_INVERTERS, ...VERIFIED_INVERTERS],
};

function house(change: Partial<HouseholdProfile> = {}): HouseholdProfile {
  return {
    id: 'h',
    name: 'Casa',
    appliances: [
      appliance({ id: 'nevera', voltage: 220, powerW: 150, hoursPerDay: 24, schedule: 'both' }),
      appliance({ id: 'tv', voltage: 220, powerW: 120, hoursPerDay: 4, schedule: 'night', priority: 'discretionary' }),
      appliance({ id: 'arrocera', voltage: 220, name: 'Arrocera', category: 'Cocina', powerW: 500, hoursPerDay: 0.7, schedule: 'day' }),
    ],
    cooking: { ...DEFAULT_COOKING },
    activities: defaultCookingActivities(),
    night: { essentialIds: ['nevera'] },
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

describe('prioridad de dimensionamiento de baterías', () => {
  it('prefiere una batería grande frente a varias pequeñas cuando la capacidad total empata', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const small = { ...base.battery, nominalKwh: base.battery.nominalKwh / 2, capacityAh: base.battery.capacityAh / 2 };
    const large = { ...base.battery, nominalKwh: base.battery.nominalKwh, capacityAh: base.battery.capacityAh };
    const priority = createKitSelectionPriority(catalog, params);
    const twoSmall = { ...base, battery: small, batteryCount: 2 };
    const oneLarge = { ...base, battery: large, batteryCount: 1 };
    expect(twoSmall.battery.nominalKwh * twoSmall.batteryCount)
      .toBe(oneLarge.battery.nominalKwh * oneLarge.batteryCount);
    expect(priority(oneLarge)).toBeLessThan(priority(twoSmall));
  });

  it('prefiere menos paneles cuando la potencia FV total es exactamente la misma', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const panel200 = { ...base.panel, id: 'panel-200w', powerW: 200 };
    const panel600 = { ...base.panel, id: 'panel-600w', powerW: 600 };
    const priority = createKitSelectionPriority({
      panels: [panel200, panel600],
      batteries: [base.battery],
      inverters: [base.inverter],
    }, params);
    const nineSmall = { ...base, panel: panel200, panelCount: 9 };
    const threeLarge = { ...base, panel: panel600, panelCount: 3 };

    expect(nineSmall.panelCount * nineSmall.panel.powerW).toBe(1800);
    expect(threeLarge.panelCount * threeLarge.panel.powerW).toBe(1800);
    expect(priority(threeLarge)).toBeLessThan(priority(nineSmall));
  });

  it('prefiere el inversor de menor potencia nominal cuando el resto del kit es idéntico', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const smallerInverter = { ...base.inverter, ratedW: 5000 };
    const largerInverter = { ...base.inverter, ratedW: 8000 };
    const priority = createKitSelectionPriority({
      panels: [base.panel],
      batteries: [base.battery],
      inverters: [smallerInverter, largerInverter],
    }, params);

    expect(priority({ ...base, inverter: smallerInverter }))
      .toBeLessThan(priority({ ...base, inverter: largerInverter }));
  });
});

describe('comparación de configuraciones por cantidad de módulos', () => {
  it('elimina una configuración sólo cuando otra usa igual o menos de cada módulo y menos de alguno', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const fewerPanelsMoreBatteries = { ...base, panelCount: 3, batteryCount: 2 };
    const morePanelsFewerBatteries = { ...base, panelCount: 4, batteryCount: 1 };
    const dominated = { ...base, panelCount: 4, batteryCount: 2 };

    expect(dominatesModuleCounts(
      kitModuleCounts(fewerPanelsMoreBatteries),
      kitModuleCounts(dominated),
    )).toBe(true);
    expect(dominatesModuleCounts(
      kitModuleCounts(morePanelsFewerBatteries),
      kitModuleCounts(dominated),
    )).toBe(true);

    // Una opción ahorra paneles y la otra baterías: ninguna domina a la otra.
    expect(dominatesModuleCounts(
      kitModuleCounts(fewerPanelsMoreBatteries),
      kitModuleCounts(morePanelsFewerBatteries),
    )).toBe(false);
    expect(dominatesModuleCounts(
      kitModuleCounts(morePanelsFewerBatteries),
      kitModuleCounts(fewerPanelsMoreBatteries),
    )).toBe(false);
    expect(kitModuleCounts(base).inverters).toBe(1);
  });

  it('conserva ambas configuraciones no comparables y elimina las dominadas', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const fewerPanelsMoreBatteries = { ...base, panelCount: 3, batteryCount: 2 };
    const morePanelsFewerBatteries = { ...base, panelCount: 4, batteryCount: 1 };
    const dominated = { ...base, panelCount: 4, batteryCount: 2 };
    const frontier = paretoKitFrontier([
      dominated,
      fewerPanelsMoreBatteries,
      morePanelsFewerBatteries,
    ]);

    expect(frontier).toHaveLength(2);
    expect(frontier).toContain(fewerPanelsMoreBatteries);
    expect(frontier).toContain(morePanelsFewerBatteries);
    expect(frontier).not.toContain(dominated);
  });

  it('no duplica alternativas que usan exactamente la misma cantidad de módulos', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const sameCountsDifferentModels = {
      ...base,
      panel: { ...base.panel, id: 'same-count-panel-model' },
      battery: { ...base.battery, id: 'same-count-battery-model' },
      inverter: { ...base.inverter, id: 'same-count-inverter-model' },
    };
    expect(paretoKitFrontier([base, sameCountsDifferentModels])).toHaveLength(1);
  });
});

describe('recommend', () => {
  it('devuelve sólo configuraciones no dominadas por la cantidad de módulos', () => {
    const result = recommend(house(), catalog, params, 'normal');
    const kits = result.compatibleKits ?? (result.kit ? [result.kit] : []);
    expect(kits.length).toBeGreaterThan(0);
    expect(kits[0]).toEqual(result.kit);

    const countKeys = kits.map((kit) => {
      const counts = kitModuleCounts(kit);
      return [counts.panels, counts.batteries, counts.inverters].join('|');
    });
    expect(new Set(countKeys).size).toBe(countKeys.length);
    for (let i = 0; i < kits.length; i += 1) {
      for (let j = 0; j < kits.length; j += 1) {
        if (i === j) continue;
        expect(dominatesModuleCounts(kitModuleCounts(kits[i]), kitModuleCounts(kits[j]))).toBe(false);
      }
    }
  });

  it('devuelve un kit que la pantalla de resultado también da por bueno', () => {
    const { kit } = recommend(house(), catalog, params, 'normal');
    expect(kit).not.toBeNull();
    const household = householdForTier(house(), 'normal');
    const evaluation = evaluateSystem({
      household,
      system: {
        id: 's', householdProfileId: 'h', name: '', panelId: kit!.panel.id, panelCount: kit!.panelCount,
        batteryId: kit!.battery.id, batteryCount: kit!.batteryCount, inverterId: kit!.inverter.id,
        installationType: 'hybrid', params, origin: 'user', createdAt: '', updatedAt: '',
      },
      panel: kit!.panel, battery: kit!.battery, inverter: kit!.inverter,
    });
    const usual = evaluation.behaviors.usual;
    const blackout = usual.blackout;
    expect(kit!.blackoutAssessment).toBeDefined();
    expect(kit!.blackoutAssessment).toMatchObject({
      passed: blackout.balanceValid && !hasUnservedEnergy(blackout.unservedKwh) && blackout.cookingMealsUnmet === 0,
      coverage: blackout.coverage,
      unservedKwh: blackout.unservedKwh,
      cookingMealsUnmet: blackout.cookingMealsUnmet,
      balanceValid: blackout.balanceValid,
    });
    expect(hasUnservedEnergy(usual.unservedKwhWorst)).toBe(false);
    expect(usual.balanceValid).toBe(true);
    expect(usual.energySustainable).toBe(true);
    expect(usual.cookingMealsUnmetWorst).toBe(0);
  });

  it('una potencia estimada no se presenta como una ficha plenamente verificada', () => {
    // Suficiente consumo energético para que el banco candidato no quede
    // sobredimensionado; esta prueba aísla la etiqueta de verificación de potencia.
    const knownProfile = house({ appliances: [appliance({ hoursPerDay: 24 })], activities: [] });
    const estimatedProfile = { ...knownProfile, appliances: [{ ...knownProfile.appliances[0], instantaneousPowerSource: 'estimated' as const }] };
    expect(recommend(knownProfile, catalog, params, 'normal').kit?.status).toBe('partial');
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

  it('conserva la marca de equipo sintético al guardar y recargar el catálogo', () => {
    const state = createInitialState();
    state.inverters.unshift({ ...DEMO_INVERTERS[0] });
    saveState(state);
    const loaded = loadState();
    expect(loaded.inverters.find((item) => item.id === DEMO_INVERTERS[0].id)?.isDemo).toBe(true);
  });

  it('al recargar, los equipos verificados no pasan a ser plantillas', () => {
    const state = withCatalogEquipment(createInitialState());
    state.panels[0].isReference = true; // versión antigua con ficha mal marcada
    saveState(state);
    const loaded = loadState();
    expect(loaded.panels[0].id).toBe(state.panels[0].id);
    expect(loaded.panels.filter((p) => p.id.startsWith('ver-')).some((p) => p.isReference)).toBe(false);
    expect(loaded.inverters.filter((i) => i.id.startsWith('ref-')).every((i) => i.isReference)).toBe(true);
    expect(loaded.inverters.find((item) => item.id === 'demo-inv-600')?.isReference).toBe(false);
    // El catálogo de prueba sobrevive a la persistencia y sigue siendo utilizable.
    const reloadedKit = recommend(createQuickHouseholdProfile('essential'), loaded, params, 'essential').kit;
    expect(reloadedKit).not.toBeNull();
    expect(reloadedKit!.inverter.isDemo).toBe(true);
  });

  it('indica qué equipos deja fuera cada nivel', () => {
    expect(recommend(house(), catalog, params, 'essential').excluded).toHaveLength(1);
  });

  it('no impone un tope de potencia al inversor del nivel esencial', () => {
    const essentialHouse = house({
      appliances: [
        appliance({
          id: 'nevera',
          voltage: 220,
          powerW: 150,
          hoursPerDay: 24,
          schedule: 'both',
          priority: 'critical',
          surgeFactor: 3,
          usage: { kind: 'continuous', dailyKwh: 1.2 },
        }),
        // Consumo adicional diurno: permite comprobar el límite de batería
        // sin imponer un tope artificial a la potencia del inversor.
        appliance({ id: 'day-load', voltage: 220, powerW: 400, hoursPerDay: 12, schedule: 'day', priority: 'critical' }),
      ],
      activities: [],
      night: { essentialIds: ['nevera'] },
    });
    const result = recommend(essentialHouse, {
      panels: DEMO_PANELS,
      batteries: DEMO_BATTERIES,
      inverters: DEMO_INVERTERS.filter((item) => item.ratedW > 1000),
    }, params, 'essential');

    expect(result.kit).not.toBeNull();
    expect(result.kit!.inverter.ratedW).toBeGreaterThan(1000);
    expect(result.kit!.inverter.isDemo).toBe(true);
  });

  it('el nivel esencial conserva todas las comidas cuando no hay alternativa para cocinar', () => {
    const profile = householdForTier(house(), 'essential');
    expect(profile.activities.map(({ id }) => id)).toEqual(['breakfast', 'lunch', 'dinner']);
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
    ['con alternativa', house({ cooking: { ...DEFAULT_COOKING, hasAlternativeFuel: true, substitution: 'fuel-first' } }), 0],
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

  it.each(variants)('encuentra la misma frontera de configuraciones que la fuerza bruta (%s)', (_name, household, gridChargerW) => {
    const small = {
      panels: VERIFIED_PANELS.filter((panel) => panel.imppA < 18),
      batteries: VERIFIED_BATTERIES.filter((battery) => battery.id === 'ver-batt-must-5'),
      inverters: VERIFIED_INVERTERS.filter((i) => i.id === 'ver-inv-growatt-5').map((i) => ({ ...i, gridChargerW })),
    };
    // El nivel «normal» recibe la casa completa de este test. La fuerza bruta
    // evalúa todos los candidatos válidos; el recomendador debe devolver la
    // misma frontera no dominada, no sólo el mínimo de una puntuación escalar.
    const complete = {
      ...household,
      appliances: [
        ...household.appliances.map((a) => ({ ...a, priority: 'critical' as const })),
        appliance({ id: 'daily-load', voltage: 220, powerW: 350, hoursPerDay: 12, schedule: 'day', priority: 'critical' }),
      ],
    };
    const weight = createKitSelectionPriority(small, params);
    const { meets } = createRequirement(complete, params, false);
    const bruteValid: Kit[] = [];
    for (const { base, panelCounts } of electricalCandidates(complete, small, params, weight)) {
      for (const panelCount of panelCounts) {
        const candidate = { ...base, panelCount };
        if (meets(candidate)) bruteValid.push(candidate);
      }
    }
    const expected = paretoKitFrontier(bruteValid);
    const result = recommend(complete, small, params, 'normal');
    const found = result.compatibleKits ?? (result.kit ? [result.kit] : []);
    const countKeys = (kits: Kit[]) => kits
      .map((kit) => {
        const counts = kitModuleCounts(kit);
        return [counts.panels, counts.batteries, counts.inverters].join('|');
      })
      .sort();

    expect(expected.length).toBeGreaterThan(0);
    expect(countKeys(found)).toEqual(countKeys(expected));
  }, 60_000);

  it('prioriza el menor almacenamiento utilizable aunque el banco grande sea mucho más barato', () => {
    const [panel] = VERIFIED_PANELS;
    const [inverter] = VERIFIED_INVERTERS;
    const [base] = VERIFIED_BATTERIES;
    const smallBattery = { ...base, id: 'test-small-battery', nominalKwh: 5.12, price: 5000, currency: 'USD' as const };
    const largeBattery = { ...base, id: 'test-large-battery', nominalKwh: 10.24, price: 1, currency: 'USD' as const };
    const priority = createKitSelectionPriority({ panels: [panel], batteries: [smallBattery, largeBattery], inverters: [inverter] }, params);
    const smallKit: Kit = { panel, panelCount: 5, battery: smallBattery, batteryCount: 1, inverter };
    const largeKit: Kit = { ...smallKit, battery: largeBattery };
    expect(priority(smallKit)).toBeLessThan(priority(largeKit));
  });

  it('informa la carga posible desde red sin rebajar el mínimo energético solar', () => {
    const panel = VERIFIED_PANELS.find((item) => item.powerW === 420)!;
    const battery = VERIFIED_BATTERIES.find((item) => item.id === 'ver-batt-must-5')!;
    const inverter = VERIFIED_INVERTERS.find((item) => item.id === 'ver-inv-srne-10')!;
    const kit: Kit = { panel, panelCount: 6, battery, batteryCount: 1, inverter };
    const balance = assessBatteryBalance(house(), params, kit);
    const withoutGridCharge = assessBatteryBalance(house(), params, {
      ...kit,
      inverter: { ...inverter, gridChargerA: undefined, gridChargerW: undefined },
    });

    expect(balance.estimatedGridChargeDailyKwh).toBeGreaterThan(0);
    expect(balance.requiredPvDailyKwh).toBeCloseTo(withoutGridCharge.requiredPvDailyKwh, 9);
    expect(balance.minimumPvPanelCount).toBe(withoutGridCharge.minimumPvPanelCount);
  });

  it('marca fuera del límite estándar de una jornada un banco de cinco MUST de 10,24 kWh con sólo 2,1 kWp', () => {
    const panel = VERIFIED_PANELS.find((item) => item.powerW === 420)!;
    const battery = VERIFIED_BATTERIES.find((item) => item.id === 'ver-batt-must-10')!;
    const inverter = VERIFIED_INVERTERS.find((item) => item.id === 'ver-inv-srne-10')!;
    const balance = assessBatteryBalance(house(), params, {
      panel, panelCount: 5, battery, batteryCount: 5, inverter,
    });

    expect(balance.usableAcStorageKwh).toBeGreaterThan(balance.targetDailyKwh);
    expect(balance.nightStorageRatio).toBeGreaterThan(2);
    expect(balance.dailyStorageRatio).toBeGreaterThan(1);
    expect(balance.withinStorageReference).toBe(false);
    expect(balance.estimatedPvDailyKwh).toBeCloseTo(2.1 * params.hsp * params.systemEfficiency, 6);
    expect(balance.preferred).toBe(false);
  });
});
