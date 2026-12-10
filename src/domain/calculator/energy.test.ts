import { describe, expect, it } from 'vitest';
import {
  analyzeEnergy,
  buildDailyDemand,
  dutyOnFraction,
  effectivePowerW,
  peakDesignW,
} from './energy';
import { appliance, params } from '../../test/fixtures';
import { wattsFromLabel } from './consumption';

describe('demanda temporal de modelos de utilización', () => {
  it('integrates short per-use events through interval overlap instead of midpoint sampling', () => {
    const coffee = appliance({
      quantity: 1,
      powerW: 900,
      usage: { kind: 'per-use', usesPerDay: 1, energyPerUseKwh: 0.10, durationMinutes: 6.67, powerW: 900 },
      schedule: 'custom',
      startHour: 8,
    });
    const demand = buildDailyDemand([coffee], params({ stepMinutes: 15 }));
    const integrated = demand.reduce((sum, interval) => sum + interval.totalW * params({ stepMinutes: 15 }).stepMinutes / 60 / 1000, 0);
    expect(integrated).toBeCloseTo(0.10 * 1.15, 6);
    expect(demand.reduce((peak, interval) => Math.max(peak, interval.instantaneousW ?? 0), 0)).toBeGreaterThanOrEqual(900);
  });

  it('integrates an arrocera event at 700 W and preserves 700 W instantaneous power', () => {
    const rice = appliance({
      quantity: 1,
      powerW: 700,
      usage: { kind: 'per-use', usesPerDay: 1, energyPerUseKwh: 0.25, durationMinutes: 21.43, powerW: 700 },
      schedule: 'custom',
      startHour: 8,
    });
    const demand = buildDailyDemand([rice], params({ stepMinutes: 15 }));
    const p = params({ stepMinutes: 15 });
    const integrated = demand.reduce((sum, interval) => sum + interval.totalW * p.stepMinutes / 60 / 1000, 0);
    expect(integrated).toBeCloseTo(0.25 * 1.15, 6);
    expect(demand.reduce((peak, interval) => Math.max(peak, interval.instantaneousW ?? 0), 0)).toBeGreaterThanOrEqual(700);
  });

  it('multiplies per-use energy and instantaneous power by appliance quantity', () => {
    const rice = appliance({
      quantity: 2,
      powerW: 700,
      usage: { kind: 'per-use', usesPerDay: 1, energyPerUseKwh: 0.25, durationMinutes: 21.43, powerW: 700 },
      schedule: 'custom',
      startHour: 8,
    });
    const demand = buildDailyDemand([rice], params({ stepMinutes: 15 }));
    const p = params({ stepMinutes: 15 });
    const integrated = demand.reduce((sum, interval) => sum + interval.totalW * p.stepMinutes / 60 / 1000, 0);
    expect(integrated).toBeCloseTo(0.50 * 1.15, 6);
    expect(demand.reduce((peak, interval) => Math.max(peak, interval.instantaneousW ?? 0), 0)).toBeGreaterThanOrEqual(1400);
  });


  it('nevera ciclica integra 1,2 kWh/día y conserva 150 W de funcionamiento y 450 W con arranque', () => {
    const fridge = appliance({
      quantity: 1,
      powerW: 150,
      usage: { kind: 'continuous', dailyKwh: 1.2 },
      profile: 'cyclic',
      dutyCycle: 0.333,
      surgeFactor: 3,
    });
    const p = params({ stepMinutes: 15, cyclicCycleMinutes: 20 });
    const demand = buildDailyDemand([fridge], p);
    const integrated = demand.reduce((sum, interval) => sum + interval.totalW * p.stepMinutes / 60 / 1000, 0);
    const energy = analyzeEnergy([fridge], p, demand);
    expect(integrated).toBeCloseTo(1.2 * 1.15, 2);
    expect(energy.peakSimultaneousW).toBeGreaterThanOrEqual(150);
    expect(peakDesignW(energy)).toBeGreaterThanOrEqual(450);
  });

  it('lavadora conserva 2.100 W máximos aunque el promedio sea 0,257 kWh/día', () => {
    const washer = appliance({
      quantity: 1,
      powerW: 2100,
      usage: { kind: 'weekly-cycle', cyclesPerWeek: 3, energyPerCycleKwh: 0.6, durationMinutes: 60, powerW: 2100 },
      schedule: 'custom',
      startHour: 10,
    });
    const energy = analyzeEnergy([washer], params({ stepMinutes: 15 }));
    expect(energy.dailyKwh).toBeCloseTo(0.257142857 * 1.15, 3);
    expect(energy.peakSimultaneousW).toBe(2100);
  });

  it('luces cruzadas no consumen fuera del horario', () => {
    const lights = appliance({ quantity: 4, powerW: 9, usage: { kind: 'time-window', startHour: 22, endHour: 6 }, dutyCycle: 1 });
    const demand = buildDailyDemand([lights], params({ stepMinutes: 15 }));
    expect(demand.find((interval) => interval.hour >= 12 && interval.hour < 12.25)?.totalW ?? 0).toBe(0);
    expect(demand.find((interval) => interval.hour >= 23 && interval.hour < 23.25)?.totalW).toBe(36);
  });
});

