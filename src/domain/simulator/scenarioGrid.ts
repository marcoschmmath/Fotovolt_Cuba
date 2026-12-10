/**
 * Evaluación de una instalación sobre el conjunto COMPLETO de escenarios.
 *
 * Todas las instalaciones y variantes de comportamiento usan exactamente los
 * mismos 24 escenarios de retorno de red más el apagón total: así las
 * comparaciones son coherentes y ninguna configuración se beneficia de un
 * escenario distinto.
 */

import type { Diagnostic, EnergySystemConfig, SimulationResult } from '../core/types';
import { isWithinWindow } from '../calculator/energy';
import { cookingActivities, type HouseholdProfile } from '../household/types';
import type { SystemConfiguration } from '../system/types';
import { simulate, UNSERVED_EPSILON_KWH, type CookingRuntimeInput } from './engine';
import { batteryPack } from '../calculator/battery';
import {
  BLACKOUT_SCENARIO_ID,
  GRID_RETURN_SCENARIO_COUNT,
  blackoutScenario,
  gridReturnScenarios,
  type GridReturnScenario,
} from './gridScenarios';
import { buildEnergySystemConfig, socFloorByInterval, type BridgeInput } from './bridge';

export type CookingMode = 'usual' | 'flexible';

export const POWER_ESTIMATE_UNVERIFIED = 'POWER_ESTIMATE_UNVERIFIED';
export const GRID_ASSIST_UNVERIFIED = 'GRID_ASSIST_UNVERIFIED';
export const COOKING_WINDOW_EXTENDED = 'COOKING_WINDOW_EXTENDED';
export const SIMULATION_BALANCE_INVALID = 'SIMULATION_BALANCE_INVALID';

export function hasUnservedEnergy(unservedKwh: number): boolean {
  return !(unservedKwh <= UNSERVED_EPSILON_KWH);
}

export function recoversInitialSoc(finalSoc: number, initialSoc: number): boolean {
  return finalSoc >= initialSoc - 1e-9;
}

/** Datos de una entrada a evaluar (hogar + instalación + equipo resuelto). */
export interface EvaluationInput {
  household: HouseholdProfile;
  system: SystemConfiguration;
  panel: EnergySystemConfig['panel'];
  battery: EnergySystemConfig['battery'];
  inverter: EnergySystemConfig['inverter'];
}

export interface ScenarioOutcome {
  scenarioId: string;
  label: string;
  startHour: number;
  isBlackout: boolean;
  /** Cobertura de la demanda eléctrica (0-1). */
  coverage: number;
  unservedKwh: number;
  unservedCriticalKwh: number;
  gridKwh: number;
  pvUsedKwh: number;
  batteryDischargeKwh: number;
  batteryChargeKwh: number;
  curtailedKwh: number;
  finalSoc: number;
  minSoc: number;
  /** Comidas que no se pudieron preparar con electricidad. */
  cookingMealsUnmet: number;
  /** Comidas cubiertas con combustible alternativo. */
  cookingMealsSubstituted: number;
  cookingEnergyAvoidedKwh: number;
  /** Déficit frente a la energía esencial de noche (kWh). */
  nightDeficitKwh: number;
  /** Validez del balance del motor. */
  balanceValid: boolean;
  diagnostics: Diagnostic[];
}

export interface BehaviorOutcome {
  mode: CookingMode;
  scenarios: ScenarioOutcome[];
  blackout: ScenarioOutcome;
  /** Mediana de cobertura sobre las 24 horas de retorno. */
  coverageMedian: number;
  coverageWorst: number;
  coverageBest: number;
  /** Amplitud de la variación entre la mejor y la peor hora de retorno. */
  variation: number;
  unservedKwhWorst: number;
  /** Mediana de la energía importada de la red sobre los 24 casos (kWh). */
  gridKwhMedian: number;
  /** Mediana de la energía PV aprovechada sobre los 24 casos (kWh). */
  pvKwhMedian: number;
  nightDeficitKwhWorst: number;
  cookingMealsUnmetWorst: number;
  /** SOC real de partida: 30 %, o el mínimo físico si el banco exige más. */
  initialSoc: number;
  /** El banco acaba cada escenario normal con al menos el SOC de partida. */
  energySustainable: boolean;
  /** Balance y diagnósticos de los escenarios de retorno; el apagón se informa aparte. */
  balanceValid: boolean;
  diagnostics: Diagnostic[];
}

