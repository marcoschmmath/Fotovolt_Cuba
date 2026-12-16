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
  it('devuelve variantes únicas del mismo nivel que cumplen todos los escenarios', () => {
    const alternatives = search();
    expect(alternatives.map(({ kit }) => kit.panel.id)).toEqual([alternativePanel.id]);
    const { check } = createRequirement(householdForTier(recommenderHouse, reference.tier), params, false);
    for (const { kit, tier } of alternatives) {
      expect(tier).toBe(reference.tier);
      expect(check(kit)).not.toBe('fails');
      expect(kitSize(kit).inverterW).toBeGreaterThan(0);
      expect(kitSize(kit).batteryKwh).toBeGreaterThan(0);
      expect(kitSize(kit).pvW).toBeGreaterThan(0);
    }
    const omitted = new Set(alternatives.map(({ kit }) => kitKey(kit)));
    expect(search(catalog, omitted).every(({ kit }) => !omitted.has(kitKey(kit)))).toBe(true);
  });

  it('no rellena la lista con plantillas ni duplica el mismo equipo', () => {
    expect(search({
      panels: [main.panel, { ...alternativePanel, isReference: true }],
      batteries: [main.battery],
      inverters: [main.inverter],
    })).toEqual([]);
  });

  it('permite una alternativa con un salto superior al 25 % sin exceder una jornada de almacenamiento', () => {
    const referenceInverter = {
      ...main.inverter,
      id: 'test-reference-1kw',
      ratedW: 1000,
      surgeW: 2000,
    };
    const largerInverter = {
      ...main.inverter,
      id: 'test-alternative-3kw',
      model: 'Inversor de prueba 3 kW',
      ratedW: 3000,
      surgeW: 6000,
      maxDischargeA: Math.max(main.inverter.maxDischargeA, 150),
      maxChargeA: Math.max(main.inverter.maxChargeA, 100),
    };
    // La alternativa candidata sigue dentro del máximo estándar de una
    // jornada; el kit fallido de referencia parte de una batería menor.
    const alternativeNominalKwh = Math.min(5.12, main.battery.nominalKwh);
    const largerBattery = {
      ...main.battery,
      id: 'test-alternative-large-battery',
      model: 'Batería alternativa compatible',
      nominalKwh: alternativeNominalKwh,
      capacityAh: main.battery.capacityAh * alternativeNominalKwh / main.battery.nominalKwh,
    };
    const smallerReferenceBattery = {
      ...largerBattery,
      nominalKwh: alternativeNominalKwh / 2,
      capacityAh: largerBattery.capacityAh / 2,
    };
    const failedReference = { ...main, battery: smallerReferenceBattery, batteryCount: 1, inverter: referenceInverter };
    const iterator = alternativeSearch(recommenderHouse, {
      panels: [main.panel],
      batteries: [largerBattery],
      inverters: [largerInverter],
    }, params, { tier: reference.tier, kit: failedReference });
    let step = iterator.next();
    while (!step.done) step = iterator.next();
    const result = step.value;
    expect(result.some(({ kit }) =>
      kit.inverter.ratedW === 3000 && kit.battery.id === largerBattery.id,
    )).toBe(true);
    expect(relativeDifferenceForTest(3000, failedReference.inverter.ratedW)).toBeGreaterThan(0.25);
    expect(relativeDifferenceForTest(largerBattery.nominalKwh, failedReference.battery.nominalKwh * failedReference.batteryCount)).toBeGreaterThan(0.25);

    const essentialIterator = alternativeSearch(recommenderHouse, {
      panels: [main.panel],
      batteries: [largerBattery],
      inverters: [largerInverter],
    }, params, { tier: 'essential', kit: failedReference });
    let essentialStep = essentialIterator.next();
    while (!essentialStep.done) essentialStep = essentialIterator.next();
    expect(essentialStep.value.some(({ kit }) =>
      kit.inverter.ratedW === 3000 && kit.battery.id === largerBattery.id,
    )).toBe(true);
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
