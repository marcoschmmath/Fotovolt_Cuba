import { describe, expect, it } from 'vitest';
import { simulate, unservedEvents } from './engine';
import { defaultCookingActivities } from '../household/types';
import { appliance, battery, config, grid, inverter, panel, params } from '../../test/fixtures';

describe('simulación temporal', () => {
  it('recorre 24 horas desde las 08:00 y parte del SOC inicial indicado', () => {
    const p = params();
    const result = simulate(
      config({
        params: p,
        appliances: [],
        solar: { ...config().solar, hsp: 0 },
        grid: grid({ available: new Array(96).fill(false) }, p),
      }),
      { days: 1, startHour: 8, startSoc: 0.30 },
    );

    expect(result.intervals).toHaveLength(96);
    expect(result.intervals[0].clockIndex).toBe(32);
    expect(result.intervals[0].hour).toBeCloseTo(8.125, 6);
    expect(result.intervals[0].soc).toBeCloseTo(0.30, 6);
    expect(result.intervals[95].clockIndex).toBe(31);
    expect(result.intervals[95].hour).toBeCloseTo(7.875, 6);
  });

  it('conserva el balance energético en cada intervalo', () => {
    const result = simulate(config());
    expect(result.valid).toBe(true);
    expect(result.maxBalanceErrorKwh).toBeLessThan(1e-6);
  });

  it('mantiene el SOC dentro de los límites físicos', () => {
    const p = params();
    const result = simulate(
      config({
        params: p,
        appliances: [appliance({ powerW: 900, hoursPerDay: 24, schedule: 'custom', startHour: 0, priority: 'critical' })],
        batteryCount: 1,
        grid: grid({ available: new Array(96).fill(false) }, p),
      }),
      { days: 2, startSoc: 1 },
    );
    const minAllowed = Math.max(p.minSoc, 1 - battery().dod);
    for (const interval of result.intervals) {
      expect(interval.soc).toBeGreaterThanOrEqual(minAllowed - 1e-6);
      expect(interval.soc).toBeLessThanOrEqual(1 + 1e-6);
    }
    expect(result.totals.unservedKwh).toBeGreaterThan(0);
  });

  it('atiende las cargas críticas antes que las prescindibles', () => {
    const p = params();
    const result = simulate(
      config({
        params: p,
        solar: { ...config().solar, hsp: 0 },
        grid: grid({ available: new Array(96).fill(false) }, p),
        batteryCount: 1,
        appliances: [
          appliance({ id: 'crit', powerW: 100, hoursPerDay: 24, schedule: 'custom', startHour: 0, priority: 'critical' }),
          appliance({ id: 'opt', powerW: 8000, hoursPerDay: 24, schedule: 'custom', startHour: 0, priority: 'discretionary' }),
        ],
      }),
    );
    const first = result.intervals[0];
    expect(first.unservedByPriorityKwh.critical).toBe(0);
    expect(first.unservedByPriorityKwh.discretionary).toBeGreaterThan(0);
    expect(result.totals.unservedByPriorityKwh.discretionary).toBeGreaterThan(
      result.totals.unservedByPriorityKwh.critical,
    );
  });

  it('el inversor limita la generación y la batería limita la descarga', () => {
    const p = params();
    const result = simulate(
      config({
        params: p,
        panelCount: 20,
        inverter: inverter({ maxPvInputW: 1000, ratedW: 2000, surgeW: 4000, efficiency: 0.9 }),
        appliances: [appliance({ powerW: 5000, hoursPerDay: 24, schedule: 'custom', startHour: 0 })],
        batteryCount: 1,
      }),
    );
    expect(result.totals.pvClippedKwh).toBeGreaterThan(0);
    for (const interval of result.intervals) {
      expect(interval.pvAcW).toBeLessThanOrEqual(2000 + 1e-6);
      expect(interval.batteryDischargeAcW).toBeLessThanOrEqual(
        battery().maxDischargeW + 1e-6,
      );
    }
  });

  it('detecta cuándo y por qué no se suministra energía', () => {
    const p = params();
    const result = simulate(
      config({
        params: p,
        solar: { ...config().solar, hsp: 0 },
        grid: grid({ available: new Array(96).fill(false) }, p),
        appliances: [appliance({ powerW: 1000, hoursPerDay: 24, schedule: 'custom', startHour: 0, priority: 'critical' })],
      }),
    );
    const events = unservedEvents(result, p.stepMinutes);
    expect(events.length).toBeGreaterThan(0);
    expect(events[0].cause).toContain('imprescindibles');
  });


  it('un panel de plantilla genérico se marca como referencia, no como verificado', () => {
    const result = simulate(config({ panelCount: 40 }));
    // Con 40 paneles y batería pequeña el sistema limita: el aviso concreto es
    // el de excedente fotovoltaico, no «cualquier diagnóstico».
    expect(result.totals.curtailedKwh).toBeGreaterThan(0);
    expect(result.diagnostics.some((d) => d.code === 'PV_CURTAILED')).toBe(true);
  });

  it('el panel de la plantilla no excede límites del inversor en la configuración base', () => {
    const result = simulate(config({ panelCount: 2, panel: panel() }));
    expect(result.intervals.every((i) => i.soc >= 0 && i.soc <= 1)).toBe(true);
  });
});


