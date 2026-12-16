import { describe, expect, it } from 'vitest';
import { battery, inverter, panel, params } from '../../test/fixtures';
import { pvEnergySizing } from './pvSizing';

describe('suelo energético del campo fotovoltaico', () => {
  it('toma el máximo entre cobertura diaria y recuperación solar del banco', () => {
    const p = params({
      hsp: 1,
      systemEfficiency: 1,
      safetyFactor: 1,
      inverterEfficiency: 0.9,
    });
    const module = battery({
      nominalKwh: 10,
      dischargeEff: 0.9,
      chargeEff: 0.8,
    });
    const inverterSpec = inverter({ efficiency: 0.9 });
    const panelSpec = panel({ powerW: 500 });
    const energy = {
      dailyKwh: 5,
      dayKwh: 2,
      nightKwh: 3,
      peakSimultaneousW: 0,
    };

    const result = pvEnergySizing(energy, panelSpec, module, inverterSpec, p);
    const dailyLoad = 5 / 0.9;
    const recovery = 2 / 0.9 + 3 / (0.9 * 0.9 * 0.8);

    expect(result.dailyLoadPvRequirementKwh).toBeCloseTo(dailyLoad, 9);
    expect(result.batteryRecoveryPvRequirementKwh).toBeCloseTo(recovery, 9);
    expect(result.requiredPvDailyKwh).toBeCloseTo(Math.max(dailyLoad, recovery), 9);
    expect(result.minimumPanelsForDailyLoad).toBe(Math.ceil(dailyLoad / 0.5));
    expect(result.minimumPanelsForBatteryRecovery).toBe(Math.ceil(recovery / 0.5));
    expect(result.minimumPanelCount).toBe(Math.max(
      result.minimumPanelsForDailyLoad,
      result.minimumPanelsForBatteryRecovery,
    ));
  });

  it('no dimensiona la recarga diaria a partir de la capacidad nominal total del banco', () => {
    const p = params({ hsp: 1, systemEfficiency: 1, safetyFactor: 1 });
    const smallBank = battery({ nominalKwh: 5, dischargeEff: 0.9, chargeEff: 0.9 });
    const largeBank = battery({ nominalKwh: 50, dischargeEff: 0.9, chargeEff: 0.9 });
    const energy = {
      dailyKwh: 6,
      dayKwh: 2,
      nightKwh: 4,
      peakSimultaneousW: 0,
    };
    const args = [energy, panel({ powerW: 500 }),] as const;
    const small = pvEnergySizing(...args, smallBank, inverter({ efficiency: 0.9 }), p);
    const large = pvEnergySizing(...args, largeBank, inverter({ efficiency: 0.9 }), p);

    expect(large.requiredPvDailyKwh).toBeCloseTo(small.requiredPvDailyKwh, 9);
    expect(large.minimumPanelCount).toBe(small.minimumPanelCount);
  });

  it('no permite un mínimo de paneles finito si falta rendimiento solar o eficiencia', () => {
    const result = pvEnergySizing(
      { dailyKwh: 5, dayKwh: 2, nightKwh: 3, peakSimultaneousW: 0 },
      panel({ powerW: 500 }),
      battery({ dischargeEff: 0.9, chargeEff: 0.9 }),
      inverter({ efficiency: 0.9 }),
      params({ hsp: 0, systemEfficiency: 1, safetyFactor: 1 }),
    );

    expect(result.minimumPanelCount).toBe(Number.POSITIVE_INFINITY);
  });
});
