import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequirement } from '../recommender/meets';
import { DEFAULT_COOKING, type HouseholdProfile } from '../household/types';
import { systemParams, type SystemConfiguration } from '../system/types';
import { appliance, battery, inverter, panel } from '../../test/fixtures';
import * as engine from './engine';
import { createScenarioEvaluator, evaluateSystem, worstReturnScenario, simulateEvaluationScenario, POWER_ESTIMATE_UNVERIFIED, SIMULATION_BALANCE_INVALID } from './scenarioGrid';
import { blackoutScenario, gridReturnScenarios } from './gridScenarios';

const params = systemParams();
const household: HouseholdProfile = {
  id: 'h', name: 'Casa', appliances: [appliance()], activities: [],
  cooking: DEFAULT_COOKING, night: { essentialIds: [] }, createdAt: '', updatedAt: '',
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

  it('no acepta comidas obligatorias sin preparar aunque no aparezca energía no servida', () => {
    vi.spyOn(engine, 'simulate').mockImplementation((config, options) => {
      const real = realSimulate(config, options);
      return {
        ...real,
        totals: { ...real.totals, unservedKwh: 0, cookingMealsUnmet: 1 },
      };
    });
    expect(createRequirement(household, params, false).check(kit)).toBe('fails');
  });

  it('el nivel de apagón exige 24 retornos y el escenario adicional de 24 h sin red', () => {
    outcomes(() => ({ unservedKwh: 0, socLoss: 0 }));
    const requirement = createRequirement(household, params, true);
    expect(requirement.check(kit)).toBe('verified');
    expect(requirement.stats.simulations).toBe(25);
  });

  it('sólo valida un kit después de simular los 24 horarios y reutiliza el veredicto', () => {
    outcomes(() => ({ unservedKwh: 0, socLoss: 0 }));
    const requirement = createRequirement(household, params, false);
    expect(requirement.check(kit)).toBe('verified');
    expect(requirement.stats.simulations).toBe(24);
    expect(gridReturnScenarios(params)).toHaveLength(24);
    expect(requirement.check(kit)).toBe('verified');
    expect(requirement.stats.simulations).toBe(24);
  });

  it('rechaza el kit si falla un solo horario aunque los otros diecisiete pasen', () => {
    const failingWindow = gridReturnScenarios(params)[17].available;
    vi.spyOn(engine, 'simulate').mockImplementation((config, options) => {
      const real = realSimulate(config, options);
      const isFailingWindow = config.grid.available.every((available, index) => available === failingWindow[index]);
      const unservedKwh = isFailingWindow ? 0.01 : 0;
      return {
        ...real,
        valid: true,
        totals: {
          ...real.totals,
          demandKwh: Math.max(real.totals.demandKwh, 1),
          unservedKwh,
          coverage: 1 - unservedKwh / Math.max(real.totals.demandKwh, 1),
          finalSoc: options!.startSoc!,
          cookingMealsUnmet: 0,
        },
        diagnostics: [],
      };
    });
    const requirement = createRequirement(household, params, false);
    expect(requirement.check(kit)).toBe('fails');
    expect(requirement.stats.simulations).toBe(18);
    expect(requirement.check(kit)).toBe('fails');
    expect(requirement.stats.simulations).toBe(18);
  });
});

describe('escenario de resultados', () => {
  const input = { household, system, ...kit };

  it('puede simular 48 horas con batería llena, sin red ni generación solar', () => {
    const spy = vi.spyOn(engine, 'simulate');
    const evaluator = createScenarioEvaluator(input);
    const result = evaluator.simulateDays(blackoutScenario(params), 2, 'usual', {
      withoutSolar: true,
      startSoc: 1,
    });
    const [config, options] = spy.mock.calls[0];

    expect(config.grid.available.every((available) => !available)).toBe(true);
    expect(config.solar.hsp).toBe(0);
    expect(options?.days).toBe(2);
    expect(options?.startSoc).toBe(1);
    expect(result.intervals).toHaveLength(192);
    expect(result.totals.gridKwh).toBe(0);
  });

  it('simula la duración elegida y reproduce el mismo peor horario mostrado', () => {
    const evaluation = evaluateSystem(input, 5);
    expect(evaluation.scenarios.every(({ available }) => available.filter(Boolean).length === 20)).toBe(true);
    const worst = worstReturnScenario(evaluation.behaviors.usual.scenarios)!;
    expect(worst.coverage).toBe(Math.min(...evaluation.behaviors.usual.scenarios.map(({ coverage }) => coverage)));
    const scenario = evaluation.scenarios.find(({ id }) => id === worst.scenarioId)!;
    const detail = simulateEvaluationScenario(input, scenario, 'usual');
    expect(detail.totals.coverage).toBe(worst.coverage);
    expect(detail.totals.finalSoc).toBe(worst.finalSoc);
  });

  it('desempata por energía no servida y carga final de la batería', () => {
    const [first] = evaluateSystem(input).behaviors.usual.scenarios;
    const base = { ...first, coverage: 0.9, unservedKwh: 1, cookingMealsUnmet: 0, finalSoc: 0.4 };
    const lowSoc = { ...base, finalSoc: 0.3 };
    expect(worstReturnScenario([base, lowSoc])).toBe(lowSoc);
    const moreDeficit = { ...base, unservedKwh: 2 };
    expect(worstReturnScenario([base, lowSoc, moreDeficit])).toBe(moreDeficit);
  });

  it('reproduce el apagón con la misma carga inicial y sin importar de la red', () => {
    const evaluation = evaluateSystem(input, 24);
    const { blackout } = evaluation.behaviors.flexible;
    const trace = simulateEvaluationScenario(input, evaluation.blackoutScenario, 'flexible');
    expect(trace.totals.gridKwh).toBe(0);
    expect(trace.totals.coverage).toBe(blackout.coverage);
    expect(trace.totals.finalSoc).toBe(blackout.finalSoc);
    expect(trace.intervals).toHaveLength(96);
    expect(evaluation.scenarios).toHaveLength(1);
  });
});
