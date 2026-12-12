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
  it('una arrocera de 700 W y 0,25 kWh dura 24,6 min, no 15 ni 30', () => {
    const plan = planCooking(inputFor(15, { activities: [lunchWith(['rice'])], appliances: [rice()] }));
    const [placement] = plan.placements;
    expect(placement.durationHours * 60).toBeCloseTo(24.64, 1);
    expect(placement.intervals).toBe(2);
    expect(placement.energyKwh).toBeCloseTo(0.25 * 1.15, 6);
    expect(placement.powerW).toBe(700);
  });

  it('con paso de 15 min no inventa una potencia mayor que la nominal (nunca 1.000 W)', () => {
    const plan = planCooking(inputFor(15, { activities: [lunchWith(['rice'])], appliances: [rice()] }));
    const start = plan.placements[0].startIndex;
    expect(Math.max(...plan.demandAddW)).toBeLessThanOrEqual(700 + 1e-6);
    expect(plan.demandAddW[start]).toBeCloseTo(700, 0);
    expect(plan.demandAddW[start + 1]).toBeCloseTo(700 * ((24.64 - 15) / 15), 0);
    expect(plan.demandAddW.reduce((sum, w) => sum + w, 0) * dt(15) / 1000).toBeCloseTo(0.25 * 1.15, 6);
  });

  it('dos arroceras: 0,50 kWh y 1.400 W de potencia máxima, sin pasar de ella en ningún intervalo', () => {
    const plan = planCooking(inputFor(15, { activities: [lunchWith(['rice'])], appliances: [rice({ quantity: 2 })] }));
    expect(plan.placements[0].energyKwh).toBeCloseTo(0.5 * 1.15, 6);
    expect(plan.placements[0].powerW).toBe(1400);
    expect(Math.max(...plan.demandAddW)).toBeLessThanOrEqual(1400 + 1e-6);
  });

  it.each([5, 10, 15, 30])('con paso de %i min la energía se conserva y la media nunca supera la potencia máxima', (step) => {
    const plan = planCooking(inputFor(step, { activities: [lunchWith(['rice'])], appliances: [rice()] }));
    expect(plan.demandAddW.reduce((sum, w) => sum + w, 0) * dt(step) / 1000).toBeCloseTo(0.25 * 1.15, 6);
    expect(Math.max(...plan.demandAddW)).toBeLessThanOrEqual(700 + 1e-6);
  });

  it('aplica márgenes conservadores a energía y potencia cuando la placa no está confirmada', () => {
    const uncertainRice = rice({ instantaneousPowerSource: 'unknown' });
    const plan = planCooking(inputFor(15, { activities: [lunchWith(['rice'])], appliances: [uncertainRice] }));
    const [placement] = plan.placements;
    expect(placement.powerW).toBeCloseTo(875, 6);
    expect(placement.energyKwh).toBeCloseTo(0.25 * 1.15, 6);
    expect(placement.durationHours * 60).toBeCloseTo(24.64, 1);
  });

  it('una ventana más corta que el proceso no programa una comida eléctrica «partida»', () => {
    const window = { windowStartHour: 12, windowEndHour: 12.25 }; // 15 min < 24,6 min
    const withFuel = planCooking(inputFor(15, { activities: [lunchWith(['rice'], window)], appliances: [rice()], hasFuel: true }));
    expect(withFuel.placements).toHaveLength(1);
    expect(withFuel.placements[0].coveredByFuel).toBe(true);
    expect(withFuel.placements[0].windowExceeded).toBe(true);
    const noFuel = planCooking(inputFor(15, { activities: [lunchWith(['rice'], window)], appliances: [rice()] }));
    expect(noFuel.placements[0].energyKwh).toBeCloseTo(0.25 * 1.15, 6); // se conserva completa y se avisa
  });

  it('redondea el inicio hacia dentro de la ventana, nunca antes de ella', () => {
    const activity = lunchWith(['rice'], { mealHour: 13.5, windowStartHour: 12.1, windowEndHour: 14.5 });
    const plan = planCooking(inputFor(15, { activities: [activity], appliances: [rice()], mode: 'usual' }));
    expect(plan.placements[0].startIndex * 0.25).toBeGreaterThanOrEqual(12.1);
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
    const result = runMeals([lunch], [washer], 1200);
    expect(result.totals.unservedKwh).toBeGreaterThan(0.2);
    expect(result.totals.cookingMealsUnmet).toBe(0);
  });

  it('dos comidas solapadas no cuentan dos veces el mismo déficit', () => {
    const at = (id: 'lunch' | 'dinner') => meal(id, { powerW: 900, durationMinutes: 60, mealHour: 13, windowStartHour: 12, windowEndHour: 14 });
    const result = runMeals([at('lunch'), at('dinner')], [], 1500);
    expect(result.totals.cookingMealsUnmet).toBe(1);
    expect(result.totals.unservedKwh).toBeCloseTo(0.9 * 1.15, 1);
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

describe('planificación conservadora de la potencia eléctrica', () => {
  const heavy = (over: Partial<CookingActivity> = {}) => meal('lunch', {
    powerW: 1800,
    durationMinutes: 30,
    mealHour: 13,
    windowStartHour: 12,
    windowEndHour: 14,
    ...over,
  });

  it('no acepta una comida de 1.800 W con sólo 1.720 W de red por una tolerancia porcentual', () => {
    const plan = planCooking(inputFor(15, {
      activities: [heavy()],
      gridAvailable: new Array(96).fill(true),
      gridImportLimitW: 1720,
      inverterAcLimitW: 3000,
      batteryAcLimitW: 0,
      hasFuel: true,
      substitution: 'electric-first',
    }));
    expect(plan.placements[0].coveredByFuel).toBe(true);
    expect(plan.placements[0].electricalCoverage).toBe(0);
    expect(plan.demandAddW.every((watts) => watts === 0)).toBe(true);
  });

  it('electric-first combina red y batería: exige a la batería sólo la potencia residual', () => {
    const plan = planCooking(inputFor(15, {
      activities: [heavy()],
      gridAvailable: new Array(96).fill(true),
      gridImportLimitW: 1400,
      inverterAcLimitW: 2500,
      batteryAcLimitW: 900,
      hasFuel: true,
      substitution: 'electric-first',
    }));
    expect(plan.placements[0].coveredByFuel).toBe(false);
    expect(plan.placements[0].electricalCoverage).toBe(1);
    expect(plan.demandAddW.some((watts) => watts > 0)).toBe(true);
  });

  it('fuel-first sí sustituye una comida cuando la red no alcanza y habría que usar batería', () => {
    const plan = planCooking(inputFor(15, {
      activities: [heavy()],
      gridAvailable: new Array(96).fill(true),
      gridImportLimitW: 1400,
      inverterAcLimitW: 2500,
      batteryAcLimitW: 900,
      hasFuel: true,
      substitution: 'fuel-first',
    }));
    expect(plan.placements[0].coveredByFuel).toBe(true);
    expect(plan.demandAddW.every((watts) => watts === 0)).toBe(true);
  });

  it('una comida desactivada no reduce la energía asignada a otra comida que siga activa', () => {
    const rice = appliance({
      id: 'rice', name: 'Arrocera', category: 'Cocina', powerW: 700,
      usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.25, durationMinutes: 21.43, powerW: 700 },
    });
    const breakfast = meal('breakfast', { enabled: false, applianceIds: ['rice'] });
    const lunch = meal('lunch', { enabled: true, applianceIds: ['rice'] });
    const plan = planCooking(inputFor(15, {
      activities: [breakfast, lunch], appliances: [rice], hasFuel: true,
      substitution: 'electric-first',
    }));
    expect(plan.placements).toHaveLength(1);
    expect(plan.placements[0].activityId).toBe('lunch');
    expect(plan.placements[0].energyKwh).toBeCloseTo(0.25 * 1.15, 6);
  });
});

describe('picos globales y datos de potencia no confirmados', () => {
  const p = designParams();
  const gridOff = () => grid({ available: new Array(96).fill(false) }, p);

  it('el pico de diseño incluye la potencia de las comidas genéricas', () => {
    const lunch = meal('lunch', {
      powerW: 1800,
      durationMinutes: 30,
      mealHour: 13,
      windowStartHour: 12,
      windowEndHour: 14,
    });
    const result = simulate(
      config({ params: p, appliances: [], inverter: inverter({ ratedW: 5000 }), grid: gridOff() }),
      { days: 1, startHour: 0, startSoc: 1, cooking: { activities: [lunch], mode: 'usual', substitution: 'never', hasFuel: false } },
    );
    expect(result.totals.peakSurgeW).toBeGreaterThanOrEqual(1800);
  });

  it('advierte cuando una carga tiene energía declarada pero no potencia instantánea confirmada', () => {
    const uncertainFridge = appliance({
      id: 'uncertain-fridge',
      name: 'Nevera sin potencia confirmada',
      powerW: 150,
      usage: { kind: 'continuous', dailyKwh: 1.2 },
      consumption: { kwh: 365, per: 'year' },
      instantaneousPowerSource: 'unknown',
      profile: 'cyclic',
      priority: 'critical',
    });
    const result = simulate(
      config({ params: p, appliances: [uncertainFridge], inverter: inverter({ ratedW: 5000 }), grid: gridOff() }),
      { days: 1, startHour: 0, startSoc: 1 },
    );
    expect(result.diagnostics.some((item) => item.code === 'POWER_ESTIMATE_UNVERIFIED')).toBe(true);
  });
});


describe('cobertura de cocina saliendo del despacho real', () => {
  function run({ gridW = 0, battW = 0, noSoc = false, pvW = 0, hasFuel = true,
    substitution = 'electric-first', stepMinutes = 15 }:
    { gridW?: number; battW?: number; noSoc?: boolean; pvW?: number; hasFuel?: boolean;
      substitution?: 'electric-first' | 'fuel-first' | 'never'; stepMinutes?: number } = {}) {
    const p = designParams({ stepMinutes, minSoc: 0.2, dod: 0.8 });
    const base = config();
    const hornilla = appliance({ id: 'hornilla', name: 'Hornilla', powerW: 1800, cookingMealIds: ['lunch'] });
    return simulate(config({
      params: p,
      panelCount: pvW > 0 ? 30 : 0,
      inverter: inverter({ efficiency: 1, ratedW: 2500, maxPvInputW: pvW, maxDischargeA: 100, gridChargerW: 0 }),
      battery: battery({ nominalV: 50, nominalKwh: 5, maxDischargeW: battW, dischargeEff: 1, dod: 0.8 }),
      grid: grid({ maxPowerW: gridW, available: Array(1440 / stepMinutes).fill(gridW > 0) }, p),
      solar: { ...base.solar, hsp: pvW > 0 ? 6 : 0 },
      appliances: [hornilla],
    }), {
      startSoc: noSoc ? 0.2 : 0.9,
      cooking: {
        mode: 'usual', substitution, hasFuel,
        activities: [lunchWith(['hornilla'], { mealHour: 12.5, windowStartHour: 12, windowEndHour: 13, durationMinutes: 30 })],
      },
    });
  }

  it('1.720 W no sirven la hornilla confirmada de 1.800 W', () => {
    const result = run({ gridW: 1720, hasFuel: false });
    expect(result.totals.unservedKwh).toBeCloseTo(0.9, 8);
    expect(result.totals.cookingMealsUnmet).toBe(1);
  });

  it.each([5, 15, 30])('1.400 W de red + 800 W de batería: sólo extrae 400 W con paso de %i min', (stepMinutes) => {
    const result = run({ gridW: 1400, battW: 800, stepMinutes });
    expect(result.valid).toBe(true);
    expect(result.totals.cookingMealsSubstituted).toBe(0);
    expect(result.totals.unservedKwh).toBeCloseTo(0, 9);
    expect(result.totals.batteryDischargeKwh).toBeCloseTo(0.2, 9);
    expect(result.diagnostics.some(({ code }) => code === 'GRID_ASSIST_UNVERIFIED')).toBe(true);
  });

  it('sin SOC disponible sustituye la comida completa sólo si la política lo permite', () => {
    const allowed = run({ gridW: 1400, battW: 800, noSoc: true });
    expect(allowed.totals.cookingMealsSubstituted).toBe(1);
    expect(allowed.totals.cookingEnergyAvoidedKwh).toBeCloseTo(0.9, 9);
    expect(allowed.totals.gridKwh).toBeCloseTo(0, 9);
    const denied = run({ gridW: 1400, battW: 800, noSoc: true, substitution: 'never' });
    expect(denied.totals.cookingMealsUnmet).toBe(1);
    expect(denied.totals.unservedKwh).toBeGreaterThan(0);
  });

  it('fuel-first respeta el límite FV de entrada, aunque haya producción sobrante', () => {
    const result = run({ pvW: 1500, substitution: 'fuel-first' });
    expect(result.totals.pvClippedKwh).toBeGreaterThan(0);
    expect(result.totals.cookingMealsSubstituted).toBe(1);
    expect(result.totals.cookingEnergyAvoidedKwh).toBeCloseTo(0.9, 9);
  });

  it('la comida puede usar la reserva, pero una carga de igual prioridad no recibe esa excepción', () => {
    const p = designParams({ stepMinutes: 15, minSoc: 0.2, dod: 0.8 });
    const hornilla = appliance({ id: 'hornilla', powerW: 1800 });
    const lights = appliance({ id: 'lights', powerW: 200, schedule: 'custom', startHour: 12, hoursPerDay: 0.5, priority: 'critical' });
    const result = simulate(config({
      params: p, panelCount: 0,
      appliances: [hornilla, lights],
      grid: grid({ available: Array(96).fill(false) }, p),
      inverter: inverter({ efficiency: 1, ratedW: 2500, maxDischargeA: 100 }),
      battery: battery({ nominalV: 50, nominalKwh: 5, maxDischargeW: 2500, dischargeEff: 1, dod: 0.8 }),
    }), {
      startSoc: 0.5, socFloorByInterval: Array(96).fill(0.5),
      cooking: {
        mode: 'usual', substitution: 'never', hasFuel: false,
        activities: [lunchWith(['hornilla'], { mealHour: 12.5, windowStartHour: 12, windowEndHour: 13, durationMinutes: 30 })],
      },
    });
    expect(result.valid).toBe(true);
    expect(result.totals.cookingMealsUnmet).toBe(0);
    expect(result.totals.servedKwh).toBeCloseTo(0.9, 9);
    expect(result.totals.unservedKwh).toBeCloseTo(0.1, 9);
  });

  it('permite cargas ordinarias usar la batería si el ciclo empieza por debajo de la reserva, hasta recuperarla', () => {
    const p = designParams({ stepMinutes: 15, minSoc: 0.2, dod: 0.8 });
    const load = appliance({
      id: 'ordinary', name: 'Carga ordinaria', powerW: 200,
      schedule: 'custom', startHour: 12, hoursPerDay: 0.5, priority: 'critical',
    });
    const result = simulate(config({
      params: p, panelCount: 0, appliances: [load],
      grid: grid({ available: Array(96).fill(false) }, p),
      inverter: inverter({ efficiency: 1, ratedW: 2500, maxDischargeA: 100 }),
      battery: battery({ nominalV: 50, nominalKwh: 5, maxDischargeW: 2500, dischargeEff: 1, dod: 0.8 }),
    }), { startSoc: 0.3, socFloorByInterval: Array(96).fill(0.5) });

    expect(result.totals.servedKwh).toBeCloseTo(0.1, 9);
    expect(result.totals.unservedKwh).toBeCloseTo(0, 9);
    expect(result.totals.batteryDischargeKwh).toBeCloseTo(0.1, 9);
    expect(result.totals.finalSoc).toBeCloseTo(0.28, 9);
  });

  it('avisa cuando el redondeo saca la preparación de una ventana de duración suficiente', () => {
    const activity = lunchWith(['hornilla'], { mealHour: 12.35, windowStartHour: 12.1, windowEndHour: 12.35, durationMinutes: 15 });
    const hornilla = appliance({ id: 'hornilla', powerW: 1800 });
    const result = planCooking(inputFor(15, { activities: [activity], appliances: [hornilla], hasFuel: true }));
    expect(result.placements[0]).toMatchObject({ windowExceeded: true, coveredByFuel: true });
  });
});
