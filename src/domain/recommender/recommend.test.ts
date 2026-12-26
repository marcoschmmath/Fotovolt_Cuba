import { withCatalogEquipment } from '../catalog/equipmentDefaults';
import { createEssentialHouseholdProfile } from '../household/quickProfiles';
import { DEMO_BATTERIES, DEMO_INVERTERS, DEMO_PANELS } from '../catalog/demoEquipment';
import { POWER_STATIONS } from '../catalog/powerStations';
import type { Offer } from '../catalog/offers';
import { equipmentIdsWithOffersInProvince, equipmentIdsWithTestOffersInProvince } from '../catalog/showcase';
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { kitPrices } from './kitPrice';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from '../catalog/verifiedEquipment';
import { systemParams } from '../system/types';
import { DEFAULT_COOKING, cookingActivities, defaultCookingActivities, type HouseholdProfile } from '../household/types';
import { householdForTier } from '../household/tiers';
import { createInitialState, loadState, saveState } from '../persistence/storage';
import { evaluateSystem, hasUnservedEnergy } from '../simulator/scenarioGrid';
import { electricalDemand, householdEnergySummary } from '../calculator/loads';
import { batteryPack } from '../calculator/battery';
import { createPvDailyYieldEstimator } from '../calculator/pv';
import { appliance } from '../../test/fixtures';
import { assessBatteryBalance, createKitSelectionPriority, createRecommendationSequence, dominatesKitParetoMetrics, electricalCandidates, eligibleCatalog, evaluateCommercialKitOffers, kitParetoMetrics, paretoKitFrontier, recommend, recommendationRequiresBlackout } from './recommend';
import { createRequirement, type Kit } from './meets';
import { findElectricalAlternatives } from '../calculator/compatibilityAlternatives';
import type { SystemConfiguration } from '../system/types';
import type { CommercialKit } from '../catalog/commercialKits';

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