describe('energía y perfiles de carga', () => {
  it('E_d = Σ(P·n·h)/1000 para un equipo diurno', () => {
    const p = params();
    const energy = analyzeEnergy([appliance({ powerW: 100, hoursPerDay: 5 })], p);
    expect(energy.dailyKwh).toBeCloseTo(0.5, 6);
    expect(energy.nightKwh).toBeCloseTo(0, 6);
    expect(energy.peakSimultaneousW).toBe(100);
  });

  it('clasifica la energía nocturna según la franja configurada', () => {
    const energy = analyzeEnergy(
      [appliance({ powerW: 200, hoursPerDay: 4, schedule: 'night' })],
      params(),
    );
    expect(energy.dailyKwh).toBeCloseTo(0.8, 6);
    expect(energy.nightKwh).toBeCloseTo(0.8, 6);
  });

  it('reparte el perfil "ambos" entre día y noche', () => {
    const energy = analyzeEnergy(
      [appliance({ powerW: 100, hoursPerDay: 6, schedule: 'both' })],
      params(),
    );
    expect(energy.dailyKwh).toBeCloseTo(0.6, 6);
    expect(energy.nightKwh).toBeGreaterThan(0);
    expect(energy.nightKwh).toBeLessThan(0.6);
  });

  it('el ciclo de trabajo conserva la energía media', () => {
    const p = params({ cyclicCycleMinutes: 20 });
    const energy = analyzeEnergy(
      [appliance({ powerW: 100, hoursPerDay: 2, dutyCycle: 0.5, profile: 'cyclic' })],
      p,
    );
    expect(energy.dailyKwh).toBeCloseTo(0.1, 6);
  });

  it('dutyOnFraction respeta los límites 0 y 1', () => {
    expect(dutyOnFraction(0, 0.25, 0, 0.25)).toBe(0);
    expect(dutyOnFraction(0, 0.25, 1, 0.25)).toBe(1);
    const value = dutyOnFraction(0, 0.25, 0.5, 0.25);
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(1);
  });

  it('estima vatios desde BTU/h con el EER configurable y marca la estimación', () => {
    const p = params({ acEer: 10 });
    const a = appliance({ btuPerHour: 12000, powerW: 1200, powerIsEstimate: true });
    expect(effectivePowerW(a, p)).toBeCloseTo(1200, 6);
    const corrected = appliance({ btuPerHour: 12000, powerW: 900, powerIsEstimate: false });
    expect(effectivePowerW(corrected, p)).toBe(900);
  });

  it('el pico de diseño suma los arranques posibles de todos los motores para no infra-dimensionar', () => {
    const energy = analyzeEnergy(
      [
        appliance({ id: 'a', powerW: 100, hoursPerDay: 3, surgeFactor: 4 }),
        appliance({ id: 'b', powerW: 200, hoursPerDay: 3, surgeFactor: 5 }),
      ],
      params(),
    );
    // simultánea 300 W + incrementos 100*(4-1) + 200*(5-1) = 1.400 W
    expect(peakDesignW(energy)).toBeCloseTo(1400, 6);
  });

  it('la serie temporal y el resumen coinciden', () => {
    const p = params();
    const items = [appliance(), appliance({ id: 'a2', powerW: 50, hoursPerDay: 2, schedule: 'night', priority: 'important' })];
    const demand = buildDailyDemand(items, p);
    const energy = analyzeEnergy(items, p, demand);
    const summed = demand.reduce((sum, d) => sum + d.totalW * (p.stepMinutes / 60) / 1000, 0);
    expect(energy.dailyKwh).toBeCloseTo(summed, 9);
    expect(energy.byPriorityKwh.important).toBeCloseTo(0.1, 6);
  });
});

