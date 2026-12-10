import { describe, expect, it } from 'vitest';
import { electricalDemand, householdEnergySummary, ordinaryAppliances } from './loads';
import { analyzeEnergy } from './energy';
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
  it('una asociación histórica sin actividad vigente no elimina la carga del cálculo', () => {
    const stale = appliance({
      id: 'stale',
      powerW: 100,
      hoursPerDay: 2,
      schedule: 'custom',
      startHour: 8,
      cookingMealIds: ['deleted-meal'],
    });
    const ordinary = ordinaryAppliances([stale], []);
    expect(ordinary).toHaveLength(1);
    expect(analyzeEnergy(ordinary, params()).dailyKwh).toBeCloseTo(0.2, 6);
  });

  it('una asociación vigente mueve el equipo a la comida y evita contarlo como carga ordinaria', () => {
    const rice = appliance({ id: 'rice', cookingMealIds: ['lunch'] });
    const activities = defaultCookingActivities().map((activity) =>
      activity.id === 'lunch' ? { ...activity, applianceIds: ['rice'] } : activity,
    );
    expect(ordinaryAppliances([rice], activities)).toHaveLength(0);
  });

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
    expect(summary.dailyKwh).toBeCloseTo(0.75 * 1.15, 6);
  });

  it('dimensiona con la envolvente superior de todas las comidas eléctricas, aunque sus ventanas no coincidan', () => {
    const activities = defaultCookingActivities()
      .filter((activity) => activity.id === 'lunch' || activity.id === 'dinner')
      .map((activity) => ({ ...activity, applianceIds: [], powerW: 1800, durationMinutes: 30 }));
    // Activa la cocina sin añadir potencia de una carga ordinaria.
    const stove = appliance({ id: 'stove', category: 'Cocina', mealPrep: true, powerW: 0 });
    const design = electricalDemand(household({ appliances: [stove], activities }), params());
    // Dos comidas genéricas: 1.800 W × 1,25 cada una. Se suman para no
    // dimensionar por debajo si el horario flexible las hace coincidir.
    expect(design.continuousW).toBe(4500);
    expect(design.peakW).toBeGreaterThanOrEqual(design.continuousW);
  });

  it('una comida sin equipo conserva la estimación genérica una vez', () => {
    const activities = defaultCookingActivities()
      .filter((activity) => activity.id === 'lunch')
      .map((activity) => ({ ...activity, applianceIds: [], powerW: 900, durationMinutes: 60 }));
    const rice = appliance({ id: 'rice', name: 'Arrocera familiar', category: 'Cocina', mealPrep: true });
    const summary = householdEnergySummary(household({ appliances: [rice], activities }), params());
    expect(summary.dailyKwh).toBeCloseTo(0.5 + 0.9 * 1.15, 6);
  });

  it('una comida desactivada con combustible no diluye la energía de las comidas que sí se cocinan', () => {
    const rice = appliance({
      id: 'rice',
      name: 'Arrocera familiar',
      category: 'Cocina',
      powerW: 700,
      usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.25, durationMinutes: 21.4, powerW: 700 },
    });
    const activities = defaultCookingActivities()
      .filter((activity) => activity.id === 'breakfast' || activity.id === 'lunch')
      .map((activity) => ({ ...activity, applianceIds: ['rice'], enabled: activity.id !== 'breakfast' }));
    const summary = householdEnergySummary(household({
      appliances: [rice],
      activities,
      cooking: { ...DEFAULT_COOKING, fuelKind: 'gas', fuelConfirmed: true },
    }), params());
    // El uso vinculado al desayuno no se traslada al almuerzo.
    expect(summary.dailyKwh).toBeCloseTo(0.25 * 1.15, 6);
  });
});
