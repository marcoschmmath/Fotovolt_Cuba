import { describe, expect, it } from 'vitest';
import { appliance } from '../../test/fixtures';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from './types';
import { householdForTier } from './tiers';

function household(cooking = { ...DEFAULT_COOKING }): HouseholdProfile {
  return {
    id: 'house-meals',
    name: 'Casa',
    appliances: [appliance({ id: 'cocina', category: 'Cocina' })],
    cooking,
    activities: defaultCookingActivities(),
    night: { essentialIds: [] },
    createdAt: '',
    updatedAt: '',
  };
}

describe('comidas al reducir el hogar por nivel', () => {
  it('conserva todas las comidas obligatorias en «Lo imprescindible» si no hay alternativa', () => {
    const profile = household({ ...DEFAULT_COOKING, hasAlternativeFuel: false });
    const essential = householdForTier(profile, 'essential');
    expect(essential.activities.map(({ id }) => id)).toEqual(['breakfast', 'lunch', 'dinner']);
  });

  it('conserva todas las comidas cuando la familia nunca acepta sustituir la cocina eléctrica', () => {
    const profile = household({ ...DEFAULT_COOKING, hasAlternativeFuel: true, substitution: 'never' });
    const essential = householdForTier(profile, 'essential');
    expect(essential.activities.map(({ id }) => id)).toEqual(['breakfast', 'lunch', 'dinner']);
  });

  it.each(['electric-first', 'fuel-first'] as const)(
    'puede reducir las comidas no imprescindibles si hay alternativa y se permite sustituir (%s)',
    (substitution) => {
      const profile = household({ ...DEFAULT_COOKING, hasAlternativeFuel: true, substitution });
      const essential = householdForTier(profile, 'essential');
      expect(essential.activities.map(({ id }) => id)).toEqual(['lunch', 'dinner']);
    },
  );
});