describe('estaciones de energía portátiles', () => {
  it('puede recomendar una estación aunque no haya baterías ni inversores sueltos en el catálogo', () => {
    const conventional = recommend(house(), catalog, params, 'normal').kit!;
    const batteryMultiplier = conventional.batteryCount;
    const station = {
      id: 'station-only-catalog',
      brand: 'Test',
      model: 'Portable unit',
      battery: {
        ...conventional.battery,
        id: 'station-only-battery',
        nominalKwh: conventional.battery.nominalKwh * batteryMultiplier,
        capacityAh: conventional.battery.capacityAh * batteryMultiplier,
        maxChargeW: conventional.battery.maxChargeW * batteryMultiplier,
        maxDischargeW: conventional.battery.maxDischargeW * batteryMultiplier,
        maxDischargeA: (conventional.battery.maxDischargeA ?? 0) * batteryMultiplier,
        isReference: false,
      },
      inverter: {
        ...conventional.inverter,
        id: 'station-only-inverter',
        mppt: conventional.inverter.mppt.map((mppt) => ({ ...mppt })),
        isReference: false,
        acVoltages: [110, 220] as Array<110 | 220>,
      },
      isReference: false,
    };
    const result = recommend(house(), {
      panels: [conventional.panel],
      batteries: [],
      inverters: [],
      powerStations: [station],
    }, params, 'normal');
    expect(result.kit?.powerStation?.id).toBe(station.id);
    expect(result.simulations).toBeGreaterThan(0);
  });

  it('acepta una estación sólo cuando batería, salida AC y MPPT tienen datos verificables', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const station = {
      id: 'station-eligible',
      brand: 'Demo',
      model: 'Station',
      battery: { ...base.battery, id: 'station-eligible-battery', isReference: false },
      inverter: {
        ...base.inverter,
        id: 'station-eligible-inverter',
        isReference: false,
        mppt: base.inverter.mppt.map((mppt) => ({ ...mppt })),
        acVoltages: [110, 220] as Array<110 | 220>,
      },
      isReference: false,
    };
    const result = eligibleCatalog({
      panels: [],
      batteries: [],
      inverters: [],
      powerStations: [station],
    });
    expect(result.powerStations).toEqual([station]);
    expect(eligibleCatalog({
      panels: [],
      batteries: [],
      inverters: [],
      powerStations: [{ ...station, inverter: { ...station.inverter, mppt: [] } }],
    }).powerStations).toEqual([]);
  });
  it('conserva una estación compatible aunque un kit modular la domine en potencia nominal', () => {
    const household = house();
    const base = recommend(household, catalog, params, 'normal').kit!;
    const station = {
      id: 'station-visible-alternative',
      brand: 'Test',
      model: 'Portable unit',
      battery: {
        ...base.battery,
        id: 'station-visible-battery',
        nominalKwh: base.battery.nominalKwh * base.batteryCount,
        capacityAh: base.battery.capacityAh * base.batteryCount,
        maxChargeW: base.battery.maxChargeW * base.batteryCount,
        maxDischargeW: base.battery.maxDischargeW * base.batteryCount,
        maxDischargeA: (base.battery.maxDischargeA ?? 0) * base.batteryCount,
        isReference: false,
      },
      inverter: {
        ...base.inverter,
        id: 'station-visible-inverter',
        ratedW: base.inverter.ratedW + 1000,
        surgeW: base.inverter.surgeW + 2000,
        mppt: base.inverter.mppt.map((mppt) => ({ ...mppt })),
        isReference: false,
      },
      isReference: false,
    };
    const result = recommend(household, { ...catalog, powerStations: [station] }, params, 'normal');
    const stationKit = result.compatibleKits?.find((kit) => kit.powerStation?.id === station.id);

    expect(result.kit?.powerStation).toBeUndefined();
    expect(stationKit).toBeDefined();
    expect(dominatesKitParetoMetrics(
      kitParetoMetrics(base, params),
      kitParetoMetrics(stationKit!, params),
    )).toBe(true);
  });

  it('conserva una estación cuya capacidad fija supera el consumo diario si cumple las cargas', () => {
    const station = POWER_STATIONS.find((item) => item.id === 'ecoflow-delta-2-max-us')!;
    const panel = DEMO_PANELS.find((item) => item.id === 'demo-panel-500-ecoflow')!;
    const smallDaytimeHouse = house({
      appliances: [appliance({
        id: 'small-day-load',
        name: 'Pequeña carga diurna',
        voltage: 110,
        powerW: 50,
        hoursPerDay: 5,
        schedule: 'day',
      })],
      night: { essentialIds: [] },
    });
    const energy = householdEnergySummary(smallDaytimeHouse, params);
    const pack = batteryPack(station.battery, 1, params);
    const usableAcKwh = pack.usableKwh * pack.dischargeEff * station.inverter.efficiency;

    // La cota de una jornada daría cero módulos para una batería externa,
    // pero la estación es indivisible y su capacidad no se puede reducir.
    expect(usableAcKwh).toBeGreaterThan(energy.dailyKwh);
    const result = recommend(smallDaytimeHouse, {
      panels: [panel],
      batteries: [],
      inverters: [],
      powerStations: [station],
    }, params, 'essential');

    expect(result.kit?.powerStation?.id).toBe(station.id);
    expect(result.kit?.batteryCount).toBe(1);
    expect(result.kit?.panel.id).toBe(panel.id);
  });

  it('no recomienda la DELTA 2 Max si la reserva nocturna estimada supera su batería útil', () => {
    const station = POWER_STATIONS.find((item) => item.id === 'ecoflow-delta-2-max-us')!;
    const panel = DEMO_PANELS.find((item) => item.id === 'demo-panel-500-ecoflow')!;
    const essentialHouse = createEssentialHouseholdProfile();
    const energy = householdEnergySummary(essentialHouse, params);
    const pack = batteryPack(station.battery, 1, params);
    const usableAcKwh = pack.usableKwh * pack.dischargeEff * station.inverter.efficiency;

    expect(energy.nightKwh).toBeGreaterThan(usableAcKwh);
    const result = recommend(essentialHouse, {
      panels: [panel],
      batteries: [],
      inverters: [],
      powerStations: [station],
    }, params, 'essential');

    expect(result.kit).toBeNull();
    expect(result.reason).toContain('no se ha encontrado una combinación');
  });
});

