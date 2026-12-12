import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from '../domain/catalog/verifiedEquipment';
import { DEFAULT_COOKING, type HouseholdProfile } from '../domain/household/types';
import { RECOMMENDER_LIMITS, type CatalogInput } from '../domain/recommender/recommend';
import type { Kit } from '../domain/recommender/meets';
import { appliance } from './fixtures';

export const recommenderCatalog: CatalogInput = {
  panels: VERIFIED_PANELS,
  batteries: VERIFIED_BATTERIES,
  inverters: VERIFIED_INVERTERS,
};

export const recommenderHouse: HouseholdProfile = {
  id: 'test-solar-house', name: 'Casa de prueba',
  appliances: [
    appliance({ id: 'nevera', voltage: 220, powerW: 150, hoursPerDay: 24, schedule: 'both' }),
    appliance({ id: 'tv', voltage: 220, powerW: 120, hoursPerDay: 4, schedule: 'night', priority: 'discretionary' }),
  ],
  cooking: { ...DEFAULT_COOKING }, activities: [], night: { essentialIds: ['nevera'] }, createdAt: '', updatedAt: '',
};

/** Referencias sintéticas que conservan las especificaciones base. No es mercancía. */
export function expandedCatalog(): CatalogInput {
  const repeat = <T extends { id: string }>(items: T[], count: number): T[] =>
    Array.from({ length: count }, (_, i) => ({ ...items[i % items.length], id: `test-scale-${i}-${items[i % items.length].id}` }));
  return {
    panels: repeat(recommenderCatalog.panels, 30),
    batteries: repeat(recommenderCatalog.batteries, 20),
    inverters: repeat(recommenderCatalog.inverters, 12),
  };
}

/** Kits de prueba, nunca productos publicados. Conserva juntos los límites eléctricos de cada ficha base. */
export function sampleKits(seed: number, count: number): Kit[] {
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const pick = (limit: number) => Math.floor(random() * limit);
  const between = (values: number[]) => Math.min(...values) + random() * (Math.max(...values) - Math.min(...values));
  const { panels, batteries, inverters } = recommenderCatalog;
  const temperatures = panels.map(({ noct }) => noct);
  const depths = batteries.map(({ dod }) => dod);
  const efficiencies = inverters.map(({ efficiency }) => efficiency);
  const fictitious = { brand: 'Prueba', model: 'Sintético', sourceUrl: undefined, note: undefined, price: undefined, currency: undefined };
  return Array.from({ length: count }, (_, i) => ({
    panel: { ...panels[pick(panels.length)], ...fictitious, id: `test-panel-${i}`, noct: between(temperatures) },
    battery: { ...batteries[pick(batteries.length)], ...fictitious, id: `test-battery-${i}`, dod: between(depths) },
    inverter: { ...inverters[pick(inverters.length)], ...fictitious, id: `test-inverter-${i}`, efficiency: between(efficiencies) },
    panelCount: 1 + pick(RECOMMENDER_LIMITS.maxPanels),
    batteryCount: 1 + pick(RECOMMENDER_LIMITS.maxBatteries),
  }));
}
