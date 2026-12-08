import { describe, expect, it } from 'vitest';
import {
  PERIOD_DAYS,
  convertConsumption,
  dailyWhFromWatts,
  fromDailyKwh,
  kwhFromCycles,
  labelDailyWh,
  toDailyKwh,
  wattsFromDailyWh,
  wattsFromLabel,
  wattsFromVoltsAmps,
  usageDailyKwh,
} from './consumption';
import { effectivePowerW } from './energy';
import { appliance, params } from '../../test/fixtures';

/** Conversiones de las etiquetas: las mismas reglas y los mismos ejemplos que explica «Aprender». */
describe('kWh por año, por mes y por día', () => {
  it('un año tiene 365 días y un mes medio, 365 ÷ 12', () => {
    expect(PERIOD_DAYS.day).toBe(1);
    expect(PERIOD_DAYS.year).toBe(365);
    expect(PERIOD_DAYS.month).toBeCloseTo(30.4167, 4);
  });

  it('365 kWh al año son 1 kWh al día y unos 30,4 al mes', () => {
    expect(toDailyKwh(365, 'year')).toBeCloseTo(1, 9);
    expect(convertConsumption(365, 'year', 'month')).toBeCloseTo(30.4167, 3);
  });

  it('60 kWh al mes son casi 2 kWh al día y 720 al año', () => {
    expect(toDailyKwh(60, 'month')).toBeCloseTo(1.9726, 3);
    expect(convertConsumption(60, 'month', 'year')).toBeCloseTo(720, 9);
  });

  it('ir y volver no cambia el valor', () => {
    for (const from of ['day', 'month', 'year'] as const) {
      for (const to of ['day', 'month', 'year'] as const) {
        expect(convertConsumption(convertConsumption(123.4, from, to), to, from)).toBeCloseTo(123.4, 9);
      }
    }
    expect(fromDailyKwh(toDailyKwh(300, 'year'), 'year')).toBeCloseTo(300, 9);
  });

  it('el mismo periodo no cambia nada y un mes es la doceava parte de un año', () => {
    expect(convertConsumption(50, 'month', 'month')).toBeCloseTo(50, 9);
    expect(convertConsumption(120, 'year', 'month')).toBeCloseTo(10, 9);
  });

  it('kWh pasan a Wh al multiplicar por 1.000', () => {
    expect(labelDailyWh({ kwh: 365, per: 'year' })).toBeCloseTo(1000, 6);
    expect(labelDailyWh({ kwh: 1, per: 'day' })).toBe(1000);
  });

  it('entradas no válidas dan 0 en vez de NaN o negativos', () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(toDailyKwh(bad, 'year')).toBe(0);
      expect(fromDailyKwh(bad, 'month')).toBe(0);
      expect(wattsFromDailyWh(bad, 5)).toBe(0);
    }
  });
});

describe('de kWh a vatios', () => {
  it('un televisor de 146 kWh al año, 5 h al día: 400 Wh al día y 80 W', () => {
    expect(labelDailyWh({ kwh: 146, per: 'year' })).toBeCloseTo(400, 6);
    expect(wattsFromLabel({ kwh: 146, per: 'year' }, 5)).toBeCloseTo(80, 6);
  });

  it('con 8 horas de uso son 50 W: más horas, menos vatios para la misma energía', () => {
    expect(wattsFromLabel({ kwh: 146, per: 'year' }, 8)).toBeCloseTo(50, 6);
    expect(wattsFromLabel({ kwh: 146, per: 'year' }, 8)).toBeLessThan(wattsFromLabel({ kwh: 146, per: 'year' }, 5));
  });

  it('el ciclo de trabajo sube la potencia mientras funciona (nevera)', () => {
    const fridge = wattsFromLabel({ kwh: 300, per: 'year' }, 24, 0.35);
    expect(fridge).toBeCloseTo((300 * 1000) / 365 / (24 * 0.35), 6);
    expect(fridge).toBeGreaterThan(wattsFromLabel({ kwh: 300, per: 'year' }, 24, 1));
  });

  it('sin horas de uso no se puede deducir la potencia: 0', () => {
    expect(wattsFromLabel({ kwh: 146, per: 'year' }, 0)).toBe(0);
    expect(wattsFromDailyWh(400, 5, 0)).toBe(0);
  });

  it('wattsFromDailyWh y dailyWhFromWatts son inversas', () => {
    expect(dailyWhFromWatts(wattsFromDailyWh(400, 5, 0.5), 5, 0.5)).toBeCloseTo(400, 9);
    expect(dailyWhFromWatts(100, 5)).toBe(500);
  });

  it('las horas por encima de 24 se limitan a 24', () => {
    expect(wattsFromDailyWh(2400, 30)).toBe(100);
  });
});

