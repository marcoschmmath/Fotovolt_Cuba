import { describe, expect, it, vi } from 'vitest';
import { applianceVoltageRequirements, checkInverterCompatibility, checkInverterBank } from '../calculator/inverter';
import { DEMO_BATTERIES, DEMO_INVERTERS, DEMO_PANELS } from '../catalog/demoEquipment';
import { electricalDemand, householdEnergySummary } from '../calculator/loads';
import { batteryModuleDischargeW, effectiveMinSoc, maxBatteryCountForDailyConsumption } from '../calculator/battery';
import { checkBalancedArrayConfiguration } from '../calculator/pv';
import { appliance } from '../../test/fixtures';
import { recommenderCatalog, recommenderHouse, sampleKits } from '../../test/recommenderFixtures';
import { householdForTier } from '../household/tiers';
import type { HouseholdProfile } from '../household/types';
import { systemParams } from '../system/types';
import { createCandidateGenerator } from './candidateGeneration';
import { pvEnergySizing } from './pvSizing';
import { createRequirement, type Kit } from './meets';
import { electricalCandidates, recommendAll, RECOMMENDER_LIMITS, type CatalogInput } from './recommend';

vi.mock('../calculator/pv', async (importOriginal) => {
  const original = await importOriginal<typeof import('../calculator/pv')>();
  return { ...original, checkBalancedArrayConfiguration: vi.fn(original.checkBalancedArrayConfiguration) };
});

const params = systemParams();
const voltageBoundary = { ...recommenderCatalog.batteries[0], id: 'test-53.75v', nominalV: 53.75 };
const smallCatalog: CatalogInput = {
  panels: [recommenderCatalog.panels[1], { ...recommenderCatalog.panels[0], tempCoeffVoc: -0.001 }],
  batteries: [recommenderCatalog.batteries[0], voltageBoundary, { ...voltageBoundary, id: 'test-54.1v', nominalV: 54.1 }],
  inverters: recommenderCatalog.inverters.slice(1),
};

/** Enumeración exhaustiva acotada: sin índices ni comprobaciones precalculadas. */
function bruteForce(household: HouseholdProfile, catalog: CatalogInput, cost: (kit: Kit) => number) {
  const demand = electricalDemand(household, params);
  const energy = householdEnergySummary(household, params);
  const found = [];
  for (const panel of catalog.panels) {
    for (const inverter of catalog.inverters) {
      for (const battery of catalog.batteries) {
        const inverterEfficiency = inverter.efficiency > 0 ? inverter.efficiency : params.inverterEfficiency;
        const dischargeEfficiency = battery.dischargeEff > 0 ? battery.dischargeEff : params.batteryDischargeEff;
        const usable = 1 - effectiveMinSoc(params, battery);
        if (!(battery.nominalKwh > 0 && usable > 0 && inverterEfficiency > 0 && dischargeEfficiency > 0)) continue;
        const energyCount = energy.nightKwh > 0
          ? Math.ceil(energy.nightKwh * Math.max(0, params.autonomyDays) /
            (usable * dischargeEfficiency * inverterEfficiency * battery.nominalKwh) - 1e-10)
          : 1;
        const requiredAcW = (battery.maxDischargeA ?? 0) > 0 ? demand.continuousW : demand.peakW;
        const requiredDcW = requiredAcW > 0 ? requiredAcW / (dischargeEfficiency * inverterEfficiency) : 0;
        const moduleW = batteryModuleDischargeW(battery);
        const powerCount = requiredDcW > 0 && moduleW > 0
          ? Math.ceil(requiredDcW / moduleW - 1e-10)
          : 1;
        const minimumBatteryCount = Math.max(1, energyCount, powerCount);
        const maximumBatteryCount = Math.min(
          RECOMMENDER_LIMITS.maxBatteries,
          maxBatteryCountForDailyConsumption(energy.dailyKwh, battery, inverterEfficiency, params),
        );
        for (let batteryCount = minimumBatteryCount; batteryCount <= maximumBatteryCount; batteryCount += 1) {
          const base = { panel, inverter, battery, batteryCount };
          const energyFloor = pvEnergySizing(energy, panel, battery, inverter, params).minimumPanelCount;
          const panelCounts = [];
          for (let panelCount = energyFloor; panelCount <= RECOMMENDER_LIMITS.maxPanels; panelCount += 1) {
            if (checkBalancedArrayConfiguration(panel, inverter, panelCount, params).status !== 'verified') continue;
            if (checkInverterCompatibility({ ...base, panelCount, ...demand, ...applianceVoltageRequirements(household.appliances), params }).compatible) {
              panelCounts.push(panelCount);
            }
          }
          if (panelCounts.length) found.push({ base, panelCounts, lowerBound: cost({ ...base, panelCount: panelCounts[0] }) });
        }
      }
    }
  }
  return found.sort((a, b) => a.lowerBound - b.lowerBound);
}