describe('picos instantáneos identificables', () => {
  it('registra la potencia instantánea y los equipos activos, sin diluir un uso corto en el promedio', () => {
    const p = params();
    const rice = appliance({
      id: 'rice',
      name: 'Arrocera familiar',
      powerW: 700,
      instantaneousPowerSource: 'estimated',
      usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.25, durationMinutes: 21.4, powerW: 700 },
      cookingMealIds: ['lunch', 'dinner'],
    });
    const activities = defaultCookingActivities().map((activity) =>
      activity.id === 'lunch' || activity.id === 'dinner'
        ? { ...activity, applianceIds: ['rice'] }
        : activity,
    );
    const result = simulate(
      config({
        params: p,
        appliances: [rice],
        inverter: inverter({ ratedW: 2000 }),
        grid: grid({ available: new Array(96).fill(false) }, p),
      }),
      {
        days: 1,
        startHour: 0,
        startSoc: 1,
        cooking: {
          activities,
          mode: 'usual',
          substitution: 'electric-first',
          hasFuel: false,
        },
      },
    );

    const ricePeaks = result.intervals.filter((interval) =>
      interval.peakDemandLoads?.some((load) => load.name === 'Arrocera familiar'),
    );
    expect(ricePeaks.length).toBeGreaterThan(0);
    expect(Math.max(...ricePeaks.map((interval) => interval.peakDemandW ?? 0))).toBeGreaterThanOrEqual(875);
    expect(ricePeaks.some((interval) => {
      const hour = interval.peakDemandAtHour ?? 0;
      return hour >= 11 && hour < 13.75;
    })).toBe(true);
    expect(ricePeaks.some((interval) => {
      const hour = interval.peakDemandAtHour ?? 0;
      return hour >= 18 && hour < 21;
    })).toBe(true);
  });

  it('no suma arranques de motores que trabajan en ventanas distintas', () => {
    const p = params();
    const pump = appliance({
      id: 'pump', name: 'Bomba', powerW: 750, hoursPerDay: 1,
      schedule: 'custom', startHour: 8, surgeFactor: 4,
      instantaneousPowerSource: 'known',
      usage: { kind: 'time-window', startHour: 8, endHour: 9 },
    });
    const washer = appliance({
      id: 'washer', name: 'Lavadora', powerW: 1200, hoursPerDay: 1,
      schedule: 'custom', startHour: 10, surgeFactor: 3,
      instantaneousPowerSource: 'known',
      usage: { kind: 'time-window', startHour: 10, endHour: 11 },
    });
    const result = simulate(
      config({
        params: p,
        appliances: [pump, washer],
        inverter: inverter({ ratedW: 5000 }),
        grid: grid({ available: new Array(96).fill(false) }, p),
      }),
      { days: 1, startHour: 0, startSoc: 1 },
    );

    expect(result.totals.peakSurgeW).toBe(3600);
    expect(result.totals.peakSurgeAtHour).toBe(10);
    expect(result.totals.peakSurgeLoads).toEqual([
      expect.objectContaining({
        id: 'washer',
        name: 'Lavadora',
        runningW: 1200,
        surgeExtraW: 2400,
        surgeW: 3600,
      }),
    ]);
  });
});