describe('alternativas de compatibilidad eléctrica', () => {
  it('propone una estación completa como sustitución, sin separar sus componentes', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const panel = { ...base.panel, isDemo: false, isReference: false };
    const battery = { ...base.battery, isDemo: false, isReference: false };
    const inverter = { ...base.inverter, isDemo: false, isReference: false };
    const stationBattery = {
      ...battery,
      id: 'station-replacement-battery',
      nominalKwh: battery.nominalKwh * base.batteryCount,
      capacityAh: battery.capacityAh * base.batteryCount,
      maxChargeW: battery.maxChargeW * base.batteryCount,
      maxDischargeW: battery.maxDischargeW * base.batteryCount,
      maxDischargeA: (battery.maxDischargeA ?? 0) * base.batteryCount,
    };
    const stationInverter = { ...inverter, id: 'station-replacement-inverter', mppt: inverter.mppt.map((item) => ({ ...item })) };
    const station = {
      id: 'station-replacement',
      brand: 'Station',
      model: 'All-in-one',
      battery: stationBattery,
      inverter: stationInverter,
      provisionalSpecs: true,
      isDemo: false,
    };
    const system: SystemConfiguration = {
      id: 'system-modular',
      householdProfileId: 'h',
      name: 'Sistema modular',
      panelId: panel.id,
      panelCount: base.panelCount,
      batteryId: battery.id,
      batteryCount: base.batteryCount,
      inverterId: inverter.id,
      installationType: 'hybrid',
      params,
      origin: 'user',
      createdAt: '',
      updatedAt: '',
    };
    const alternatives = findElectricalAlternatives({
      household: house(),
      system,
      panel,
      battery,
      inverter,
      panels: [panel],
      batteries: [battery],
      inverters: [inverter],
      powerStations: [station],
      params,
    });
    const replacement = alternatives.find((item) => item.kind === 'powerStation');

    expect(replacement).toBeDefined();
    expect(replacement?.changes.powerStationId).toBe(station.id);
    expect(replacement?.changes.batteryId).toBe(station.battery.id);
    expect(replacement?.changes.inverterId).toBe(station.inverter.id);
    expect(replacement?.changes.batteryCount).toBe(1);
    expect(replacement?.provisional).toBe(true);
  });

  it('puede recomendar un inversor anunciado localmente marcado como provisional, pero no uno sintético', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const panel = { ...base.panel, isDemo: false, isReference: false };
    const battery = {
      ...base.battery,
      maxDischargeW: 20_000,
      maxDischargeA: 300,
      isDemo: false,
      isReference: false,
    };
    const selectedInverter = {
      ...base.inverter,
      id: 'selected-inverter-5kw',
      ratedW: 5000,
      maxDischargeA: 100,
      surgeW: 16000,
      surgeSeconds: 5,
      isDemo: false,
      isReference: false,
    };
    const provisionalCandidate = {
      ...selectedInverter,
      id: 'advertised-provisional-inverter',
      brand: 'MUST',
      model: '6 kW anunciado · modelo por confirmar',
      ratedW: 8000,
      maxDischargeA: 200,
      isDemo: true,
      note: 'DATOS PROVISIONALES PARA PRUEBAS: ficha incompleta; confirmar placa.',
    };
    const syntheticCandidate = {
      ...provisionalCandidate,
      id: 'synthetic-demo-inverter',
      note: 'FICHA SINTÉTICA TEMPORAL: equipo creado sólo para pruebas.',
    };
    const household = house({
      appliances: [appliance({
        id: 'large-load',
        name: 'Carga elevada',
        voltage: 220,
        powerW: 5500,
        hoursPerDay: 2,
        schedule: 'both',
        priority: 'critical',
        surgeFactor: 1,
        dutyCycle: 1,
      })],
      activities: [],
    });
    const system: SystemConfiguration = {
      id: 'partial-repair-system',
      householdProfileId: household.id,
      name: 'Kit de prueba',
      panelId: panel.id,
      panelCount: base.panelCount,
      batteryId: battery.id,
      batteryCount: base.batteryCount,
      inverterId: selectedInverter.id,
      installationType: 'hybrid',
      params,
      origin: 'user',
      createdAt: '',
      updatedAt: '',
    };
    const alternatives = findElectricalAlternatives({
      household,
      system,
      panel,
      battery,
      inverter: selectedInverter,
      panels: [panel],
      batteries: [battery],
      inverters: [selectedInverter, provisionalCandidate, syntheticCandidate],
      params,
    });
    const inverterReplacement = alternatives.find((item) => item.kind === 'inverter');

    expect(inverterReplacement).toBeDefined();
    expect(inverterReplacement?.changes.inverterId).toBe(provisionalCandidate.id);
    expect(inverterReplacement?.provisional).toBe(true);
    expect(alternatives.some((item) => item.changes.inverterId === syntheticCandidate.id)).toBe(false);
  });

  it('propone una cantidad menor de los mismos paneles cuando resuelve el límite de entrada PV', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const panel = {
      ...base.panel,
      id: 'panel-200w-partial-check',
      powerW: 200,
      vmppV: 20,
      imppA: 10,
      vocV: 24,
      iscA: 11,
      tempCoeffVoc: -0.00275,
      tempCoeffPmpp: -0.0035,
      noct: 45,
      isDemo: false,
      isReference: false,
    };
    const battery = {
      ...base.battery,
      nominalV: 48,
      maxDischargeW: 7680,
      maxDischargeA: 150,
      isDemo: false,
      isReference: false,
    };
    const inverter = {
      ...base.inverter,
      id: 'inverter-limited-pv-input',
      ratedW: 5000,
      surgeW: 10000,
      surgeSeconds: 5,
      maxPvInputW: 1600,
      maxPvVoltageV: 250,
      mppt: [{ minVoltageV: 50, maxVoltageV: 250, maxCurrentA: 15, maxPowerW: 1600 }],
      batteryVoltageV: 48,
      acVoltages: [110, 220] as Array<110 | 220>,
      isDemo: false,
      isReference: false,
    };
    const household = house({
      appliances: [appliance({
        id: 'small-load',
        name: 'Carga pequeña',
        voltage: 220,
        powerW: 100,
        hoursPerDay: 4,
        schedule: 'both',
        surgeFactor: 1,
        dutyCycle: 1,
      })],
      activities: [],
    });
    const system: SystemConfiguration = {
      id: 'panel-count-repair',
      householdProfileId: household.id,
      name: 'Kit con demasiada entrada PV',
      panelId: panel.id,
      panelCount: 10,
      batteryId: battery.id,
      batteryCount: 1,
      inverterId: inverter.id,
      installationType: 'hybrid',
      params,
      origin: 'user',
      createdAt: '',
      updatedAt: '',
    };

    const alternatives = findElectricalAlternatives({
      household,
      system,
      panel,
      battery,
      inverter,
      panels: [panel],
      batteries: [battery],
      inverters: [inverter],
      params,
      maxPanels: 20,
    });
    const adjustment = alternatives.find((item) => item.kind === 'panel-count');

    expect(adjustment).toBeDefined();
    expect(adjustment?.changes.panelCount).toBe(8);
    expect(adjustment?.title).toBe('Ajustar a 8 paneles');
    expect(adjustment?.detail).toContain('8 ×');
    expect(adjustment?.detail).toContain('1.600 Wp');
  });

  it('no conserva componentes de un sistema modular que no estén ofrecidos en la provincia', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const panel = { ...base.panel, isDemo: false, isReference: false };
    const battery = { ...base.battery, isDemo: false, isReference: false };
    const inverter = { ...base.inverter, isDemo: false, isReference: false };
    const system: SystemConfiguration = {
      id: 'system-out-of-province',
      householdProfileId: 'h',
      name: 'Sistema fuera de provincia',
      panelId: panel.id,
      panelCount: base.panelCount,
      batteryId: battery.id,
      batteryCount: base.batteryCount,
      inverterId: inverter.id,
      installationType: 'hybrid',
      params,
      origin: 'user',
      createdAt: '',
      updatedAt: '',
    };
    const alternatives = findElectricalAlternatives({
      household: house(),
      system,
      panel,
      battery,
      inverter,
      panels: [panel],
      batteries: [],
      inverters: [inverter],
      powerStations: [],
      params,
    });
    expect(alternatives).toEqual([]);
  });
});

