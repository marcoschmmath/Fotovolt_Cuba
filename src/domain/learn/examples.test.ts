import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INVERTER_SELECTION,
  INVERTER_LIMIT_W,
  INVERTER_LOADS,
  NOMINAL_VOLTAGES,
  batteryNominalWh,
  batteryUsableAcWh,
  durationHours,
  energyWh,
  exceedsInverter,
  totalLoadW,
} from './examples';
import { APPLIANCE_TEMPLATES } from '../catalog/appliances';

describe('energía de un equipo', () => {
  it('multiplica potencia por horas', () => {
    expect(energyWh(50, 10)).toBe(500);
    expect(energyWh(1000, 0.1)).toBeCloseTo(100, 9);
    expect(energyWh(100, 5)).toBe(500);
  });

  it('no devuelve energía negativa con entradas no válidas', () => {
    expect(energyWh(-100, 5)).toBe(0);
    expect(energyWh(100, -5)).toBe(0);
    expect(energyWh(0, 24)).toBe(0);
  });
});

describe('duración de la batería', () => {
  it('divide la energía disponible entre la potencia', () => {
    expect(durationHours(1, 100)).toBe(10);
    expect(durationHours(1, 100)).toBe(durationHours(2, 200));
    expect(durationHours(1, 50 * 2)).toBe(10);
    expect(durationHours(1, 50 * 4)).toBe(5);
  });

  it('con potencia cero no divide entre cero', () => {
    expect(durationHours(1, 0)).toBe(0);
    expect(Number.isFinite(durationHours(1, -5))).toBe(true);
  });

  it('más potencia, menos horas; más energía, más horas', () => {
    expect(durationHours(1, 200)).toBeLessThan(durationHours(1, 100));
    expect(durationHours(2, 100)).toBeGreaterThan(durationHours(1, 100));
  });
});

describe('amperios-hora y voltaje', () => {
  it('100 Ah no es la misma energía en 12, 24 y 48 V', () => {
    expect(batteryNominalWh(12.8, 100)).toBeCloseTo(1280, 9);
    expect(batteryNominalWh(25.6, 100)).toBeCloseTo(2560, 9);
    expect(batteryNominalWh(51.2, 100)).toBeCloseTo(5120, 9);
    expect(batteryNominalWh(51.2, 100) / batteryNominalWh(12.8, 100)).toBeCloseTo(4, 9);
  });

  it('ofrece los tres voltajes nominales del ejemplo, en orden creciente', () => {
    expect(NOMINAL_VOLTAGES.map((option) => option.value)).toEqual([12.8, 25.6, 51.2]);
  });

  it('la energía útil en AC es el 72 % de la nominal (80 % de descarga × 90 % de inversor)', () => {
    expect(batteryUsableAcWh(51.2, 100)).toBeCloseTo(5120 * 0.72, 6);
    expect(batteryUsableAcWh(51.2, 100)).toBeCloseTo(3686.4, 6);
    expect(batteryUsableAcWh(51.2, 100)).toBeLessThan(batteryNominalWh(51.2, 100));
  });
});

describe('límite del inversor', () => {
  it('el ejemplo parte de un inversor de 5 kW', () => {
    expect(INVERTER_LIMIT_W).toBe(5000);
  });

  it('todas las cargas del ejemplo salen del catálogo de equipos', () => {
    expect(INVERTER_LOADS).toHaveLength(6);
    const expected: Record<string, string> = {
      'Olla Reina': 'Olla Reina / presión eléctrica',
      'Hornilla eléctrica': 'Hornilla eléctrica',
      'Aire acondicionado': 'Aire acondicionado convencional',
      'Calentador de agua': 'Calentador de agua eléctrico',
      Nevera: 'Nevera',
      Ventilador: 'Ventilador',
    };
    for (const load of INVERTER_LOADS) {
      const template = APPLIANCE_TEMPLATES.find((item) => item.name === expected[load.name]);
      expect(template, load.name).toBeDefined();
      expect(load.watts, load.name).toBe(template!.powerW);
    }
  });

  it('los nombres de las cargas no se repiten y la selección inicial existe', () => {
    const names = INVERTER_LOADS.map((load) => load.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of DEFAULT_INVERTER_SELECTION) expect(names).toContain(name);
  });

  it('la selección inicial suma 3,7 kW y cabe en el inversor', () => {
    const total = totalLoadW(INVERTER_LOADS, DEFAULT_INVERTER_SELECTION);
    expect(total).toBe(3700);
    expect(exceedsInverter(total)).toBe(false);
  });

  it('marcar todos los equipos supera el límite: el ejemplo puede mostrar el aviso', () => {
    const all = INVERTER_LOADS.map((load) => load.name);
    expect(totalLoadW(INVERTER_LOADS, all)).toBeGreaterThan(INVERTER_LIMIT_W);
    expect(exceedsInverter(totalLoadW(INVERTER_LOADS, all))).toBe(true);
  });

  it('sin equipos marcados la potencia es cero; ignora nombres desconocidos', () => {
    expect(totalLoadW(INVERTER_LOADS, [])).toBe(0);
    expect(totalLoadW(INVERTER_LOADS, ['No existe'])).toBe(0);
  });

  it('exactamente el límite todavía cabe; un vatio más no', () => {
    expect(exceedsInverter(5000)).toBe(false);
    expect(exceedsInverter(5001)).toBe(true);
  });
});