export interface SystemEvaluation {
  behaviors: Record<CookingMode, BehaviorOutcome>;
  scenarios: GridReturnScenario[];
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function aggregateMedian(values: number[]): number {
  return median(values);
}

function outcomeOf(
  scenario: GridReturnScenario,
  result: SimulationResult,
  nightWindow: { start: number; end: number },
): ScenarioOutcome {
  const { totals } = result;
  // Déficit de noche: energía esencial que quedó sin servir DENTRO de la
  // franja nocturna del hogar. No es un porcentaje arbitrario: es lo que el
  // hogar necesitaba y el sistema no pudo dar.
  const nightDeficitKwh = result.intervals.reduce((sum, interval) => {
    const isNight = isWithinWindow(interval.hour, nightWindow.start, nightWindow.end) && nightWindow.start !== nightWindow.end;
    return sum + (isNight ? interval.unservedByPriorityKwh.critical : 0);
  }, 0);
  return {
    scenarioId: scenario.id,
    label: scenario.label,
    startHour: scenario.startHour,
    isBlackout: scenario.id === BLACKOUT_SCENARIO_ID,
    coverage: totals.coverage,
    unservedKwh: totals.unservedKwh,
    unservedCriticalKwh: totals.unservedByPriorityKwh.critical,
    gridKwh: totals.gridKwh,
    pvUsedKwh: totals.pvUsedKwh,
    batteryDischargeKwh: totals.batteryDischargeKwh,
    batteryChargeKwh: totals.batteryChargeKwh,
    curtailedKwh: totals.curtailedKwh,
    finalSoc: totals.finalSoc,
    minSoc: totals.minSoc,
    cookingMealsUnmet: totals.cookingMealsUnmet,
    cookingMealsSubstituted: totals.cookingMealsSubstituted,
    cookingEnergyAvoidedKwh: totals.cookingEnergyAvoidedKwh,
    nightDeficitKwh,
    balanceValid: result.valid,
    diagnostics: result.valid ? result.diagnostics : [...result.diagnostics, {
      level: 'error',
      code: SIMULATION_BALANCE_INVALID,
      message: 'El balance de energía de la simulación no cuadra; no uses ese resultado para decidir si el equipo es suficiente.',
    }],
  };
}

function aggregate(
  mode: CookingMode,
  scenarios: ScenarioOutcome[],
  blackout: ScenarioOutcome,
  initialSoc: number,
): BehaviorOutcome {
  const coverages = scenarios.map((s) => s.coverage);
  const diagnostics = new Map<string, Diagnostic>();
  for (const scenario of scenarios) {
    for (const diagnostic of scenario.diagnostics) {
      const key = `${diagnostic.code}:${diagnostic.message}`;
      diagnostics.set(key, diagnostic);
    }
  }
  return {
    mode,
    scenarios,
    blackout,
    coverageMedian: aggregateMedian(coverages),
    coverageWorst: Math.min(...coverages),
    coverageBest: Math.max(...coverages),
    variation: Math.max(...coverages) - Math.min(...coverages),
    unservedKwhWorst: Math.max(...scenarios.map((s) => s.unservedKwh)),
    gridKwhMedian: aggregateMedian(scenarios.map((s) => s.gridKwh)),
    pvKwhMedian: aggregateMedian(scenarios.map((s) => s.pvUsedKwh)),
    nightDeficitKwhWorst: Math.max(...scenarios.map((s) => s.nightDeficitKwh), 0),
    cookingMealsUnmetWorst: Math.max(...scenarios.map((s) => s.cookingMealsUnmet), 0),
    initialSoc,
    // Si el SOC final cae por debajo del inicial, el sistema está consumiendo
    // energía heredada y no repetiría indefinidamente el mismo día.
    energySustainable: scenarios.every((s) => s.balanceValid && recoversInitialSoc(s.finalSoc, initialSoc)),
    balanceValid: scenarios.every((s) => s.balanceValid),
    diagnostics: [...diagnostics.values()],
  };
}

/**
 * Evalúa una instalación sobre los 24 escenarios + apagón total, para los dos
 * comportamientos de cocción. Devuelve el conjunto completo (el motor corre
 * 50 veces sobre series de 96 intervalos: sigue siendo análisis instantáneo).
 */
export function evaluateSystem(input: EvaluationInput): SystemEvaluation {
  const { household, system } = input;
  const params = system.params;
  const floor = socFloorByInterval(household, params, input.battery, system.batteryCount, input.inverter);
  const pack = batteryPack(input.battery, system.batteryCount, params);
  const initialSoc = Math.min(1, Math.max(pack.minSoc, 0.30));
  const scenarios = gridReturnScenarios(params);
  const blackout = blackoutScenario(params);
  const cooking: CookingRuntimeInput = {
    activities: cookingActivities(household),
    mode: 'usual',
    substitution: household.cooking.substitution,
    hasFuel: household.cooking.fuelKind !== null && household.cooking.fuelConfirmed,
  };
  const run = (bridge: BridgeInput, mode: 'usual' | 'flexible'): SimulationResult =>
    simulate(buildEnergySystemConfig(bridge), {
      cooking: { ...cooking, mode },
      socFloorByInterval: floor,
      startHour: 8,
      startSoc: initialSoc,
    });

  const evaluateMode = (mode: 'usual' | 'flexible'): BehaviorOutcome => {
    const nightWindow = { start: params.nightStart, end: params.nightEnd };
    const bridge = (gridAvailable: boolean[]): BridgeInput => ({
      household,
      system,
      panel: input.panel,
      battery: input.battery,
      inverter: input.inverter,
      gridAvailable,
    });
    const outcomes = scenarios.map((scenario) => outcomeOf(scenario, run(bridge(scenario.available), mode), nightWindow));
    const blackoutOutcome = outcomeOf(blackout, run(bridge(blackout.available), mode), nightWindow);
    return aggregate(mode, outcomes, blackoutOutcome, initialSoc);
  };

  return {
    behaviors: {
      usual: evaluateMode('usual'),
      flexible: evaluateMode('flexible'),
    },
    scenarios,
  };
}

/** Resumen compacto de una evaluación, para guardar como foto (snapshot). */
export function summarizeEvaluation(evaluation: SystemEvaluation): {
  coverageMedian: number;
  coverageWorst: number;
  coverageBest: number;
  unservedKwhWorst: number;
  blackoutCoverage: number;
  blackoutUnservedKwh: number;
  cookingMealsUnmetWorst: number;
  nightDeficitKwhWorst: number;
  minSocWorst: number;
} {
  const usual = evaluation.behaviors.usual;
  return {
    coverageMedian: usual.coverageMedian,
    coverageWorst: usual.coverageWorst,
    coverageBest: usual.coverageBest,
    unservedKwhWorst: usual.unservedKwhWorst,
    blackoutCoverage: usual.blackout.coverage,
    blackoutUnservedKwh: usual.blackout.unservedKwh,
    cookingMealsUnmetWorst: usual.cookingMealsUnmetWorst,
    nightDeficitKwhWorst: usual.nightDeficitKwhWorst,
    minSocWorst: Math.min(...usual.scenarios.map((s) => s.minSoc), 1),
  };
}

export { GRID_RETURN_SCENARIO_COUNT };