import { describe, expect, it } from 'vitest';
import { dailyKwhPerUnit, niceKwh, startLabelInput, startPowerInput } from './applianceInput';
import { effectivePowerW } from './energy';
import { appliance, params } from '../../test/fixtures';

/** Pasar de «potencia» a «consumo de etiqueta» y volver no cambia la energía del equipo. */
describe('niceKwh', () => {
  it('redondea para que se lea bien', () => {
    expect(niceKwh(299.6)).toBe(300);
    expect(niceKwh(45.67)).toBe(45.7);
    expect(niceKwh(3.14159)).toBe(3.14);
  });
  it('nunca devuelve 0 ni valores no válidos', () => {
    expect(niceKwh(0)).toBeGreaterThan(0);
    expect(niceKwh(Number.NaN)).toBeGreaterThan(0);
    expect(niceKwh(0.0001)).toBe(0.01);
  });
});

describe('dailyKwhPerUnit', () => {
  it('con potencia: W × h × ciclo ÷ 1.000', () => {
    expect(dailyKwhPerUnit(appliance({ powerW: 100, hoursPerDay: 5 }), params())).toBeCloseTo(0.5, 9);
    expect(dailyKwhPerUnit(appliance({ powerW: 150, hoursPerDay: 24, dutyCycle: 0.35 }), params())).toBeCloseTo(1.26, 9);
  });
  it('con consumo de etiqueta usa el de la etiqueta', () => {
    expect(dailyKwhPerUnit(appliance({ consumption: { kwh: 365, per: 'year' } }), params())).toBeCloseTo(1, 9);
  });
});

describe('cambio de modo', () => {
  it('a «consumo»: la etiqueta equivale a la energía que ya tenía (100 W × 5 h = 182,5 ≈ 183 kWh al año)', () => {
    const tv = appliance({ powerW: 100, hoursPerDay: 5 });
    const change = startLabelInput(tv, params());
    expect(change.consumption).toEqual({ kwh: 183, per: 'year' });
    expect(dailyKwhPerUnit({ ...tv, ...change }, params())).toBeCloseTo(0.5, 2);
  });

  it('se puede pedir otro periodo', () => {
    const change = startLabelInput(appliance({ powerW: 100, hoursPerDay: 5 }), params(), 'month');
    expect(change.consumption?.per).toBe('month');
    expect(change.consumption?.kwh).toBeCloseTo(15.2, 1);
  });

  it('una nevera con ciclo de trabajo conserva su energía diaria', () => {
    const fridge = appliance({ powerW: 150, hoursPerDay: 24, dutyCycle: 0.35, profile: 'cyclic' });
    const withLabel = { ...fridge, ...startLabelInput(fridge, params()) };
    expect(dailyKwhPerUnit(withLabel, params())).toBeCloseTo(dailyKwhPerUnit(fridge, params()), 2);
    // la etiqueta conserva su energía, pero no demuestra la potencia instantánea
    expect(effectivePowerW(withLabel, params())).toBe(0);
    expect(withLabel.instantaneousPowerSource).toBe('unknown');
  });

  it('una nevera con modelo continuous usa la etiqueta como fuente de 1,2 kWh/día', () => {
    const fridge = appliance({
      powerW: 150,
      usage: { kind: 'continuous', dailyKwh: 1.2 },
      profile: 'cyclic',
      dutyCycle: 0.333,
    });
    const change = startLabelInput(fridge, params(), 'year');
    expect(change.usage).toEqual({ kind: 'continuous', dailyKwh: 1.2 });
    expect(change.consumption).toEqual({ kwh: 438, per: 'year' });
  });

  it('volver a potencia conserva el modelo continuous y declara potencia conocida', () => {
    const fridge = appliance({
      powerW: 150,
      usage: { kind: 'continuous', dailyKwh: 1.2 },
      consumption: { kwh: 438, per: 'year' },
      profile: 'cyclic',
    });
    const change = startPowerInput(fridge, params());
    expect(change.usage).toEqual({ kind: 'continuous', dailyKwh: 1.2 });
    expect(change.consumption).toBeUndefined();
    expect(change.instantaneousPowerSource).toBe('known');
  });

  it('un aire estimado por BTU/h pasa a consumo con su energía estimada', () => {
    const ac = appliance({ powerW: 1200, hoursPerDay: 4, btuPerHour: 12000, eer: 10, powerIsEstimate: true });
    const withLabel = { ...ac, ...startLabelInput(ac, params()) };
    expect(dailyKwhPerUnit(withLabel, params())).toBeCloseTo(4.8, 1);
  });

  it('un equipo sin horas de uso recibe un consumo mínimo válido (>0)', () => {
    const change = startLabelInput(appliance({ hoursPerDay: 0 }), params());
    expect(change.consumption!.kwh).toBeGreaterThan(0);
  });

  it('de vuelta a «potencia»: se escribe la potencia deducida y desaparece la etiqueta', () => {
    const tv = appliance({ powerW: 100, hoursPerDay: 5, consumption: { kwh: 146, per: 'year' } });
    const change = startPowerInput(tv, params());
    expect(change.powerW).toBe(100);
    expect(change.consumption).toBeUndefined();
    expect(change.powerIsEstimate).toBe(false);
    expect(change.instantaneousPowerSource).toBe('known');
    expect(effectivePowerW({ ...tv, ...change }, params())).toBe(100);
  });

  it('ida y vuelta conserva la potencia (con el redondeo de la etiqueta)', () => {
    const tv = appliance({ powerW: 100, hoursPerDay: 5 });
    const there = { ...tv, ...startLabelInput(tv, params()) };
    const back = { ...there, ...startPowerInput(there, params()) };
    expect(back.powerW).toBe(100);
    expect(back.consumption).toBeUndefined();
  });

  it('la potencia nunca baja de 1 W al volver', () => {
    const tiny = appliance({ hoursPerDay: 0, consumption: { kwh: 0.01, per: 'year' } });
    expect(startPowerInput(tiny, params()).powerW).toBeGreaterThanOrEqual(1);
  });
});
