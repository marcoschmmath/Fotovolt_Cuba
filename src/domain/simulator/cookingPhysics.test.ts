import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS } from '../core/defaults';
import { defaultCookingActivities, type CookingActivity } from '../household/types';
import { planCooking, type CookingPlanInput } from './cooking';
import { simulate } from './engine';
import { appliance, battery, config, grid, inverter, params as designParams } from '../../test/fixtures';
import type { Appliance } from '../core/types';

/**
 * La cocción conserva energía y potencia máxima por separado: la rejilla de
 * 15 minutos es sólo el reloj. Un proceso de 21 min a 700 W no puede
 * convertirse en 15 min a 1.000 W.
 */
function inputFor(stepMinutes: number, over: Partial<CookingPlanInput> = {}): CookingPlanInput {
  const count = Math.round(1440 / stepMinutes);
  return {
    activities: [],
    baseDemandW: new Array<number>(count).fill(0),
    pvAvailableAcW: new Array<number>(count).fill(0),
    gridAvailable: new Array<boolean>(count).fill(true),
    inverterAcLimitW: 5000,
    batteryAcLimitW: 5000,
    gridImportLimitW: 5000,
    params: { ...DEFAULT_PARAMS, stepMinutes },
    mode: 'usual',
    substitution: 'electric-first',
    hasFuel: false,
    appliances: [],
    ...over,
  };
}

const meal = (id: CookingActivity['id'], over: Partial<CookingActivity> = {}): CookingActivity => ({
  ...defaultCookingActivities().find((item) => item.id === id)!,
  ...over,
});

const rice = (over: Partial<Appliance> = {}): Appliance =>
  appliance({
    id: 'rice', name: 'Arrocera', category: 'Cocina', powerW: 700,
    usage: { kind: 'per-use', usesPerDay: 1, energyPerUseKwh: 0.25, durationMinutes: 21.43, powerW: 700 },
    ...over,
  });

const lunchWith = (ids: string[], over: Partial<CookingActivity> = {}) => meal('lunch', { applianceIds: ids, ...over });
const dt = (stepMinutes: number) => stepMinutes / 60;

describe('duración real y potencia máxima de una comida', () => {
  it('una arrocera de 700 W y 0,25 kWh dura 21,4 min, no 15 ni 30', () => {
    const plan = planCooking(inputFor(15, { activities: [lunchWith(['rice'])], appliances: [rice()] }));
    const [placement] = plan.placements;
    expect(placement.durationHours * 60).toBeCloseTo(21.43, 1);
    expect(placement.intervals).toBe(2);
    expect(placement.energyKwh).toBeCloseTo(0.25, 6);
    expect(placement.powerW).toBe(700);
  });

  it('con paso de 15 min no inventa una potencia mayor que la nominal (nunca 1.000 W)', () => {
    const plan = planCooking(inputFor(15, { activities: [lunchWith(['rice'])], appliances: [rice()] }));
    const start = plan.placements[0].startIndex;
    expect(Math.max(...plan.demandAddW)).toBeLessThanOrEqual(700 + 1e-6);
    expect(plan.demandAddW[start]).toBeCloseTo(700, 0);
    expect(plan.demandAddW[start + 1]).toBeCloseTo(700 * ((21.43 - 15) / 15), 0);
    expect(plan.demandAddW.reduce((sum, w) => sum + w, 0) * dt(15) / 1000).toBeCloseTo(0.25, 6);
  });

  it('dos arroceras: 0,50 kWh y 1.400 W de potencia máxima, sin pasar de ella en ningún intervalo', () => {
    const plan = planCooking(inputFor(15, { activities: [lunchWith(['rice'])], appliances: [rice({ quantity: 2 })] }));
    expect(plan.placements[0].energyKwh).toBeCloseTo(0.5, 6);
    expect(plan.placements[0].powerW).toBe(1400);
    expect(Math.max(...plan.demandAddW)).toBeLessThanOrEqual(1400 + 1e-6);
  });

  it.each([5, 10, 15, 30])('con paso de %i min la energía se conserva y la media nunca supera la potencia máxima', (step) => {
    const plan = planCooking(inputFor(step, { activities: [lunchWith(['rice'])], appliances: [rice()] }));
    expect(plan.demandAddW.reduce((sum, w) => sum + w, 0) * dt(step) / 1000).toBeCloseTo(0.25, 6);
    expect(Math.max(...plan.demandAddW)).toBeLessThanOrEqual(700 + 1e-6);
  });

  it('una ventana más corta que el proceso no programa una comida eléctrica «partida»', () => {
    const window = { windowStartHour: 12, windowEndHour: 12.25 }; // 15 min < 21,4 min
    const withFuel = planCooking(inputFor(15, { activities: [lunchWith(['rice'], window)], appliances: [rice()], hasFuel: true }));
    expect(withFuel.placements).toHaveLength(0);
    const noFuel = planCooking(inputFor(15, { activities: [lunchWith(['rice'], window)], appliances: [rice()] }));
    expect(noFuel.placements[0].energyKwh).toBeCloseTo(0.25, 6); // se conserva completa
  });
});

