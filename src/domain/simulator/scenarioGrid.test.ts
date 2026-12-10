import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequirement } from '../recommender/meets';
import { DEFAULT_COOKING, type HouseholdProfile } from '../household/types';
import { systemParams, type SystemConfiguration } from '../system/types';
import { appliance, battery, inverter, panel } from '../../test/fixtures';
import * as engine from './engine';
import { evaluateSystem, POWER_ESTIMATE_UNVERIFIED, SIMULATION_BALANCE_INVALID } from './scenarioGrid';

const params = systemParams();
const household: HouseholdProfile = {
  id: 'h', name: 'Casa', appliances: [appliance()], activities: [],
  cooking: DEFAULT_COOKING, night: { essentialIds: [] }, voltage: 'both', createdAt: '', updatedAt: '',
};
const kit = { panel: panel(), panelCount: 8, battery: battery(), batteryCount: 2, inverter: inverter() };
const system: SystemConfiguration = {
  id: 'i', name: '', householdProfileId: household.id, panelId: kit.panel.id, panelCount: kit.panelCount,
  batteryId: kit.battery.id, batteryCount: kit.batteryCount, inverterId: kit.inverter.id,
  installationType: 'hybrid', params, origin: 'user', createdAt: '', updatedAt: '',
};

const realSimulate = engine.simulate;
function outcomes(override: (blackout: boolean) => { valid?: boolean; unservedKwh?: number; socLoss?: number; unverified?: boolean }) {
  vi.spyOn(engine, 'simulate').mockImplementation((config, options) => {
    const real = realSimulate(config, options);
    const { valid = true, unservedKwh = 0, socLoss = 0, unverified = false } = override(!config.grid.available.some(Boolean));
    return {
      ...real,
      valid,
      totals: { ...real.totals, unservedKwh, coverage: 1 - unservedKwh / real.totals.demandKwh, finalSoc: options!.startSoc! - socLoss, cookingMealsUnmet: 0 },
      diagnostics: unverified ? [{ level: 'warning', code: POWER_ESTIMATE_UNVERIFIED, message: 'Falta placa' }] : [],
    };
  });
}

afterEach(() => vi.restoreAllMocks());

describe('alcance y verificación de escenarios', () => {
  it('conserva el balance inválido y deduplica la potencia no verificada de los retornos', () => {
    outcomes((blackout) => ({ valid: blackout, unverified: !blackout }));
    const { usual } = evaluateSystem({ household, system, ...kit }).behaviors;
    expect(usual.balanceValid).toBe(false);
    expect(usual.energySustainable).toBe(false);
    expect(usual.diagnostics.map(({ code }) => code)).toEqual([POWER_ESTIMATE_UNVERIFIED, SIMULATION_BALANCE_INVALID]);
    expect(usual.blackout.balanceValid).toBe(true);
    expect(createRequirement(household, params, false).check(kit)).toBe('fails');
  });

  it('no mezcla balance, déficit ni diagnósticos del apagón con el retorno de red', () => {
    outcomes((blackout) => blackout ? { valid: false, unservedKwh: 0.001, unverified: true } : {});
    const { usual } = evaluateSystem({ household, system, ...kit }).behaviors;
    expect(usual).toMatchObject({ balanceValid: true, energySustainable: true, unservedKwhWorst: 0, diagnostics: [] });
    expect(usual.blackout.balanceValid).toBe(false);
    expect(createRequirement(household, params, false).check(kit)).toBe('verified');
    expect(createRequirement(household, params, true).check(kit)).toBe('fails');
  });

  it('exige recarga en los retornos, pero en el apagón sólo exige cubrir un día', () => {
    outcomes((blackout) => ({ socLoss: blackout ? 0.01 : 0 }));
    expect(createRequirement(household, params, true).check(kit)).toBe('verified');
    outcomes((blackout) => ({ socLoss: blackout ? 0 : 0.001 }));
    expect(evaluateSystem({ household, system, ...kit }).behaviors.usual.energySustainable).toBe(false);
    expect(createRequirement(household, params, false).check(kit)).toBe('fails');
  });

  it('un déficit pequeño no cumple, aunque el porcentaje supere el 99,9 %', () => {
    outcomes(() => ({ unservedKwh: 0.00001 }));
    expect(createRequirement(household, params, false).check(kit)).toBe('fails');
  });
});
