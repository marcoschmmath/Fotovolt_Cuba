import { describe, expect, it } from 'vitest';
import { battery, inverter, panel, params } from '../../test/fixtures';
import { createPvDailyYieldEstimator } from '../calculator/pv';
import { pvEnergySizing } from './pvSizing';

describe('suelo energético del campo fotovoltaico', () => {
  it('convierte cargas AC a energía DC y utiliza el rendimiento del simulador', () => {
    const p = params({
      hsp: 1,
      systemEfficiency: 0.65,
      safetyFactor: 1,
      inverterEfficiency: 0.9,
      ambientC: 25,
      tempCoeffPmpp: 0,
      tiltFactor: 1,
      shading: 0,
    });
    const module = battery({
      nominalKwh: 10,
      dischargeEff: 0.9,
      chargeEff: 0.8,
    });
    const inverterSpec = inverter({ efficiency: 0.9, maxPvInputW: 15000 });
    const panelSpec = panel({ powerW: 500, noct: 45, tempCoeffPmpp: 0 });
    const energy = {
      dailyKwh: 5,
      dayKwh: 2,
      nightKwh: 3,
      peakSimultaneousW: 0,
    };
    const yieldModel = createPvDailyYieldEstimator(panelSpec, inverterSpec, p);
    const result = pvEnergySizing(energy, panelSpec, module, inverterSpec, p, yieldModel);
    const dailyLoadDc = 5 / 0.9;
    const recoveryDc = 2 / 0.9 + 3 / (0.9 * 0.9 * 0.8);

    expect(result.dailyLoadPvRequirementKwh).toBeCloseTo(dailyLoadDc, 9);
    expect(result.batteryRecoveryPvRequirementKwh).toBeCloseTo(recoveryDc, 9);
    expect(result.requiredPvDailyKwh).toBeCloseTo(Math.max(dailyLoadDc, recoveryDc), 9);
    expect(result.pvDailyDcKwhPerPanel).toBeCloseTo(yieldModel.dailyDcKwh(1), 12);
    expect(result.minimumPanelsForDailyLoad).toBe(yieldModel.minimumPanelCount(dailyLoadDc, 30));
    expect(result.minimumPanelsForBatteryRecovery).toBe(yieldModel.minimumPanelCount(recoveryDc, 30));
    expect(result.minimumPanelCount).toBe(Math.max(
      result.minimumPanelsForDailyLoad,
      result.minimumPanelsForBatteryRecovery,
    ));
  });

  it('no permite que systemEfficiency vuelva a duplicar pérdidas ya modeladas', () => {
    const energy = {
      dailyKwh: 6,
      dayKwh: 2,
      nightKwh: 4,
      peakSimultaneousW: 0,
    };
    const panelSpec = panel({ powerW: 500, noct: 45, tempCoeffPmpp: -0.0035 });
    const batterySpec = battery({ nominalKwh: 5, dischargeEff: 0.9, chargeEff: 0.9 });
    const inverterSpec = inverter({ efficiency: 0.9, maxPvInputW: 15000 });
    const lowGlobal = params({ hsp: 3.5, systemEfficiency: 0.65, safetyFactor: 1 });
    const highGlobal = { ...lowGlobal, systemEfficiency: 0.95 };

    const low = pvEnergySizing(energy, panelSpec, batterySpec, inverterSpec, lowGlobal);
    const high = pvEnergySizing(energy, panelSpec, batterySpec, inverterSpec, highGlobal);

    expect(high.requiredPvDailyKwh).toBeCloseTo(low.requiredPvDailyKwh, 12);
    expect(high.minimumPanelCount).toBe(low.minimumPanelCount);
    expect(high.pvDailyDcKwhPerPanel).toBeCloseTo(low.pvDailyDcKwhPerPanel, 12);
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
    const small = pvEnergySizing(...args, smallBank, inverter({ efficiency: 0.9, maxPvInputW: 15000 }), p);
    const large = pvEnergySizing(...args, largeBank, inverter({ efficiency: 0.9, maxPvInputW: 15000 }), p);

    expect(large.requiredPvDailyKwh).toBeCloseTo(small.requiredPvDailyKwh, 9);
    expect(large.minimumPanelCount).toBe(small.minimumPanelCount);
  });

  it('no permite un mínimo de paneles finito si falta producción solar o eficiencia', () => {
    const result = pvEnergySizing(
      { dailyKwh: 5, dayKwh: 2, nightKwh: 3, peakSimultaneousW: 0 },
      panel({ powerW: 500 }),
      battery({ dischargeEff: 0.9, chargeEff: 0.9 }),
      inverter({ efficiency: 0.9, maxPvInputW: 15000 }),
      params({ hsp: 0, systemEfficiency: 1, safetyFactor: 1 }),
    );

    expect(result.minimumPanelCount).toBe(Number.POSITIVE_INFINITY);
  });
});