describe('electricalDemand', () => {
  it('la prueba de 24 h solo es obligatoria cuando se solicita explícitamente', () => {
    expect(recommendationRequiresBlackout('blackout', false)).toBe(false);
    expect(recommendationRequiresBlackout('normal', false)).toBe(false);
    expect(recommendationRequiresBlackout('essential', true)).toBe(true);
  });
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

describe('frontera de Pareto física y económica', () => {
  function pricedKit(base: Kit, options: {
    panelW: number; panelCount: number; panelPrice: number;
    batteryKwh: number; batteryCount: number; batteryPrice: number;
    inverterW: number; inverterPrice: number;
  }) {
    const suffix = [
      options.panelW, options.panelCount, options.panelPrice,
      options.batteryKwh, options.batteryCount, options.batteryPrice,
      options.inverterW, options.inverterPrice,
    ].join('-');
    const kit: Kit = {
      ...base,
      panel: { ...base.panel, id: `pareto-panel-${suffix}`, powerW: options.panelW },
      panelCount: options.panelCount,
      battery: { ...base.battery, id: `pareto-battery-${suffix}`, nominalKwh: options.batteryKwh },
      batteryCount: options.batteryCount,
      inverter: { ...base.inverter, id: `pareto-inverter-${suffix}`, ratedW: options.inverterW },
    };
    const date = '2026-12-21';
    const offers: Offer[] = [
      { equipmentId: kit.panel.id, seller: 'Paneles', price: options.panelPrice, currency: 'USD', date, provinces: [] },
      { equipmentId: kit.battery.id, seller: 'Baterías', price: options.batteryPrice, currency: 'USD', date, provinces: [] },
      { equipmentId: kit.inverter.id, seller: 'Inversores', price: options.inverterPrice, currency: 'USD', date, provinces: [] },
    ];
    return { kit, offers };
  }

  const metricsFor = (candidate: ReturnType<typeof pricedKit>) => {
    const [price] = kitPrices(candidate.kit, candidate.offers);
    return kitParetoMetrics(candidate.kit, params, price);
  };

  it('elimina un kit cuando otro usa menos capacidad física y no cuesta más', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const compact = pricedKit(base, {
      panelW: 400, panelCount: 3, panelPrice: 100,
      batteryKwh: 5.12, batteryCount: 1, batteryPrice: 400,
      inverterW: 3000, inverterPrice: 500,
    });
    const oversized = pricedKit(base, {
      panelW: 500, panelCount: 4, panelPrice: 130,
      batteryKwh: 10.24, batteryCount: 1, batteryPrice: 600,
      inverterW: 5000, inverterPrice: 700,
    });
    const compactMetrics = metricsFor(compact);
    const oversizedMetrics = metricsFor(oversized);
    const offers = [...compact.offers, ...oversized.offers];

    expect(dominatesKitParetoMetrics(compactMetrics, oversizedMetrics)).toBe(true);
    expect(paretoKitFrontier([oversized.kit, compact.kit], params, offers)).toEqual([compact.kit]);
  });

  it('conserva el intercambio entre menor tamaño físico y menor precio', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const smallerMoreExpensive = pricedKit(base, {
      panelW: 400, panelCount: 3, panelPrice: 300,
      batteryKwh: 5.12, batteryCount: 1, batteryPrice: 900,
      inverterW: 3000, inverterPrice: 900,
    });
    const largerCheaper = pricedKit(base, {
      panelW: 500, panelCount: 4, panelPrice: 150,
      batteryKwh: 8.0, batteryCount: 1, batteryPrice: 500,
      inverterW: 5000, inverterPrice: 400,
    });
    const a = metricsFor(smallerMoreExpensive);
    const b = metricsFor(largerCheaper);
    const offers = [...smallerMoreExpensive.offers, ...largerCheaper.offers];

    expect(a.price!.amount).toBeGreaterThan(b.price!.amount);
    expect(dominatesKitParetoMetrics(a, b)).toBe(false);
    expect(dominatesKitParetoMetrics(b, a)).toBe(false);
    expect(paretoKitFrontier([smallerMoreExpensive.kit, largerCheaper.kit], params, offers)).toHaveLength(2);
  });

  it('usa el precio para resolver kits de igual tamaño físico', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const cheap = pricedKit(base, {
      panelW: 450, panelCount: 4, panelPrice: 100,
      batteryKwh: 5.12, batteryCount: 1, batteryPrice: 400,
      inverterW: 5000, inverterPrice: 500,
    });
    const expensive = pricedKit(base, {
      panelW: 450, panelCount: 4, panelPrice: 150,
      batteryKwh: 5.12, batteryCount: 1, batteryPrice: 550,
      inverterW: 5000, inverterPrice: 650,
    });
    expect(dominatesKitParetoMetrics(
      metricsFor(cheap),
      metricsFor(expensive),
    )).toBe(true);
    expect(paretoKitFrontier([expensive.kit, cheap.kit], params, [...expensive.offers, ...cheap.offers])).toEqual([cheap.kit]);
  });

  it('no compara costes entre monedas distintas ni cuando sólo uno de los kits tiene precio', () => {
    const base = recommend(house(), catalog, params, 'normal').kit!;
    const usd = pricedKit(base, {
      panelW: 450, panelCount: 4, panelPrice: 100,
      batteryKwh: 5.12, batteryCount: 1, batteryPrice: 400,
      inverterW: 5000, inverterPrice: 500,
    });
    const cup = {
      kit: usd.kit,
      offers: usd.offers.map((offer) => ({ ...offer, price: offer.price! * 500, currency: 'CUP' as const })),
    };
    const unpriced = {
      kit: usd.kit,
      offers: [],
    };
    expect(dominatesKitParetoMetrics(metricsFor(usd), metricsFor(cup))).toBe(false);
    expect(dominatesKitParetoMetrics(metricsFor(usd), metricsFor(unpriced))).toBe(false);
  });
});
describe('recommend', () => {
  it('devuelve sólo configuraciones no dominadas por capacidad física y precio comparable', () => {
    const result = recommend(house(), catalog, params, 'normal');
    const kits = result.compatibleKits ?? (result.kit ? [result.kit] : []);
    expect(kits.length).toBeGreaterThan(0);
    expect(kits[0]).toEqual(result.kit);

    const metrics = kits.map((kit) => kitParetoMetrics(kit, params, kit.prices?.length === 1 ? kit.prices[0] : undefined));
    const metricKeys = metrics.map((item) => [
      item.pvWp.toFixed(6),
      item.usableBatteryAcKwh.toFixed(6),
      item.inverterContinuousW,
      item.price?.currency ?? 'unknown',
      item.price?.amount.toFixed(6) ?? 'unknown',
    ].join('|'));
    expect(new Set(metricKeys).size).toBe(metricKeys.length);
    for (let i = 0; i < metrics.length; i += 1) {
      for (let j = 0; j < metrics.length; j += 1) {
        if (i === j) continue;
        expect(dominatesKitParetoMetrics(metrics[i], metrics[j])).toBe(false);
      }
    }
  });

  it('devuelve un kit que la pantalla de resultado también da por bueno', () => {
    const { kit } = recommend(house(), catalog, params, 'normal');
    expect(kit).not.toBeNull();
    const household = householdForTier(house(), 'normal');
    const system = {
      id: 's', householdProfileId: 'h', name: '', panelId: kit!.panel.id, panelCount: kit!.panelCount,
      batteryId: kit!.battery.id, batteryCount: kit!.batteryCount, inverterId: kit!.inverter.id,
      installationType: 'hybrid' as const, params, origin: 'user' as const, createdAt: '', updatedAt: '',
    };
    const evaluation = evaluateSystem({
      household,
      system,
      panel: kit!.panel, battery: kit!.battery, inverter: kit!.inverter,
    });
    const usual = evaluation.behaviors.usual;
    expect(Object.hasOwn(kit!, 'blackoutAssessment')).toBe(false);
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
    const reloadedKit = recommend(createEssentialHouseholdProfile(), loaded, params, 'essential').kit;
    expect(reloadedKit).not.toBeNull();
    expect(reloadedKit!.inverter.isDemo).toBe(true);
  });

  it('evalúa todos los equipos seleccionados independientemente del identificador histórico', () => {
    for (const tier of ['essential', 'normal', 'blackout'] as const) {
      expect(recommend(house(), catalog, params, tier).excluded).toEqual([]);
    }
  });

  it('la búsqueda de ajustes conserva todos los equipos seleccionados en la comprobación', () => {
    const selectedHousehold = house({
      appliances: [
        appliance({ id: 'nevera', name: 'Nevera', priority: 'critical', hoursPerDay: 24, schedule: 'both' }),
        appliance({ id: 'ac-1', name: 'Aire acondicionado 1', priority: 'discretionary', powerW: 1800, hoursPerDay: 8, schedule: 'night' }),
        appliance({ id: 'ac-2', name: 'Aire acondicionado 2', priority: 'discretionary', powerW: 1800, hoursPerDay: 8, schedule: 'night' }),
        appliance({ id: 'ac-3', name: 'Aire acondicionado 3', priority: 'discretionary', powerW: 1800, hoursPerDay: 8, schedule: 'night' }),
      ],
      activities: [],
      night: { essentialIds: ['nevera'] },
    });
    const emptyCatalog = { panels: [], batteries: [], inverters: [] };

    const regularTier = recommend(selectedHousehold, emptyCatalog, params, 'normal');
    const exactCheck = recommend(selectedHousehold, emptyCatalog, params, 'normal', {
      includeAllSelectedAppliances: true,
    });

    expect(regularTier.excluded).toEqual([]);
    expect(exactCheck.excluded).toEqual([]);

    const sequence = createRecommendationSequence(
      selectedHousehold,
      emptyCatalog,
      params,
      ['blackout'],
      true,
      { includeAllSelectedAppliances: true },
    );
    const alternative = sequence.next();
    expect(alternative?.tier).toBe('blackout');
    expect(alternative?.excluded).toEqual([]);
    expect(sequence.next()).toBeUndefined();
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
    const expected = paretoKitFrontier(bruteValid, params);
    const result = recommend(complete, small, params, 'normal');
    const found = result.compatibleKits ?? (result.kit ? [result.kit] : []);
    const metricKeys = (kits: Kit[]) => kits
      .map((kit) => {
        const metrics = kitParetoMetrics(kit, params);
        return [
          metrics.pvWp.toFixed(6),
          metrics.usableBatteryAcKwh.toFixed(6),
          metrics.inverterContinuousW,
          metrics.price?.currency ?? 'unknown',
          metrics.price?.amount.toFixed(6) ?? 'unknown',
        ].join('|');
      })
      .sort();

    expect(expected.length).toBeGreaterThan(0);
    expect(metricKeys(found)).toEqual(metricKeys(expected));
  }, 60_000);

  it('prioriza el menor almacenamiento utilizable por criterios físicos, sin precio en la ficha', () => {
    const [panel] = VERIFIED_PANELS;
    const [inverter] = VERIFIED_INVERTERS;
    const [base] = VERIFIED_BATTERIES;
    const smallBattery = { ...base, id: 'test-small-battery', nominalKwh: 5.12 };
    const largeBattery = { ...base, id: 'test-large-battery', nominalKwh: 10.24 };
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
    expect(balance.estimatedPvDailyDcKwh).toBeCloseTo(createPvDailyYieldEstimator(panel, inverter, params).dailyDcKwh(5), 12);
    expect(balance.preferred).toBe(false);
  });
});

