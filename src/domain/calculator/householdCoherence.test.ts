import { describe, expect, it } from 'vitest';
import { APPLIANCE_TEMPLATES, templateToAppliance } from '../catalog/appliances';
import { DEFAULT_COOKING, cookingActivities, defaultCookingActivities, type HouseholdProfile } from '../household/types';
import { simulate } from '../simulator/engine';
import { electricalDemand, householdEnergySummary, nightCookingReserveKwh, ordinaryAppliances } from './loads';
import { appliance, battery, config, grid, inverter, params } from '../../test/fixtures';
import type { Appliance } from '../core/types';

const template = (name: string, over: Partial<Appliance> = {}): Appliance => ({
  ...templateToAppliance(APPLIANCE_TEMPLATES.find((item) => item.name === name)!, name),
  ...over,
});

function household(appliances: Appliance[], activities = defaultCookingActivities(), over: Partial<HouseholdProfile> = {}): HouseholdProfile {
  return {
    id: 'h1', name: 'Casa', appliances, cooking: { ...DEFAULT_COOKING }, activities,
    night: { essentialIds: [] }, voltage: 'both', createdAt: '2026-01-01', updatedAt: '2026-01-01', ...over,
  };
}
const withMeals = (map: Record<string, string[]>) =>
  defaultCookingActivities().map((activity) => ({ ...activity, applianceIds: map[activity.id] ?? [] }));

describe('el resumen del hogar coincide con la energía que integra la simulación', () => {
  const p = params();
  const rice = () => template('Arrocera familiar', { id: 'rice' });
  const kettle = () => template('Hervidor de agua', { id: 'kettle' });
  const fryer = () => template('Freidora de aire', { id: 'fryer' });
  const fridge = () => template('Nevera', { id: 'fridge' });

  const scenarios: Array<[string, Appliance[], Record<string, string[]>]> = [
    ['sin equipos de cocina asociados', [fridge()], {}],
    ['una arrocera en dos comidas', [fridge(), rice()], { lunch: ['rice'], dinner: ['rice'] }],
    ['un ciclo semanal repartido entre dos comidas', [fridge(), fryer()], { lunch: ['fryer'], dinner: ['fryer'] }],
    ['varios equipos en una comida', [fridge(), rice(), kettle()], { breakfast: ['kettle'], lunch: ['rice', 'kettle'] }],
  ];

  it.each(scenarios)('%s', (_name, appliances, map) => {
    const home = household(appliances, withMeals(map));
    const summary = householdEnergySummary(home, p);
    const result = simulate(
      config({
        params: p, appliances: home.appliances.map((item) => ({ ...item, cookingMealIds: Object.entries(map).filter(([, ids]) => ids.includes(item.id)).map(([meal]) => meal) })),
        inverter: inverter({ ratedW: 10000 }), battery: battery(), batteryCount: 4, grid: grid({ available: new Array(96).fill(true), maxPowerW: 10000 }, p),
      }),
      { days: 1, startHour: 0, startSoc: 1, cooking: { activities: cookingActivities(home), mode: 'usual', substitution: 'never', hasFuel: false } },
    );
    expect(result.totals.demandKwh).toBeCloseTo(summary.dailyKwh, 2);
  });

  it.each([5, 10, 15, 30])('con paso de %i min la simulación integra la misma energía que el resumen', (stepMinutes) => {
    const q = params({ stepMinutes });
    const count = 1440 / stepMinutes;
    const map = { lunch: ['rice'], dinner: ['rice'] };
    const home = household([fridge(), rice()], withMeals(map));
    const result = simulate(
      config({
        params: q,
        appliances: home.appliances.map((item) => ({ ...item, cookingMealIds: Object.entries(map).filter(([, ids]) => ids.includes(item.id)).map(([meal]) => meal) })),
        inverter: inverter({ ratedW: 10000 }), battery: battery(), batteryCount: 4,
        grid: grid({ available: new Array(count).fill(true), maxPowerW: 10000 }, q),
      }),
      { days: 1, startHour: 0, startSoc: 1, cooking: { activities: cookingActivities(home), mode: 'usual', substitution: 'never', hasFuel: false } },
    );
    expect(result.totals.demandKwh).toBeCloseTo(householdEnergySummary(home, q).dailyKwh, 2);
    expect(result.totals.unservedKwh).toBeLessThan(1e-6);
  });

  it('día + noche = total', () => {
    const home = household([fridge(), rice()], withMeals({ lunch: ['rice'], dinner: ['rice'] }));
    const summary = householdEnergySummary(home, p);
    expect(summary.dayKwh + summary.nightKwh).toBeCloseTo(summary.dailyKwh, 6);
  });
});

