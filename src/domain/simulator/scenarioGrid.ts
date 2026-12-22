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
  GRID_RETURN_WINDOW_HOURS,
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
  blackoutScenario: GridReturnScenario;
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

export const EVALUATION_START_HOUR = 8;

function evaluationSetup(input: EvaluationInput) {
  const { household, system, battery, inverter } = input;
  const pack = batteryPack(battery, system.batteryCount, system.params);
  return {
    startHour: EVALUATION_START_HOUR,
    startSoc: Math.min(1, Math.max(0.30, pack.minSoc)),
    socFloorByInterval: socFloorByInterval(household, system.params, battery, system.batteryCount, inverter),
    cooking: {
      activities: cookingActivities(household),
      substitution: household.cooking.substitution,
      hasFuel: household.cooking.hasAlternativeFuel,
    } satisfies Omit<CookingRuntimeInput, 'mode'>,
  };
}

function runScenario(
  input: EvaluationInput,
  scenario: GridReturnScenario,
  mode: CookingMode,
  setup: ReturnType<typeof evaluationSetup>,
  options: { days?: number; withoutSolar?: boolean; startSoc?: number } = {},
): SimulationResult {
  const bridge: BridgeInput = { ...input, gridAvailable: scenario.available };
  const config = buildEnergySystemConfig(bridge);
  const isolatedConfig = options.withoutSolar
    ? { ...config, solar: { ...config.solar, hsp: 0 } }
    : config;
  return simulate(isolatedConfig, {
    ...setup,
    days: options.days,
    startSoc: options.startSoc ?? setup.startSoc,
    cooking: { ...setup.cooking, mode },
  });
}

/**
 * Evaluador compartido por el recomendador y la pantalla de resultados.
 * Centraliza hora/SOC inicial, reserva y política de cocina para que un kit
 * no pueda aprobarse con unas condiciones y reprobarse con otras distintas.
 */
export function createScenarioEvaluator(input: EvaluationInput) {
  const setup = evaluationSetup(input);
  return {
    startHour: setup.startHour,
    initialSoc: setup.startSoc,
    simulate: (scenario: GridReturnScenario, mode: CookingMode = 'usual') =>
      runScenario(input, scenario, mode, setup),
    /** Repite el mismo escenario diario durante varios días consecutivos. */
    simulateDays: (
      scenario: GridReturnScenario,
      days: number,
      mode: CookingMode = 'usual',
      options: { withoutSolar?: boolean; startSoc?: number } = {},
    ) => runScenario(input, scenario, mode, setup, {
      days: Math.max(1, Math.floor(days)),
      withoutSolar: options.withoutSolar,
      startSoc: options.startSoc,
    }),
  };
}

/** Reconstruye la serie con las mismas condiciones que su resumen. */
export function simulateEvaluationScenario(input: EvaluationInput, scenario: GridReturnScenario, mode: CookingMode): SimulationResult {
  return createScenarioEvaluator(input).simulate(scenario, mode);
}

/** Menor cobertura; en empate, más déficit, más comidas sin cubrir y menor carga final. */
export function worstReturnScenario(scenarios: readonly ScenarioOutcome[]): ScenarioOutcome | undefined {
  const compare = (a: ScenarioOutcome, b: ScenarioOutcome) =>
    a.coverage - b.coverage || b.unservedKwh - a.unservedKwh ||
    b.cookingMealsUnmet - a.cookingMealsUnmet || a.finalSoc - b.finalSoc || a.minSoc - b.minSoc;
  return scenarios.reduce<ScenarioOutcome | undefined>((worst, current) =>
    !worst || compare(current, worst) < 0 ? current : worst, undefined);
}

/** Evalúa los horarios de la ventana elegida y, por separado, un día sin red. */
export function evaluateSystem(input: EvaluationInput, gridWindowHours = GRID_RETURN_WINDOW_HOURS): SystemEvaluation {
  const { params } = input.system;
  const scenarios = gridReturnScenarios(params, gridWindowHours);
  const blackout = blackoutScenario(params);
  const evaluator = createScenarioEvaluator(input);
  const nightWindow = { start: params.nightStart, end: params.nightEnd };
  const evaluateMode = (mode: CookingMode) => {
    const summarize = (scenario: GridReturnScenario) => outcomeOf(scenario, evaluator.simulate(scenario, mode), nightWindow);
    return aggregate(mode, scenarios.map(summarize), summarize(blackout), evaluator.initialSoc);
  };
  return { behaviors: { usual: evaluateMode('usual'), flexible: evaluateMode('flexible') }, scenarios, blackoutScenario: blackout };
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