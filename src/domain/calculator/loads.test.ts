import { describe, expect, it } from 'vitest';
import { householdEnergySummary } from './loads';
import { appliance, params } from '../../test/fixtures';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../household/types';

function household(overrides: Partial<HouseholdProfile> = {}): HouseholdProfile {
  return {
    id: 'h1',
    name: 'Casa',
    appliances: [],
    cooking: { ...DEFAULT_COOKING },
    activities: defaultCookingActivities(),
    night: { essentialIds: [] },
    voltage: 'both',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...overrides,
  };
}

describe('resumen unificado del hogar', () => {
  it('cuenta dos usos de arrocera asociados a dos comidas una sola vez', () => {
    const rice = appliance({
      id: 'rice',
      name: 'Arrocera familiar',
      category: 'Cocina',
      powerW: 700,
      usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.25, durationMinutes: 21.4, powerW: 700 },
      cookingMealIds: ['lunch', 'dinner'],
    });
    const activities = defaultCookingActivities().map((activity) =>
      activity.id === 'lunch' || activity.id === 'dinner'
        ? { ...activity, applianceIds: ['rice'] }
        : activity,
    );
    const summary = householdEnergySummary(household({ appliances: [rice], activities }), params());
    expect(summary.dailyKwh).toBeCloseTo(0.75, 6);
  });

  it('una comida sin equipo conserva la estimación genérica una vez', () => {
    const activities = defaultCookingActivities()
      .filter((activity) => activity.id === 'lunch')
      .map((activity) => ({ ...activity, applianceIds: [], powerW: 900, durationMinutes: 60 }));
    const rice = appliance({ id: 'rice', name: 'Arrocera familiar', category: 'Cocina', mealPrep: true });
    const summary = householdEnergySummary(household({ appliances: [rice], activities }), params());
    expect(summary.dailyKwh).toBeCloseTo(1.4, 6);
  });
});
