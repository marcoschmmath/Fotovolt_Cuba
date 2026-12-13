import { describe, expect, it } from 'vitest';
import { recommenderCatalog, recommenderHouse } from '../../test/recommenderFixtures';
import { DEMO_BATTERIES, DEMO_INVERTERS, DEMO_PANELS } from '../catalog/demoEquipment';
import { householdForTier } from '../household/tiers';
import { systemParams } from '../system/types';
import { alternativeSearch } from './alternatives';
import { kitKey } from './groups';
import { createRequirement } from './meets';
import { kitSize, recommend } from './recommend';

const params = systemParams();
const relativeDifferenceForTest = (value: number, baseline: number) => Math.abs(value - baseline) / baseline;
const testCatalog = {
  panels: [...DEMO_PANELS, ...recommenderCatalog.panels],
  batteries: [...DEMO_BATTERIES, ...recommenderCatalog.batteries],
  inverters: [...DEMO_INVERTERS, ...recommenderCatalog.inverters],
};
const reference = recommend(recommenderHouse, testCatalog, params, 'normal');
const main = reference.kit!;
const alternativePanel = { ...main.panel, id: 'test-other-panel', model: 'Otra ficha de prueba' };
const catalog = {
  panels: [main.panel, alternativePanel, alternativePanel],
  batteries: [main.battery],
  inverters: [main.inverter],
};
const search = (equipment = catalog, omitted?: ReadonlySet<string>) => {
  const iterator = alternativeSearch(recommenderHouse, equipment, params, { tier: reference.tier, kit: main }, omitted);
  let result = iterator.next();
  while (!result.done) result = iterator.next();
  return result.value;
};

describe('alternativas de un kit', () => {
  it('devuelve variantes únicas que cumplen los escenarios del mismo nivel y tienen tamaños similares', () => {
    const alternatives = search();
    expect(alternatives.map(({ kit }) => kit.panel.id)).toEqual([alternativePanel.id]);
    const { check } = createRequirement(householdForTier(recommenderHouse, reference.tier), params, false);
    const size = kitSize(main);
    for (const { kit, tier } of alternatives) {
      expect(tier).toBe(reference.tier);
      expect(check(kit)).not.toBe('fails');
      for (const key of ['inverterW', 'batteryKwh', 'pvW'] as const) {
        expect(Math.abs(kitSize(kit)[key] / size[key] - 1)).toBeLessThanOrEqual(0.25);
      }
    }
    const omitted = new Set(alternatives.map(({ kit }) => kitKey(kit)));
    expect(search(catalog, omitted).every(({ kit }) => !omitted.has(kitKey(kit)))).toBe(true);
  });

  it('no rellena la lista con plantillas, con el mismo equipo ni con tamaños fuera del rango', () => {
    expect(search({
      panels: [main.panel, { ...alternativePanel, isReference: true }],
      batteries: [main.battery, { ...main.battery, id: 'test-oversized', nominalKwh: main.battery.nominalKwh * main.batteryCount * 2 }],
      inverters: [main.inverter],
    })).toEqual([]);
  });

  it('permite saltar más de un 25 % de potencia y de capacidad cuando el kit falla', () => {
    const referenceInverter = {
      ...main.inverter,
      id: 'test-reference-1kw',
      ratedW: 1000,
      surgeW: 2000,
    };
    const largerInverter = {
      ...main.inverter,
      id: 'test-alternative-3kw',
      ratedW: 3000,
      surgeW: 6000,
      maxDischargeA: Math.max(main.inverter.maxDischargeA, 150),
      maxChargeA: Math.max(main.inverter.maxChargeA, 100),
    };
    const largerBattery = {
      ...main.battery,
      id: 'test-alternative-large-battery',
      model: 'Batería de mayor capacidad',
      nominalKwh: main.battery.nominalKwh * 2,
      capacityAh: main.battery.capacityAh * 2,
      maxChargeW: main.battery.maxChargeW * 2,
      maxDischargeW: main.battery.maxDischargeW * 2,
      maxDischargeA: (main.battery.maxDischargeA ?? 0) * 2,
    };
    const failedReference = { ...main, inverter: referenceInverter };
    const iterator = alternativeSearch(recommenderHouse, {
      panels: [main.panel],
      batteries: [largerBattery],
      inverters: [largerInverter],
    }, params, { tier: reference.tier, kit: failedReference });
    let step = iterator.next();
    while (!step.done) step = iterator.next();
    const result = step.value;
    expect(result.some(({ kit }) =>
      kit.inverter.ratedW === 3000 && kit.battery.id === largerBattery.id && kit.batteryCount === 1,
    )).toBe(true);
    expect(relativeDifferenceForTest(3000, failedReference.inverter.ratedW)).toBeGreaterThan(0.25);
    expect(relativeDifferenceForTest(largerBattery.nominalKwh, failedReference.battery.nominalKwh * failedReference.batteryCount)).toBeGreaterThan(0.25);
  });

  it('calcula el total del kit, no el del catálogo, y omite importes en monedas distintas', () => {
    const priced = {
      panels: [main.panel, { ...alternativePanel, price: 123.5, currency: 'USD' as const }],
      batteries: [{ ...main.battery, price: 1000, currency: 'USD' as const }],
      inverters: [{ ...main.inverter, price: 1500, currency: 'USD' as const }],
    };
    const [{ kit }] = search(priced);
    expect(kit.price).toEqual({ amount: kit.panelCount * 123.5 + kit.batteryCount * 1000 + 1500, currency: 'USD' });
    expect(search({ ...priced, inverters: [{ ...priced.inverters[0], currency: 'CUP' }] })[0].kit.price).toBeUndefined();
  });
});