const composition = (kit: Kit) => [
  { productId: kit.inverter.id, quantity: 1 },
  { productId: kit.battery.id, quantity: kit.batteryCount },
  { productId: kit.panel.id, quantity: kit.panelCount },
];

describe('generación eléctrica por restricciones', () => {
  it.each([220, 110] as const)('conserva candidatos y desempates para tensión %s', (voltage) => {
    const household = { ...recommenderHouse, appliances: recommenderHouse.appliances.map((item) => ({ ...item, voltage })) };
    const cost = ({ panelCount, batteryCount }: Kit) => panelCount + batteryCount;
    const actual = electricalCandidates(household, smallCatalog, params, cost);
    expect(actual.length).toBeGreaterThan(0);
    expect(actual).toEqual(bruteForce(household, smallCatalog, cost));
    expect(actual.some(({ base }) => base.battery.id === voltageBoundary.id)).toBe(true);
    expect(actual.every(({ base }) => base.battery.id !== 'test-54.1v')).toBe(true);
  });

  it('mantiene la batería y el inversor internos de cada estación como una pareja cerrada', () => {
    const candidate = electricalCandidates(recommenderHouse, recommenderCatalog, params, () => 0)[0]!;
    const base = candidate.base;
    const energy = householdEnergySummary(recommenderHouse, params);
    const inverterEfficiency = base.inverter.efficiency > 0 ? base.inverter.efficiency : params.inverterEfficiency;
    const dischargeEfficiency = base.battery.dischargeEff > 0 ? base.battery.dischargeEff : params.batteryDischargeEff;
    const usableFraction = 1 - effectiveMinSoc(params, base.battery);
    const usefulAcKwh = Math.min(energy.dailyKwh * 0.9, energy.nightKwh * 1.25);
    const stationBatteryKwh = usefulAcKwh / (usableFraction * dischargeEfficiency * inverterEfficiency);
    const requiredDcW = electricalDemand(recommenderHouse, params).continuousW /
      (dischargeEfficiency * inverterEfficiency);
    const station = {
      id: 'test-power-station',
      brand: 'Test',
      model: 'All-in-one',
      battery: {
        ...base.battery,
        id: 'test-power-station-battery',
        nominalKwh: stationBatteryKwh,
        capacityAh: stationBatteryKwh * 1000 / base.battery.nominalV,
        maxChargeW: Math.max(base.battery.maxChargeW * base.batteryCount, requiredDcW),
        maxDischargeW: Math.max(base.battery.maxDischargeW * base.batteryCount, requiredDcW * 1.2),
        maxDischargeA: Math.max(
          (base.battery.maxDischargeA ?? 0) * base.batteryCount,
          requiredDcW * 1.2 / base.battery.nominalV,
        ),
        isReference: false,
      },
      inverter: {
        ...base.inverter,
        id: 'test-power-station-inverter',
        mppt: base.inverter.mppt.map((mppt) => ({ ...mppt })),
        acVoltages: [...base.inverter.acVoltages],
        isReference: false,
      },
      isReference: false,
    };
    const catalog: CatalogInput = {
      panels: [base.panel],
      batteries: [base.battery],
      inverters: [base.inverter],
      powerStations: [station],
    };
    const candidates = electricalCandidates(recommenderHouse, catalog, params, () => 0);
    const stationCandidates = candidates.filter(({ base: candidateBase }) => candidateBase.powerStation?.id === station.id);
    expect(stationCandidates.length).toBeGreaterThan(0);
    expect(stationCandidates.every(({ base: candidateBase }) => (
      candidateBase.battery.id === station.battery.id &&
      candidateBase.inverter.id === station.inverter.id &&
      candidateBase.batteryCount === 1
    ))).toBe(true);
    const ordinaryCandidates = candidates.filter(({ base: candidateBase }) => !candidateBase.powerStation);
    expect(ordinaryCandidates.every(({ base: candidateBase }) => (
      candidateBase.battery.id !== station.battery.id &&
      candidateBase.inverter.id !== station.inverter.id
    ))).toBe(true);
  });
  it('mantiene el límite estricto de potencia del inversor aunque el MPPT acepte por tolerancia', () => {
    const [candidate] = electricalCandidates(recommenderHouse, recommenderCatalog, params, () => 0);
    const { panel, inverter, battery } = candidate.base;
    const count = candidate.panelCounts[0];
    const limited = { ...inverter, maxPvInputW: panel.powerW * count - 0.0000005 };
    expect(checkBalancedArrayConfiguration(panel, limited, count, params).status).toBe('verified');
    const catalog = { panels: [panel], batteries: [battery], inverters: [limited] };
    const actual = electricalCandidates(recommenderHouse, catalog, params, () => 0);
    expect(actual.every(({ panelCounts }) => !panelCounts.includes(count))).toBe(true);
  });

  it('calcula cada combinación FV a lo sumo una vez, aunque haya varios bancos', () => {
    const check = vi.mocked(checkBalancedArrayConfiguration);
    check.mockClear();
    expect(electricalCandidates(recommenderHouse, smallCatalog, params, () => 0).length).toBeGreaterThan(1);
    expect(check.mock.calls.length).toBeGreaterThan(0);
    const keys = check.mock.calls.map(([panel, inverter, count]) => JSON.stringify([panel.id, inverter.id, count]));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('reutiliza los strings al cambiar la demanda sin conservar los veredictos del banco', () => {
    const { panel, battery, inverter } = sampleKits(42, 1)[0];
    const household = {
      ...recommenderHouse,
      appliances: [
        ...recommenderHouse.appliances,
        appliance({ id: 'daytime-load', powerW: 250, hoursPerDay: 24, schedule: 'both', priority: 'critical', voltage: 220 }),
      ],
    };
    const catalog = { panels: [panel], batteries: [battery], inverters: [inverter] };
    const generate = createCandidateGenerator(params);
    const cost = () => 0;
    const check = vi.mocked(checkBalancedArrayConfiguration);
    check.mockClear();
    const first = generate(household, catalog, cost);
    expect(first.length).toBeGreaterThan(0);
    expect(check.mock.calls.length).toBeGreaterThan(0);
    check.mockClear();
    const overload = { ...recommenderHouse, appliances: [appliance({ powerW: inverter.ratedW, hoursPerDay: 24 })] };
    expect(generate(overload, catalog, cost)).toEqual([]);
    expect(generate(household, catalog, cost)).toEqual(first);
    expect(check).not.toHaveBeenCalled();
  });

  it('limita bancos estándar a una jornada de consumo en energía AC útil', () => {
    const candidates = electricalCandidates(recommenderHouse, smallCatalog, params, () => 0);
    const demand = electricalDemand(recommenderHouse, params);
    const energy = householdEnergySummary(recommenderHouse, params);
    for (const { base } of candidates) {
      const { battery, inverter, batteryCount } = base;
      const inverterEfficiency = inverter.efficiency > 0 ? inverter.efficiency : params.inverterEfficiency;
      const dischargeEfficiency = battery.dischargeEff > 0 ? battery.dischargeEff : params.batteryDischargeEff;
      const usable = 1 - effectiveMinSoc(params, battery);
      const targetDailyKwh = energy.dailyKwh;
      const energyCount = energy.nightKwh > 0
        ? Math.ceil(energy.nightKwh * Math.max(0, params.autonomyDays) /
          (usable * dischargeEfficiency * inverterEfficiency * battery.nominalKwh) - 1e-10)
        : 1;
      const requiredAcW = (battery.maxDischargeA ?? 0) > 0 ? demand.continuousW : demand.peakW;
      const requiredDcW = requiredAcW > 0 ? requiredAcW / (dischargeEfficiency * inverterEfficiency) : 0;
      const moduleW = batteryModuleDischargeW(battery);
      const powerCount = requiredDcW > 0 && moduleW > 0
        ? Math.ceil(requiredDcW / moduleW - 1e-10)
        : 1;
      const maximumUsefulCount = Math.min(
        RECOMMENDER_LIMITS.maxBatteries,
        maxBatteryCountForDailyConsumption(targetDailyKwh, battery, inverterEfficiency, params),
      );
      expect(batteryCount).toBeGreaterThanOrEqual(Math.max(1, energyCount, powerCount));
      expect(batteryCount).toBeLessThanOrEqual(maximumUsefulCount);
      expect(batteryCount).toBeLessThanOrEqual(RECOMMENDER_LIMITS.maxBatteries);
      if (targetDailyKwh > 0) {
        const usableAcStorageKwh = battery.nominalKwh * usable * dischargeEfficiency * inverterEfficiency * batteryCount;
        expect(usableAcStorageKwh).toBeLessThanOrEqual(targetDailyKwh + 1e-9);
      }
    }
  });

  it('excluye del kit estándar la carga >80 % aunque siga bajo la potencia continua nominal', () => {
    const baseline = electricalCandidates(recommenderHouse, recommenderCatalog, params, () => 0)[0];
    expect(baseline).toBeDefined();
    const demand = electricalDemand(recommenderHouse, params);
    const inverter = {
      ...baseline.base.inverter,
      ratedW: Math.ceil(demand.continuousW * 1.1),
    };
    expect(inverter.ratedW).toBeGreaterThan(demand.continuousW);
    expect(inverter.ratedW).toBeLessThan(demand.continuousW / 0.8);

    const diagnostics = checkInverterBank({
      ...baseline.base,
      inverter,
      ...demand,
      ...applianceVoltageRequirements(recommenderHouse.appliances),
      params,
    });
    expect(diagnostics.some((item) => item.code === 'INV_RATED' && item.level === 'error')).toBe(false);
    expect(diagnostics.some((item) => item.code === 'INV_CONTINUOUS_RESERVE' && item.level === 'warning')).toBe(true);

    const candidates = electricalCandidates(recommenderHouse, {
      panels: [baseline.base.panel],
      batteries: [baseline.base.battery],
      inverters: [inverter],
    }, params, () => 0);
    expect(candidates).toEqual([]);
  });

  it('descarta un banco desproporcionado antes de simularlo', () => {
    const baseBattery = recommenderCatalog.batteries[0];
    const oversized = {
      ...baseBattery,
      id: 'test-oversized-battery',
      nominalKwh: 100,
      capacityAh: 1000,
    };
    const candidates = electricalCandidates(recommenderHouse, {
      panels: [recommenderCatalog.panels[0]],
      batteries: [oversized],
      inverters: [recommenderCatalog.inverters[1]],
    }, params, () => 0);
    expect(candidates).toEqual([]);
  });

  it('limita los paneles al máximo de los dos mínimos energéticos antes de simular', () => {
    const candidates = electricalCandidates(recommenderHouse, {
      panels: [recommenderCatalog.panels[0]],
      batteries: [recommenderCatalog.batteries[0]],
      inverters: [recommenderCatalog.inverters[1]],
    }, params, () => 0);
    const energy = householdEnergySummary(recommenderHouse, params);
    for (const { base, panelCounts } of candidates) {
      const floor = pvEnergySizing(energy, base.panel, base.battery, base.inverter, params);
      expect(floor.minimumPanelCount).toBe(Math.max(
        floor.minimumPanelsForDailyLoad,
        floor.minimumPanelsForBatteryRecovery,
      ));
      expect(panelCounts.every((count) => count >= floor.minimumPanelCount)).toBe(true);
    }
  });

  it('calcula el máximo FV por fórmula y comprueba primero la configuración mayor', () => {
    const check = vi.mocked(checkBalancedArrayConfiguration);
    check.mockClear();
    electricalCandidates(recommenderHouse, { panels: [smallCatalog.panels[0]], batteries: [smallCatalog.batteries[0]], inverters: [smallCatalog.inverters[0]] }, params, () => 0);
    expect(check.mock.calls.length).toBeGreaterThan(0);
    const first = check.mock.calls[0]!;
    const maxByPower = Math.floor(first[1].maxPvInputW / first[0].powerW + 1e-9);
    expect(first[2]).toBe(Math.min(RECOMMENDER_LIMITS.maxPanels, maxByPower));
  });

  it('contrasta 256 kits sintéticos reproducibles con los validadores del simulador', () => {
    const samples = sampleKits(20261212, 256);
    const key = (kit: Kit) => JSON.stringify(composition(kit));
    const demand = electricalDemand(recommenderHouse, params);
    const energy = householdEnergySummary(recommenderHouse, params);
    const verdicts = samples.map((kit) => {
      const catalog = { panels: [kit.panel], batteries: [kit.battery], inverters: [kit.inverter] };
      const candidates = electricalCandidates(recommenderHouse, catalog, params, () => 0);
      const generated = new Set(candidates.flatMap(({ base, panelCounts }) => panelCounts.map((panelCount) => key({ ...base, panelCount }))));
      const verifiedArray = checkBalancedArrayConfiguration(kit.panel, kit.inverter, kit.panelCount, params).status === 'verified';
      // El generador calcula el mínimo por fórmula y explora hasta el menor
      // entre el límite de búsqueda residencial y una jornada de consumo útil.
      const inverterEfficiency = kit.inverter.efficiency > 0 ? kit.inverter.efficiency : params.inverterEfficiency;
      const dischargeEfficiency = kit.battery.dischargeEff > 0 ? kit.battery.dischargeEff : params.batteryDischargeEff;
      const usable = 1 - effectiveMinSoc(params, kit.battery);
      const energyCount = energy.nightKwh > 0
        ? Math.ceil(energy.nightKwh * Math.max(0, params.autonomyDays) /
          (usable * dischargeEfficiency * inverterEfficiency * kit.battery.nominalKwh) - 1e-10)
        : 1;
      const requiredAcW = (kit.battery.maxDischargeA ?? 0) > 0 ? demand.continuousW : demand.peakW;
      const requiredDcW = requiredAcW > 0 ? requiredAcW / (dischargeEfficiency * inverterEfficiency) : 0;
      const moduleW = batteryModuleDischargeW(kit.battery);
      const powerCount = requiredDcW > 0 && moduleW > 0
        ? Math.ceil(requiredDcW / moduleW - 1e-10)
        : 1;
      const minimumBatteryCount = Math.max(1, energyCount, powerCount);
      const maximumBatteryCount = Math.min(
        RECOMMENDER_LIMITS.maxBatteries,
        maxBatteryCountForDailyConsumption(energy.dailyKwh, kit.battery, inverterEfficiency, params),
      );
      const minimumPanelCount = pvEnergySizing(energy, kit.panel, kit.battery, kit.inverter, params).minimumPanelCount;
      const accepted = verifiedArray &&
        kit.batteryCount >= minimumBatteryCount &&
        kit.batteryCount <= maximumBatteryCount &&
        kit.panelCount >= minimumPanelCount &&
        checkInverterCompatibility({ ...kit, ...demand, ...applianceVoltageRequirements(recommenderHouse.appliances), params }).compatible;
      expect(generated.has(key(kit))).toBe(accepted);
      return accepted;
    });
    expect(verdicts).toContain(true);
    expect(verdicts).toContain(false);
  });

  it('recomienda y simula configuraciones a partir de un catálogo sintético', () => {
    const samples = sampleKits(42, 4);
    const catalog = {
      panels: [...samples.map(({ panel }) => panel), ...DEMO_PANELS],
      batteries: [...samples.map(({ battery }) => battery), ...DEMO_BATTERIES],
      inverters: [...samples.map(({ inverter }) => inverter), ...DEMO_INVERTERS],
    };
    const results = recommendAll(recommenderHouse, catalog, params);
    expect(results).toHaveLength(3);
    for (const { kit, tier, reason, simulations } of results) {
      if (!kit) throw new Error(`Falta el kit del nivel ${tier}: ${reason}`);
      expect(simulations).toBeGreaterThan(0);
      expect(kit.panel.id.startsWith('test-panel-') || kit.panel.isDemo).toBe(true);
      const profile = householdForTier(recommenderHouse, tier);
      const electrical = checkInverterCompatibility({ ...kit, ...electricalDemand(profile, params), ...applianceVoltageRequirements(profile.appliances), params });
      const simulated = createRequirement(profile, params, false).check(kit);
      expect(electrical.compatible).toBe(true);
      expect(simulated).not.toBe('fails');
      const synthetic = Boolean(kit.panel.isDemo || kit.battery.isDemo || kit.inverter.isDemo);
      expect(kit.status).toBe(
        synthetic || electrical.status === 'partial' || simulated === 'partial' ? 'partial' : 'verified',
      );
    }
  });
});