describe('qué puede cubrir la red y la batería', () => {
  const heavy = (over: Partial<CookingActivity> = {}) => meal('lunch', { powerW: 1800, durationMinutes: 30, ...over });

  it('que la red esté disponible no basta si su límite de importación ya está agotado', () => {
    const base = new Array<number>(96).fill(1800); // la vivienda ya consume 1.800 W
    const limited = planCooking(inputFor(15, { activities: [heavy()], baseDemandW: base, gridImportLimitW: 2000, batteryAcLimitW: 0, hasFuel: true }));
    expect(limited.placements[0].coveredByFuel).toBe(true);
    const ample = planCooking(inputFor(15, { activities: [heavy()], baseDemandW: base, gridImportLimitW: 6000, batteryAcLimitW: 0, hasFuel: true }));
    expect(ample.placements[0].coveredByFuel).toBe(false);
    expect(ample.placements[0].electricalCoverage).toBe(1);
  });

  it('las comidas ya colocadas cuentan para decidir la siguiente: no se apilan sobre una red limitada', () => {
    const first = meal('lunch', { powerW: 1500, durationMinutes: 30, mealHour: 13, windowStartHour: 12, windowEndHour: 15 });
    const second = meal('dinner', { powerW: 1500, durationMinutes: 30, mealHour: 13, windowStartHour: 12, windowEndHour: 15 });
    const plan = planCooking(inputFor(15, { activities: [first, second], mode: 'flexible', baseDemandW: new Array<number>(96).fill(200), gridImportLimitW: 2000 }));
    const [a, b] = plan.placements;
    const overlap = a.startIndex < b.startIndex + b.intervals && b.startIndex < a.startIndex + a.intervals;
    expect(overlap).toBe(false);
  });
});

describe('cocción dentro del motor', () => {
  const p = designParams();
  const noGrid = () => grid({ available: new Array(96).fill(false) }, p);
  const runMeals = (activities: CookingActivity[], appliances: Appliance[], ratedW: number, extra: Partial<Parameters<typeof config>[0]> = {}) =>
    simulate(
      config({ params: p, appliances, inverter: inverter({ ratedW }), batteryCount: 4, grid: noGrid(), ...extra }),
      { days: 1, startHour: 0, startSoc: 1, cooking: { activities, mode: 'usual', substitution: 'electric-first', hasFuel: false } },
    );

  it('una comida no paga el fallo de otro aparato que se desborda a la vez', () => {
    // Almuerzo de 900 W crítico + lavadora diaria que no cabe en el inversor de 1.000 W.
    const lunch = meal('lunch', { essential: true, powerW: 900, durationMinutes: 60, mealHour: 13, windowStartHour: 12, windowEndHour: 14 });
    const washer = appliance({
      id: 'wash', name: 'Lavadora', powerW: 2100, priority: 'discretionary', startHour: 12,
      usage: { kind: 'weekly-cycle', cyclesPerWeek: 7, energyPerCycleKwh: 0.6, durationMinutes: 60, powerW: 2100 },
    });
    const result = runMeals([lunch], [washer], 1000);
    expect(result.totals.unservedKwh).toBeGreaterThan(0.2);
    expect(result.totals.cookingMealsUnmet).toBe(0);
  });

  it('dos comidas solapadas no cuentan dos veces el mismo déficit', () => {
    const at = (id: 'lunch' | 'dinner') => meal(id, { powerW: 900, durationMinutes: 60, mealHour: 13, windowStartHour: 12, windowEndHour: 14 });
    const result = runMeals([at('lunch'), at('dinner')], [], 1000);
    expect(result.totals.cookingMealsUnmet).toBe(1);
    expect(result.totals.unservedKwh).toBeCloseTo(0.9, 1);
  });

  it('la potencia de descarga de la batería se pasa al planificador YA en AC', () => {
    // 4 × 250 W = 1.000 W en DC, pero tras las pérdidas de descarga e inversor sólo salen ~830 W en AC.
    const lunch = meal('lunch', { powerW: 950, durationMinutes: 30, mealHour: 13, windowStartHour: 12, windowEndHour: 14 });
    const result = simulate(
      config({
        params: p, appliances: [], inverter: inverter({ ratedW: 5000 }), batteryCount: 4,
        battery: battery({ maxDischargeW: 250 }), grid: noGrid(),
        solar: { ...config().solar, hsp: 0 },
      }),
      { days: 1, startHour: 0, startSoc: 1, cooking: { activities: [lunch], mode: 'usual', substitution: 'electric-first', hasFuel: true } },
    );
    expect(result.cooking?.mealsCoveredByFuel).toBe(1);
    expect(result.totals.cookingMealsUnmet).toBe(0);
  });
});
