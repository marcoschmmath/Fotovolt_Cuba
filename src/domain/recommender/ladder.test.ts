import { describe, expect, it } from 'vitest';
import { DEMO_BATTERIES, DEMO_INVERTERS, DEMO_PANELS } from '../catalog/demoEquipment';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from '../catalog/verifiedEquipment';
import { systemParams } from '../system/types';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../household/types';
import { TIER_IDS, householdForTier } from '../household/tiers';
import { recommendAll, createRecommendationSequence } from './recommend';
import { groupRecommendations } from './groups';
import { appliance } from '../../test/fixtures';
import type { Kit } from './meets';
const params = systemParams();
const catalog = {
  panels: [...DEMO_PANELS, ...VERIFIED_PANELS],
  batteries: [...DEMO_BATTERIES, ...VERIFIED_BATTERIES],
  inverters: [...DEMO_INVERTERS, ...VERIFIED_INVERTERS],
};
function house(change: Partial<HouseholdProfile> = {}): HouseholdProfile {
  return {
    id: 'h', name: 'Casa',
    appliances: [
      appliance({ id: 'nevera', powerW: 150, hoursPerDay: 24, schedule: 'both' }),
      appliance({ id: 'tv', name: 'Televisión', powerW: 120, hoursPerDay: 4, schedule: 'night', priority: 'discretionary' }),
      appliance({ id: 'bomba', name: 'Bomba de agua', category: 'Bombeo', powerW: 500, hoursPerDay: 0.7, schedule: 'day', priority: 'important', surgeFactor: 3 }),
    ],
    cooking: { ...DEFAULT_COOKING }, activities: defaultCookingActivities(),
    night: { essentialIds: ['nevera'] }, createdAt: '', updatedAt: '', ...change,
  };
}
const fridgeOnly = () => house({
  appliances: [appliance({ id: 'nevera', powerW: 150, hoursPerDay: 24, schedule: 'both' })],
  activities: [],
});
const key = (kit: Kit | null) => kit
  ? [kit.panel.id, kit.panelCount, kit.battery.id, kit.batteryCount, kit.inverter.id].join('|')
  : null;
describe('niveles de cobertura independientes de la autonomía', () => {
  it('mantiene los tres niveles de cobertura en el orden definido', () => {
    expect(recommendAll(house(), catalog, params).map(({ tier }) => tier)).toEqual(TIER_IDS);
  }, 60_000);
  it('permite que un mismo kit cubra varios niveles sin forzar un crecimiento artificial', () => {
    const results = recommendAll(fridgeOnly(), catalog, params);
    expect(results.every(({ kit }) => kit !== null)).toBe(true);
    expect(new Set(results.map(({ kit }) => key(kit))).size).toBe(1);
    expect(groupRecommendations(results)).toHaveLength(1);
    expect(groupRecommendations(results)[0].tiers).toEqual(TIER_IDS);
  }, 60_000);
  it('la cobertura completa incluye todos los equipos, incluso los opcionales', () => {
    const profile = house();
    expect(householdForTier(profile, 'blackout').appliances.map(({ id }) => id))
      .toEqual(profile.appliances.map(({ id }) => id));
  });
  it('la cobertura completa no exige por sí sola superar 24 h sin red', () => {
    const results = recommendAll(fridgeOnly(), catalog, params);
    expect(results[2].kit).not.toBeNull();
    expect(results[2].kit!.blackoutAssessment).toBeDefined();
  }, 60_000);
  it('la secuencia incremental coincide con el cálculo completo', () => {
    const sequence = createRecommendationSequence(house(), catalog, params);
    const incremental = [];
    let result = sequence.next();
    while (result) { incremental.push(result); result = sequence.next(); }
    expect(incremental).toEqual(recommendAll(house(), catalog, params));
  }, 60_000);
  it('cada nivel incluye las cargas que le corresponden', () => {
    const profile = house();
    const results = recommendAll(profile, catalog, params);
    expect(results[0].excluded).toContain('Bomba de agua');
    expect(results[1].excluded).toContain('Televisión');
    expect(results[2].excluded).toEqual([]);
  }, 60_000);
});