describe('evaluación de kits comerciales cerrados', () => {
  it('simula cada paquete completo una vez y conserva sólo su frontera de Pareto', () => {
    const household = createEssentialHouseholdProfile();
    const base = recommend(household, catalog, params, 'essential').kit;
    expect(base).not.toBeNull();
    const offer = (id: string, kit: Kit): CommercialKit => ({
      id,
      type: 'commercial-kit',
      name: id,
      seller: 'Vendedor de prueba',
      status: 'sample',
      description: 'Fixture de test',
      provinces: ['camaguey'],
      kit,
    });
    const larger = {
      ...base!,
      panelCount: base!.panelCount + 1,
      batteryCount: base!.batteryCount + 1,
      inverter: { ...base!.inverter, ratedW: base!.inverter.ratedW + 1000 },
    };
    const result = evaluateCommercialKitOffers(
      household, params, 'essential',
      [offer('commercial-base', base!), offer('commercial-dominated', larger)],
      false,
      'camaguey',
    );
    expect(result.simulations).toBeGreaterThan(0);
    expect(result.recommendations.length).toBeGreaterThan(0);
    expect(result.recommendations.every(({ tier }) => tier === 'essential')).toBe(true);
    expect(result.recommendations.map(({ offer: item }) => item.id)).toContain('commercial-base');
    expect(result.recommendations.map(({ offer: item }) => item.id)).not.toContain('commercial-dominated');
  });


  it('mantiene ofertas idénticas de vendedores distintos para que se puedan comparar', () => {
    const household = createEssentialHouseholdProfile();
    const base = recommend(household, catalog, params, 'essential').kit!;
    const makeOffer = (id: string, seller: string): CommercialKit => ({
      id,
      type: 'commercial-kit',
      name: 'Mismo paquete',
      seller,
      status: 'sample',
      description: 'Fixture',
      provinces: ['camaguey'],
      kit: base,
    });
    const result = evaluateCommercialKitOffers(
      household,
      params,
      'essential',
      [makeOffer('same-package-a', 'Vendedor A'), makeOffer('same-package-b', 'Vendedor B')],
      false,
      'camaguey',
    );
    expect(result.recommendations.map(({ offer }) => offer.seller).sort()).toEqual(['Vendedor A', 'Vendedor B']);
  });

  it('no recomienda paquetes cerrados sin provincia coincidente', () => {
    const household = createEssentialHouseholdProfile();
    const base = recommend(household, catalog, params, 'essential').kit!;
    const offer: CommercialKit = {
      id: 'commercial-santiago', type: 'commercial-kit', name: 'Oferta Santiago',
      seller: 'Vendedor de prueba', status: 'sample', description: 'Fixture',
      provinces: ['santiago-de-cuba'], kit: base,
    };
    expect(evaluateCommercialKitOffers(household, params, 'essential', [offer], false, 'camaguey').recommendations).toHaveLength(0);
  });

  it('no acepta ofertas con un campo FV eléctricamente incompatible', () => {
    const household = createEssentialHouseholdProfile();
    const base = recommend(household, catalog, params, 'essential').kit!;
    const invalid = {
      ...base,
      panelCount: 999,
    };
    const offer: CommercialKit = {
      id: 'commercial-invalid-pv', type: 'commercial-kit', name: 'Inválido',
      seller: 'Vendedor de prueba', status: 'sample', description: 'Fixture', provinces: ['camaguey'],
      kit: invalid,
    };
    const result = evaluateCommercialKitOffers(household, params, 'essential', [offer], false, 'camaguey');
    expect(result.recommendations).toHaveLength(0);
    expect(result.simulations).toBe(0);
  });
});


