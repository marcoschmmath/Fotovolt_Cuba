import { describe, expect, it } from 'vitest';
import { appliance } from '../../test/fixtures';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from './types';
import { householdForTier } from './tiers';

function household(): HouseholdProfile {
  return {
    id: 'house-selection',
    name: 'Casa',
    appliances: [
      appliance({ id: 'cocina', category: 'Cocina' }),
      appliance({ id: 'nevera', name: 'Nevera', priority: 'critical' }),
      appliance({ id: 'aire', name: 'Aire acondicionado', priority: 'discretionary' }),
    ],
    cooking: { ...DEFAULT_COOKING },
    activities: defaultCookingActivities(),
    night: { essentialIds: ['nevera'] },
    createdAt: '',
    updatedAt: '',
  };
}

describe('compatibilidad de identificadores históricos', () => {
  it.each(['essential', 'normal', 'blackout'] as const)(
    'no cambia equipos ni comidas para el identificador %s',
    (tier) => {
      const profile = household();
      expect(householdForTier(profile, tier)).toBe(profile);
      expect(householdForTier(profile, tier).appliances.map(({ id }) => id))
        .toEqual(profile.appliances.map(({ id }) => id));
      expect(householdForTier(profile, tier).activities.map(({ id }) => id))
        .toEqual(profile.activities.map(({ id }) => id));
    },
  );
});
