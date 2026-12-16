import { describe, expect, it } from 'vitest';
import { electricalDemand, estimatedStartDurationSeconds, householdEnergySummary, ordinaryAppliances } from './loads';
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
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...overrides,
  };
}

describe('resumen unificado del hogar', () => {
  it('estima la duración del arranque por tipo sin solicitar datos técnicos al usuario', () => {
    expect(estimatedStartDurationSeconds(appliance({ name: 'Bomba de agua', category: 'Otros', surgeFactor: 4 }))).toBe(2);
    expect(estimatedStartDurationSeconds(appliance({ name: 'Nevera', category: 'Refrigeración', surgeFactor: 3 }))).toBe(2);
    expect(estimatedStartDurationSeconds(appliance({ name: 'Ventilador', category: 'Otros', surgeFactor: 1.2 }))).toBe(0.5);
    expect(estimatedStartDurationSeconds(appliance({ name: 'Hornilla eléctrica', category: 'Cocina', surgeFactor: 1 }))).toBe(0);
  });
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

  it('no suma comidas con ventanas de preparación separadas como si ocurrieran a la vez', () => {
    const activities = defaultCookingActivities()
      .filter((activity) => activity.id === 'lunch' || activity.id === 'dinner')
      .map((activity) => ({ ...activity, applianceIds: [], powerW: 1800, durationMinutes: 30 }));
    // Activa la cocina sin añadir potencia de una carga ordinaria.
    const stove = appliance({ id: 'stove', category: 'Cocina', mealPrep: true, powerW: 0 });
    const design = electricalDemand(household({ appliances: [stove], activities }), params());
    // Cada comida genérica pide 2.250 W de diseño, pero se prepara en ventanas
    // diferentes: el inversor sólo debe cubrir la que está activa en ese momento.
    expect(design.continuousW).toBe(2250);
    expect(design.peakW).toBe(2250);
  });

  it('suma arranques sólo de motores cuyas cargas coinciden en el tiempo', () => {
    const pump = appliance({
      id: 'pump',
      name: 'Bomba',
      powerW: 750,
      hoursPerDay: 1,
      schedule: 'custom',
      startHour: 8,
      surgeFactor: 4,
      instantaneousPowerSource: 'known',
      usage: { kind: 'time-window', startHour: 8, endHour: 9 },
    });
    const washer = appliance({
      id: 'washer',
      name: 'Lavadora',
      powerW: 1200,
      hoursPerDay: 1,
      schedule: 'custom',
      startHour: 10,
      surgeFactor: 3,
      instantaneousPowerSource: 'known',
      usage: { kind: 'time-window', startHour: 10, endHour: 11 },
    });
    const design = electricalDemand(household({ appliances: [pump, washer], activities: [] }), params());
    expect(design.continuousW).toBe(1200);
    // 1.200 W de funcionamiento + (3 - 1) × 1.200 W de arranque.
    // No se añade también el arranque de la bomba de otra franja horaria.
    expect(design.peakW).toBe(3600);
    const startDurations = design.surgeProfiles.flatMap((profile) => profile.surges.map((surge) => surge.durationSeconds));
    expect(startDurations).toContain(2);
    expect(startDurations).toContain(1.5);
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
      cooking: { ...DEFAULT_COOKING, hasAlternativeFuel: true },
    }), params());
    // El uso vinculado al desayuno no se traslada al almuerzo.
    expect(summary.dailyKwh).toBeCloseTo(0.25 * 1.15, 6);
  });
});