describe('consumo de la etiqueta', () => {
  it('la energía diaria es la de la etiqueta (365 kWh al año = 1 kWh al día)', () => {
    const energy = analyzeEnergy([appliance({ powerW: 999, hoursPerDay: 5, consumption: { kwh: 365, per: 'year' } })], params());
    expect(energy.dailyKwh).toBeCloseTo(1, 6);
  });

  it('separa la energía de etiqueta de la potencia instantánea conocida', () => {
    const known = appliance({ powerW: 5000, hoursPerDay: 4, consumption: { kwh: 146, per: 'year' }, instantaneousPowerSource: 'known' });
    expect(effectivePowerW(known, params())).toBe(5000);
    expect(analyzeEnergy([known], params()).dailyKwh).toBeCloseTo(146 / 365, 6);

    const unknown = appliance({ powerW: 5000, hoursPerDay: 4, consumption: { kwh: 146, per: 'year' }, instantaneousPowerSource: 'unknown' });
    expect(effectivePowerW(unknown, params())).toBe(0);
    expect(analyzeEnergy([unknown], params()).dailyKwh).toBeCloseTo(146 / 365, 6);
  });

  it('la cantidad multiplica el consumo de UN equipo', () => {
    const one = analyzeEnergy([appliance({ quantity: 1, hoursPerDay: 5, consumption: { kwh: 60, per: 'month' } })], params());
    const three = analyzeEnergy([appliance({ quantity: 3, hoursPerDay: 5, consumption: { kwh: 60, per: 'month' } })], params());
    expect(three.dailyKwh).toBeCloseTo(3 * one.dailyKwh, 6);
  });

  it('año, mes y día de la misma etiqueta dan la misma energía', () => {
    const daily = (kwh: number, per: 'day' | 'month' | 'year') =>
      analyzeEnergy([appliance({ hoursPerDay: 6, consumption: { kwh, per } })], params()).dailyKwh;
    expect(daily(730, 'year')).toBeCloseTo(daily(730 / 12, 'month'), 6);
    expect(daily(730, 'year')).toBeCloseTo(daily(2, 'day'), 6);
  });

  it('una nevera con ciclo de trabajo conserva la energía de la etiqueta', () => {
    const fridge = appliance({ hoursPerDay: 24, schedule: 'both', dutyCycle: 0.35, profile: 'cyclic', consumption: { kwh: 300, per: 'year' } });
    expect(analyzeEnergy([fridge], params({ cyclicCycleMinutes: 20 })).dailyKwh).toBeCloseTo(300 / 365, 2);
  });

  it('cambia la hora de uso y cambia la potencia, no la energía', () => {
    const at = (hoursPerDay: number) => appliance({ hoursPerDay, consumption: { kwh: 146, per: 'year' } });
    expect(wattsFromLabel(at(5).consumption!, 5)).toBeGreaterThan(wattsFromLabel(at(8).consumption!, 8));
    expect(analyzeEnergy([at(5)], params()).dailyKwh).toBeCloseTo(analyzeEnergy([at(8)], params()).dailyKwh, 6);
  });

  it('la energía de la etiqueta llega a los intervalos horarios que consume el simulador', () => {
    const label = appliance({ hoursPerDay: 24, schedule: 'both', consumption: { kwh: 876, per: 'year' } }); // 2,4 kWh al día
    const plain = appliance({ hoursPerDay: 24, schedule: 'both', powerW: 100 }); // 2,4 kWh al día
    const intervalsKwh = (item: ReturnType<typeof appliance>) => {
      const demand = buildDailyDemand([item], params());
      return demand.reduce((sum, interval) => sum + interval.totalW, 0) * (24 / demand.length) / 1000;
    };
    expect(intervalsKwh(label)).toBeGreaterThan(0);
    expect(intervalsKwh(label)).toBeCloseTo(intervalsKwh(plain), 6);
  });

  it('sin horas de uso el equipo no consume y no rompe nada', () => {
    const energy = analyzeEnergy([appliance({ hoursPerDay: 0, consumption: { kwh: 146, per: 'year' } })], params());
    expect(energy.dailyKwh).toBe(0);
  });

  it('un consumo de 0 kWh no cuenta: se usa la potencia escrita', () => {
    expect(effectivePowerW(appliance({ powerW: 80, consumption: { kwh: 0, per: 'year' } }), params())).toBe(80);
  });
});