describe('filtro provincial de equipos recomendables', () => {
  it('genera una estación EcoFlow en La Habana y una combinación DEMO aislada en Artemisa', () => {
    const lowDemandHouse = house({
      appliances: [appliance({
        id: 'nevera',
        name: 'Nevera pequeña',
        voltage: 110,
        powerW: 100,
        hoursPerDay: 18,
        schedule: 'both',
      })],
      night: { essentialIds: ['nevera'] },
    });
    const fullCatalog = {
      panels: [...DEMO_PANELS, ...VERIFIED_PANELS],
      batteries: [...DEMO_BATTERIES, ...VERIFIED_BATTERIES],
      inverters: [...DEMO_INVERTERS, ...VERIFIED_INVERTERS],
      powerStations: POWER_STATIONS,
    };
    const inProvince = (province: 'la-habana' | 'artemisa') => {
      const allowed = equipmentIdsWithOffersInProvince(province);
      return {
        panels: fullCatalog.panels.filter((item) => allowed.has(item.id)),
        batteries: fullCatalog.batteries.filter((item) => allowed.has(item.id)),
        inverters: fullCatalog.inverters.filter((item) => allowed.has(item.id)),
        powerStations: fullCatalog.powerStations.filter((item) => allowed.has(item.id)),
      };
    };

    const habana = recommend(lowDemandHouse, inProvince('la-habana'), params, 'essential');
    expect(habana.kit?.powerStation?.id).toBe('ecoflow-delta-2-max-us');
    expect(habana.kit?.panel.id).toBe('demo-panel-500-ecoflow');
    expect(habana.kit?.batteryCount).toBe(1);
    expect(habana.kit?.status).toBe('partial');

    const artemisa = recommend(lowDemandHouse, inProvince('artemisa'), params, 'essential');
    expect(artemisa.kit).not.toBeNull();
    expect(artemisa.kit?.powerStation).toBeUndefined();
    expect(artemisa.kit?.panel.id).toBe('demo-panel-300');
    expect(artemisa.kit?.battery.id).toBe('demo-batt-2-4');
    expect(artemisa.kit?.inverter.id).toBe('demo-inv-1000-enerlab');
    expect(inProvince('artemisa').powerStations).toEqual([]);
  });

  it('mantiene una recomendación mínima cuando la persona sólo necesita la nevera', () => {
    const baseHouse = createEssentialHouseholdProfile();
    const fridge = baseHouse.appliances.filter((item) => item.name === 'Nevera');
    expect(fridge).toHaveLength(1);
    const fridgeOnly: HouseholdProfile = {
      ...baseHouse,
      appliances: fridge,
      night: { essentialIds: [fridge[0].id] },
    };
    const station = POWER_STATIONS.find((item) => item.id === 'anker-solix-f3000-us')!;
    const panel = DEMO_PANELS.find((item) => item.id === 'demo-panel-500-ecoflow')!;
    const result = recommend(fridgeOnly, {
      panels: [panel],
      batteries: [],
      inverters: [],
      powerStations: [station],
    }, params, 'essential');

    expect(result.kit?.powerStation?.id).toBe(station.id);
    expect(result.kit?.panelCount).toBe(2);
    expect(result.kit?.status).toBe('partial');
  });

  it('recomienda un kit modular pequeño para una vivienda que sólo respalda la nevera', () => {
    const baseHouse = createEssentialHouseholdProfile();
    const fridge = baseHouse.appliances.filter((item) => item.name === 'Nevera');
    const fridgeOnly: HouseholdProfile = {
      ...baseHouse,
      appliances: fridge,
      night: { essentialIds: [fridge[0].id] },
    };
    const result = recommend(fridgeOnly, {
      panels: [DEMO_PANELS.find((item) => item.id === 'demo-panel-200')!],
      batteries: [DEMO_BATTERIES.find((item) => item.id === 'demo-batt-1-2')!],
      inverters: [DEMO_INVERTERS.find((item) => item.id === 'demo-inv-1000')!],
      powerStations: [],
    }, params, 'essential');

    expect(result.kit?.powerStation).toBeUndefined();
    expect(result.kit?.battery.id).toBe('demo-batt-1-2');
    expect(result.kit?.batteryCount).toBe(1);
    expect(result.kit?.inverter.id).toBe('demo-inv-1000');
    expect(result.kit?.panelCount).toBeGreaterThanOrEqual(3);
    expect(result.kit?.status).toBe('partial');
  });

  it('permite el perfil esencial completo con una estación de 2,56 kWh y dos paneles compatibles', () => {
    const station = POWER_STATIONS.find((item) => item.id === 'bluetti-apex-200-us')!;
    const panel = DEMO_PANELS.find((item) => item.id === 'demo-panel-500-ecoflow')!;
    const essentialHouse = createEssentialHouseholdProfile();
    const energy = householdEnergySummary(essentialHouse, params);
    const pack = batteryPack(station.battery, 1, params);
    const usefulAcKwh = pack.usableKwh * pack.dischargeEff * station.inverter.efficiency;

    expect(usefulAcKwh).toBeGreaterThan(energy.nightKwh);
    const result = recommend(essentialHouse, {
      panels: [panel],
      batteries: [],
      inverters: [],
      powerStations: [station],
    }, params, 'essential');

    expect(result.kit?.powerStation?.id).toBe(station.id);
    expect(result.kit?.panelCount).toBe(4);
    expect(result.kit?.status).toBe('partial');
  });

  it('incluye el catálogo provisional de La Habana al recomendar una selección ampliada de cargas', () => {
    const prepared = withCatalogEquipment(createInitialState());
    const allowed = equipmentIdsWithOffersInProvince('la-habana');
    const testOnly = equipmentIdsWithTestOffersInProvince('la-habana');
    const selected = <T extends { id: string; isDemo?: boolean }>(items: T[]) =>
      items.filter((item) => allowed.has(item.id)).map((item) =>
        testOnly.has(item.id) ? { ...item, isDemo: true } : item,
      );
    const habanaCatalog = {
      panels: selected(prepared.panels),
      batteries: selected(prepared.batteries),
      inverters: selected(prepared.inverters),
      powerStations: selected(prepared.powerStations),
    };

    // Estos modelos tienen ofertas QA en La Habana y deben llegar al motor,
    // aunque sean fichas provisionales marcadas como DEMO.
    expect(habanaCatalog.batteries.some((item) => item.id === 'post-batt-felicity-4-38')).toBe(true);
    expect(habanaCatalog.inverters.some((item) => item.id === 'post-inv-must-6')).toBe(true);
    expect(habanaCatalog.powerStations.some((item) => item.id === 'ecoflow-delta-2-max-us')).toBe(true);

    // house() contiene nevera, TV y arrocera: más cargas que la selección
    // esencial inicial. La provincia no se relaja y el catálogo sí se amplía.
    const result = recommend(house(), habanaCatalog, params, 'essential');

    expect(result.kit, result.reason ?? 'No se generó recomendación con equipos disponibles en La Habana').not.toBeNull();
    expect(result.compatibleKits?.length).toBeGreaterThan(0);
    expect(result.kit?.status).toBe('partial');
    expect(result.compatibleKits?.every((kit) => kit.status === 'partial')).toBe(true);
  });
});
