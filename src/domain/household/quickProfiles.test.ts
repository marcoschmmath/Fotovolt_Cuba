import { describe, expect, it } from 'vitest';
import { createEssentialHouseholdProfile, ESSENTIAL_APPLIANCE_NAMES } from './quickProfiles';
import { householdForTier } from './tiers';

describe('selección inicial de equipos de una vivienda', () => {
  it('marca por defecto los cinco equipos esenciales actuales', () => {
    const household = createEssentialHouseholdProfile();
    expect(household.appliances.map((item) => item.name)).toEqual([...ESSENTIAL_APPLIANCE_NAMES]);
    expect(household.night.essentialIds).toEqual(household.appliances.map((item) => item.id));
    expect(household.appliances.every((item) => item.priority === 'critical')).toBe(true);
  });

  it('usa identificadores únicos y deja la selección editable', () => {
    const first = createEssentialHouseholdProfile();
    const second = createEssentialHouseholdProfile();
    expect(new Set(first.appliances.map((item) => item.id)).size).toBe(first.appliances.length);
    expect(first.appliances.map((item) => item.id)).not.toEqual(second.appliances.map((item) => item.id));
  });

  it('los identificadores históricos no filtran cargas de la vivienda', () => {
    const household = createEssentialHouseholdProfile();
    for (const tier of ['essential', 'normal', 'blackout'] as const) {
      expect(householdForTier(household, tier)).toBe(household);
    }
  });
});