describe('modelos de utilización reales', () => {
  it('cuatro bombillas LED representan 0,126 kWh/día', () => {
    const four = appliance({ quantity: 4, usage: { kind: 'time-window', startHour: 19.5, endHour: 23 } , powerW: 9, hoursPerDay: 3.5, dutyCycle: 1, schedule: 'custom', startHour: 19.5 });
    expect(usageDailyKwh(four)).toBeCloseTo(0.126, 9);
  });

  it('dos usos de 0,25 kWh equivalen a 0,50 kWh/día', () => {
    const rice = appliance({ usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.25, durationMinutes: 21.4, powerW: 700 } });
    expect(usageDailyKwh(rice)).toBeCloseTo(0.5, 9);
  });

  it('ventana nocturna atravesando medianoche tiene 8 horas', () => {
    const fan = appliance({ quantity: 1, powerW: 60, usage: { kind: 'time-window', startHour: 22, endHour: 6 }, dutyCycle: 1 });
    expect(usageDailyKwh(fan)).toBeCloseTo(0.48, 9);
  });

  it('tres lavados de 0,6 kWh producen 0,2571 kWh/día de promedio', () => {
    const washer = appliance({ usage: { kind: 'weekly-cycle', cyclesPerWeek: 3, energyPerCycleKwh: 0.6, durationMinutes: 60, powerW: 2100 } });
    expect(usageDailyKwh(washer)).toBeCloseTo(0.257142857, 6);
  });

  it('router continuo consume 0,24 kWh/día y hervidor 0,12 kWh/día', () => {
    const router = appliance({ quantity: 1, powerW: 10, usage: { kind: 'continuous', dailyKwh: 0.24 } });
    const kettle = appliance({ usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.06, durationMinutes: 5, powerW: 1500 } });
    expect(usageDailyKwh(router)).toBeCloseTo(0.24, 9);
    expect(usageDailyKwh(kettle)).toBeCloseTo(0.12, 9);
  });

  it('una nevera continua declara 1,2 kWh/día sin 150 W durante 24 h', () => {
    const fridge = appliance({ powerW: 150, usage: { kind: 'continuous', dailyKwh: 1.2 }, dutyCycle: 1.2 * 1000 / (150 * 24), profile: 'cyclic' });
    expect(usageDailyKwh(fridge)).toBe(1.2);
  });
});

describe('otros datos de etiqueta', () => {
  it('voltios × amperios = vatios', () => {
    expect(wattsFromVoltsAmps(220, 5)).toBe(1100);
    expect(wattsFromVoltsAmps(110, 10)).toBe(1100);
    expect(wattsFromVoltsAmps(220, -1)).toBe(0);
  });

  it('kWh por ciclo × ciclos', () => {
    expect(kwhFromCycles(0.8, 3 * 52)).toBeCloseTo(124.8, 9);
    expect(kwhFromCycles(1.2, 8)).toBeCloseTo(9.6, 9);
    expect(kwhFromCycles(0.8, 0)).toBe(0);
  });

  it('BTU/h ÷ EER: 12.000 BTU/h con EER 10 son 1.200 W y con EER 16, 750 W', () => {
    const ac = appliance({ btuPerHour: 12000, powerIsEstimate: true });
    expect(effectivePowerW({ ...ac, eer: 10 }, params())).toBe(1200);
    expect(effectivePowerW({ ...ac, eer: 16 }, params())).toBe(750);
  });
});
