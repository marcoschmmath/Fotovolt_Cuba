import { describe, expect, it } from 'vitest';
import type { Offer } from '../catalog/offers';
import { buildComparison, computeSizing, requiredPvWatts } from './sizing';
import { analyzeEnergy } from './energy';
import { appliance, battery, grid, inverter, panel, params } from '../../test/fixtures';
import { solarFromParams } from '../core/defaults';
import { estimateConservativePvDailyDcKwhPerWp } from './pv';
import { dailyRechargeKwh } from './battery';
import { simulate } from '../simulator/engine';
import { testedAutonomyHours } from '../simulator/analysis';

function sizingInput(overrides: Partial<Parameters<typeof computeSizing>[0]> = {}) {
  const p = params();
  return {
    appliances: [appliance({ powerW: 600, hoursPerDay: 8, schedule: 'day' }), appliance({ id: 'n', powerW: 300, hoursPerDay: 8, schedule: 'night' })],
    params: p,
    panel: panel(),
    battery: battery(),
    inverters: [inverter()],
    grid: grid({}, p),
    solar: solarFromParams(p),
    ...overrides,
  };
}

describe('motor de dimensionamiento', () => {
  it('dimensiona en el lado DC con la misma producción conservadora que el simulador', () => {
    const p = params({ hsp: 5, safetyFactor: 1.2, systemEfficiency: 0.65 });
    const panelSpec = panel({ noct: 52, tempCoeffPmpp: -0.004 });
    const solar = solarFromParams(p, panelSpec);
    const energy = analyzeEnergy([appliance({ powerW: 1000, hoursPerDay: 5 })], p);
    const etaInverter = p.inverterEfficiency;
    const requiredDcKwh = energy.dayKwh / etaInverter + dailyRechargeKwh(energy, p);
    const yieldKwhPerWp = estimateConservativePvDailyDcKwhPerWp(p, panelSpec, solar);

    expect(requiredPvWatts(energy, p, undefined, panelSpec, solar))
      .toBeCloseTo(requiredDcKwh * p.safetyFactor / yieldKwhPerWp, 6);
  });

  it('no cambia el tamaño FV al variar un factor global legado que ya no forma parte del simulador', () => {
    const p = params({ hsp: 5, safetyFactor: 1.2, systemEfficiency: 0.65 });
    const panelSpec = panel({ noct: 52, tempCoeffPmpp: -0.004 });
    const energy = analyzeEnergy([appliance({ powerW: 1000, hoursPerDay: 5 })], p);
    const first = requiredPvWatts(energy, p, undefined, panelSpec);
    const second = requiredPvWatts(energy, { ...p, systemEfficiency: 0.95 }, undefined, panelSpec);
    expect(second).toBeCloseTo(first, 12);
  });

  it('produce una configuración verificable', () => {
    const sizing = computeSizing(sizingInput());
    expect(sizing.targetBatteryKwh).toBeGreaterThan(0);
    expect(sizing.targetPvW).toBeGreaterThan(0);
    expect(sizing.batteryCount).toBeGreaterThan(0);
    expect(sizing.panelCount).toBeGreaterThan(0);
    expect(sizing.inverter).not.toBeNull();
    expect(sizing.config).not.toBeNull();
    if (sizing.config) {
      const sim = simulate(sizing.config);
      expect(sim.valid).toBe(true);
    }
  });

  it('no suma los arranques de motores que trabajan en horarios separados', () => {
    const pump = appliance({
      id: 'pump',
      name: 'Bomba de agua',
      category: 'Otros',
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
      category: 'Otros',
      powerW: 1200,
      hoursPerDay: 1,
      schedule: 'custom',
      startHour: 10,
      surgeFactor: 3,
      instantaneousPowerSource: 'known',
      usage: { kind: 'time-window', startHour: 10, endHour: 11 },
    });
    const sizing = computeSizing(sizingInput({
      appliances: [pump, washer],
      inverters: [inverter({ ratedW: 5000, surgeW: 5000, surgeSeconds: 0.25 })],
    }));

    expect(sizing.peakW).toBeCloseTo(3600, 6);
    expect(sizing.surgeProfiles.every((profile) =>
      !(profile.surges.some((surge) => surge.id === 'pump') &&
        profile.surges.some((surge) => surge.id === 'washer')),
    )).toBe(true);
  });

  it('devuelve los perfiles temporales vacíos cuando no hay cargas que dimensionar', () => {
    const sizing = computeSizing(sizingInput({ appliances: [] }));
    expect(sizing.peakW).toBe(0);
    expect(sizing.surgeProfiles).toEqual([]);
  });

  it('genera tres opciones derivadas de la necesidad', () => {
    const input = sizingInput();
    const base = computeSizing(input);
    const options = buildComparison(input, base);
    expect(options.map((o) => o.id)).toEqual(['economica', 'equilibrada', 'autonomia']);
    expect(options[2].batteryKwh).toBeGreaterThan(options[1].batteryKwh);
    expect(options[1].batteryKwh).toBeGreaterThanOrEqual(options[0].batteryKwh);
    const results = options.map((o) => (o.config ? simulate(o.config).totals.coverage : 0));
    expect(results[2]).toBeGreaterThanOrEqual(results[0]);
    const autonomies = options.map((o) => (o.config ? testedAutonomyHours(o.config) : 0));
    expect(autonomies[2]).toBeGreaterThan(autonomies[0]);
  });

  it('calcula los costes de cada opción desde ofertas independientes y separa USD/CUP', () => {
    const base = sizingInput();
    const [selectedInverter] = base.inverters;
    const offers: Offer[] = [];
    for (const currency of ['USD', 'CUP'] as const) {
      const factor = currency === 'USD' ? 1 : 500;
      offers.push(
        { equipmentId: base.panel.id, seller: 'Vendedor de paneles', price: 100 * factor, currency, date: '2026-12-21', provinces: [] },
        { equipmentId: base.battery.id, seller: 'Vendedor de baterías', price: 250 * factor, currency, date: '2026-12-21', provinces: [] },
        { equipmentId: selectedInverter.id, seller: 'Vendedor de inversores', price: 200 * factor, currency, date: '2026-12-21', provinces: [] },
      );
    }
    const input = sizingInput({ offers });
    const options = buildComparison(input, computeSizing(input));
    expect(options).toHaveLength(3);
    for (const option of options) {
      expect(option.prices?.map(({ currency }) => currency)).toEqual(['USD', 'CUP']);
      expect(option.prices?.[0].amount).toBe(
        option.panelCount * 100 + option.batteryCount * 250 + 200,
      );
      expect(option.prices?.[1].amount).toBe(option.prices![0].amount * 500);
      expect(option.prices?.[0].sellers).toEqual([
        'Vendedor de paneles', 'Vendedor de baterías', 'Vendedor de inversores',
      ]);
    }
  });

  it('marca potencia instantánea desconocida sin inventar un pico a partir de la etiqueta', () => {
    const label = appliance({
      powerW: 0,
      hoursPerDay: 24,
      schedule: 'both',
      consumption: { kwh: 365, per: 'year' },
      instantaneousPowerSource: 'unknown',
      surgeFactor: 3,
    });
    const sizing = computeSizing(sizingInput({ appliances: [label] }));

    expect(sizing.energy.dailyKwh).toBeCloseTo(1, 6);
    expect(sizing.energy.peaks).toHaveLength(0);
    expect(sizing.diagnostics).toContainEqual(expect.objectContaining({ code: 'UNKNOWN_INSTANT_POWER' }));
  });

  it('usa una potencia instantánea conocida en el arranque, no la derivada de kWh', () => {
    const label = appliance({
      powerW: 1200,
      hoursPerDay: 24,
      consumption: { kwh: 365, per: 'year' },
      instantaneousPowerSource: 'known',
      surgeFactor: 3,
    });
    const sizing = computeSizing(sizingInput({ appliances: [label] }));

    expect(sizing.energy.peaks[0].runningW).toBe(1200);
    expect(sizing.energy.peaks[0].surgeW).toBe(3600);
    expect(sizing.diagnostics.some((d) => d.code === 'UNKNOWN_INSTANT_POWER')).toBe(false);
  });

  it('no propone capacidades fijas: cambian con el consumo', () => {
    const small = computeSizing(sizingInput());
    const big = computeSizing(
      sizingInput({
        appliances: [appliance({ powerW: 3000, hoursPerDay: 10, schedule: 'night' })],
      }),
    );
    expect(big.targetBatteryKwh).toBeGreaterThan(small.targetBatteryKwh);
    expect(big.targetPvW).toBeGreaterThan(small.targetPvW);
  });
});