describe('la comida del resumen usa la duración real de sus equipos', () => {
  const p = params();
  it('una cena con una arrocera (21 min) reparte día y noche con 21 min, no con la duración genérica de 60', () => {
    const rice = template('Arrocera familiar', { id: 'rice' });
    // Se sirve a las 19,3 h: el proceso real va de 18,94 h a 19,30 h, y la noche empieza a las 19 h.
    const activities = defaultCookingActivities().map((activity) =>
      activity.id === 'dinner' ? { ...activity, applianceIds: ['rice'], mealHour: 19.3, windowStartHour: 17, windowEndHour: 21 } : { ...activity, enabled: false },
    );
    const summary = householdEnergySummary(household([rice], activities, { cooking: { ...DEFAULT_COOKING, fuelKind: 'gas', fuelConfirmed: true } }), { ...p, nightStart: 19, nightEnd: 7 });
    const real = 0.3 / (21.43 / 60); // fracción nocturna con la duración real
    expect(summary.nightKwh / 0.25).toBeCloseTo(real, 1);
    expect(summary.nightKwh / 0.25).toBeGreaterThan(0.5); // con 60 min saldría ≈ 0,3
  });
});

describe('la potencia del resumen incluye la cocina y las comidas simultáneas', () => {
  const p = params();
  const mealAt = (id: 'lunch' | 'dinner', powerW: number) => ({
    ...defaultCookingActivities().find((activity) => activity.id === id)!,
    powerW, durationMinutes: 30, mealHour: 13, windowStartHour: 12, windowEndHour: 14, applianceIds: [] as string[],
  });

  // Las comidas sólo existen si el hogar tiene algún equipo de cocina.
  const stove = () => appliance({ id: 'stove', category: 'Cocina', powerW: 100, hoursPerDay: 0.1 });

  it('dos comidas a la misma hora suman su potencia', () => {
    const home = household([stove()], [mealAt('lunch', 1000), mealAt('dinner', 800)]);
    expect(householdEnergySummary(home, p).peakSimultaneousW).toBeGreaterThanOrEqual(1800);
  });

  it('el pico incluye la potencia de una comida y el de los demás equipos que funcionan a la vez', () => {
    const fan = appliance({ id: 'fan', powerW: 60, hoursPerDay: 24, schedule: 'both', dutyCycle: 1 });
    const home = household([fan, stove()], [mealAt('lunch', 1500)]);
    expect(householdEnergySummary(home, p).peakSimultaneousW).toBeGreaterThanOrEqual(1560);
    expect(electricalDemand(home, p).continuousW).toBeGreaterThanOrEqual(1560);
  });

  it('sólo los usos adicionales del equipo asociado son demanda ordinaria', () => {
    const rice = template('Arrocera familiar', { id: 'rice' });
    const activities = withMeals({ lunch: ['rice'] });
    expect(ordinaryAppliances([rice], activities)).toEqual([expect.objectContaining({ usage: expect.objectContaining({ usesPerDay: 1 }) })]);
    expect(ordinaryAppliances([rice], withMeals({}))).toHaveLength(1);
  });
});


describe('reserva nocturna conservadora de comidas flexibles', () => {
  const p = params();

  it('reserva el evento completo si la ventana de preparación puede desplazarse a la noche', () => {
    const rice = template('Arrocera familiar', { id: 'rice' });
    const activities = defaultCookingActivities().map((activity) => activity.id === 'dinner'
      ? { ...activity, applianceIds: ['rice'], mealHour: 18.5, windowStartHour: 17.5, windowEndHour: 20.5 }
      : { ...activity, enabled: false });
    // Con combustible confirmado, las dos comidas desactivadas quedan fuera
    // de este caso, que aísla la reserva del evento flexible.
    const home = household([rice], activities, {
      cooking: { ...DEFAULT_COOKING, fuelKind: 'gas', fuelConfirmed: true },
    });
    const reserve = nightCookingReserveKwh(home, { ...p, nightStart: 19, nightEnd: 7 });
    // La hora preferida puede quedar antes de las 19:00, pero el modo flexible
    // tiene una ventana que alcanza la noche. Reservar sólo la fracción actual
    // permitiría gastar energía que una reprogramación podría necesitar.
    expect(reserve).toBeCloseTo(0.25 * 1.15, 6);
  });

  it('reserva una comida obligatoria que acaba de noche aunque su ventana termine a las 19', () => {
    const rice = template('Arrocera familiar', { id: 'rice' });
    const activities = defaultCookingActivities().filter(({ id }) => id === 'dinner').map((activity) => ({
      ...activity, applianceIds: ['rice'], mealHour: 19, windowStartHour: 18.75, windowEndHour: 19,
    }));
    expect(nightCookingReserveKwh(household([rice], activities), { ...p, nightStart: 19, nightEnd: 7 }))
      .toBeCloseTo(0.25 * 1.15, 6);
  });
});
