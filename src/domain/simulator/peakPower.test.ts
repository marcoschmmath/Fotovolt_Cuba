import { describe, expect, it } from 'vitest';
import { simulate } from './engine';
import { appliance, config, grid, inverter, params } from '../../test/fixtures';
import type { Appliance } from '../core/types';

/**
 * El simulador conserva dos magnitudes distintas: la ENERGÍA (kWh) y la POTENCIA
 * que el equipo pide mientras funciona. Que los kWh sean pocos no significa que
 * el inversor aguante el equipo.
 */
const p = params();
const noGrid = () => grid({ available: new Array(96).fill(false) }, p);
const alwaysGrid = (maxPowerW: number) => grid({ available: new Array(96).fill(true), maxPowerW }, p);

const coffee = (over: Partial<Appliance> = {}): Appliance =>
  appliance({
    id: 'cafe', name: 'Cafetera', powerW: 900, priority: 'critical', startHour: 8,
    usage: { kind: 'per-use', usesPerDay: 1, energyPerUseKwh: 0.1, durationMinutes: 6.67, powerW: 900 },
    ...over,
  });

const washer = (over: Partial<Appliance> = {}): Appliance =>
  appliance({
    id: 'wash', name: 'Lavadora', powerW: 2100, priority: 'important', startHour: 10,
    usage: { kind: 'weekly-cycle', cyclesPerWeek: 3, energyPerCycleKwh: 0.6, durationMinutes: 60, powerW: 2100 },
    ...over,
  });

function run(appliances: Appliance[], ratedW: number, gridModel = noGrid()) {
  return simulate(
    config({ params: p, appliances, inverter: inverter({ ratedW }), batteryCount: 4, grid: gridModel }),
    { days: 1, startHour: 0, startSoc: 1 },
  );
}

describe('potencia simultánea en la simulación', () => {
  it('una cafetera de 900 W no se sirve con un inversor de 500 W aunque sólo gaste 0,10 kWh', () => {
    const result = run([coffee()], 500);
    expect(result.totals.unservedKwh).toBeCloseTo(0.1, 2);
    expect(result.totals.coverage).toBeLessThan(1);
    expect(result.intervals.some((interval) => (interval.shedW ?? 0) > 0)).toBe(true);
    expect(result.diagnostics.map((item) => item.code)).toContain('POWER_LIMIT');
  });

  it('la misma cafetera se sirve entera con un inversor de 1.000 W', () => {
    const result = run([coffee()], 1000);
    expect(result.totals.unservedKwh).toBeLessThan(1e-6);
    expect(result.diagnostics.map((item) => item.code)).not.toContain('POWER_LIMIT');
  });

  it('una lavadora de 2.100 W y 3 ciclos/semana no cabe en un inversor de 500 W aunque su media sea 257 W', () => {
    const small = run([washer()], 500);
    expect(small.totals.unservedKwh).toBeCloseTo((0.6 * 3) / 7, 3);
    const large = run([washer()], 3000);
    expect(large.totals.unservedKwh).toBeLessThan(1e-6);
  });

  it('no atender por potencia no inventa ni pierde energía: el balance se conserva', () => {
    const result = run([coffee(), washer()], 500);
    expect(result.valid).toBe(true);
    expect(result.maxBalanceErrorKwh).toBeLessThan(1e-6);
    const t = result.totals;
    expect(t.servedKwh + t.unservedKwh).toBeCloseTo(t.demandKwh, 6);
  });

  it('dos aparatos en momentos distintos del mismo intervalo no se tratan como simultáneos', () => {
    // 08:00–08:06,7 y 08:12–08:18,7: ambos dentro del tramo de 15 min de las 08:00.
    const separate = run([coffee(), coffee({ id: 'cafe2', name: 'Otra cafetera', startHour: 8.2 })], 1000);
    expect(separate.totals.unservedKwh).toBeLessThan(1e-6);
  });

  it('si coinciden en el tiempo, lo que no cabe en el inversor no se atiende', () => {
    // La segunda empieza a las 08:03 y la primera acaba a las 08:06,7: 3,7 min a 1.800 W.
    const together = run([coffee(), coffee({ id: 'cafe2', name: 'Otra cafetera', startHour: 8.05 })], 1000);
    expect(together.totals.unservedKwh).toBeCloseTo((900 * (3.67 / 60)) / 1000, 2);
  });

  it('cuando algo no cabe, se atiende primero lo crítico', () => {
    const result = run([coffee({ priority: 'critical' }), coffee({ id: 'cafe2', name: 'Otra', priority: 'discretionary', startHour: 8 })], 1000);
    expect(result.totals.unservedByPriorityKwh.critical).toBeLessThan(1e-9);
    expect(result.totals.unservedByPriorityKwh.discretionary).toBeCloseTo(0.1, 2);
  });

  it('la red también entrega potencia: con red disponible el mismo caso sí se sirve', () => {
    const result = run([coffee(), coffee({ id: 'cafe2', name: 'Otra cafetera', startHour: 8 })], 500, alwaysGrid(3000));
    expect(result.totals.unservedKwh).toBeLessThan(1e-6);
  });

  it('un evento más pequeño que el inversor no cambia nada respecto a antes', () => {
    const result = run([appliance({ id: 'luz', powerW: 60, hoursPerDay: 5, startHour: 18, schedule: 'custom' })], 5000);
    expect(result.totals.unservedKwh).toBeLessThan(1e-9);
    expect(result.intervals.every((interval) => (interval.shedW ?? 0) === 0)).toBe(true);
  });
});
