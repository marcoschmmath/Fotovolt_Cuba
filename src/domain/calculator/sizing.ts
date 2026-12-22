import type {
  Appliance,
  BatterySpec,
  DesignParams,
  Diagnostic,
  EnergySystemConfig,
  GridModel,
  InverterSpec,
  PanelSpec,
  SolarInputs,
} from '../core/types';
import type { Offer } from '../catalog/offers';
import { kitPrices, type KitPriceOption } from '../recommender/kitPrice';
import { analyzeEnergy, buildDailyDemand, peakPriorityW, type EnergyBreakdown } from './energy';
import { estimatedStartDurationSeconds, maxSimultaneousWithStartSurgesDetails, type StartSurgeProfile } from './loads';
import {
  autonomyHours,
  batteryCountFor,
  batteryPack,
  dailyRechargeKwh,
  requiredBatteryNominalKwh,
} from './battery';
import { checkBalancedArrayConfiguration, createPvDailyYieldEstimator, estimateConservativePvDailyDcKwhPerWp, usablePvLimitW } from './pv';
import { applianceVoltageRequirements, checkInverterCompatibility } from './inverter';
import { solarForPanel, solarFromParams } from '../core/defaults';

export interface SizingInput {
  appliances: Appliance[];
  params: DesignParams;
  panel: PanelSpec;
  battery: BatterySpec;
  inverters: InverterSpec[];
  grid: GridModel;
  solar: SolarInputs;
  /** Ofertas de los equipos disponibles en el ámbito comercial seleccionado. */
  offers?: Offer[];
  /** Modelo preferido por el usuario; se usa si es compatible. */
  preferredInverterId?: string;
}

export interface InverterRejection {
  id: string;
  model: string;
  reasons: string[];
}

export interface SizingResult {
  energy: EnergyBreakdown;
  /** Envolvente temporal de arranques usada para validar amplitud y duración. */
  peakW: number;
  surgeProfiles: StartSurgeProfile[];
  targetBatteryKwh: number;
  batteryCount: number;
  targetPvW: number;
  panelCount: number;
  inverter: InverterSpec | null;
  autonomyH: number;
  diagnostics: Diagnostic[];
  inverterRejections: InverterRejection[];
  config: EnergySystemConfig | null;
}

function note(list: Diagnostic[], level: Diagnostic['level'], code: string, message: string): void {
  list.push({ level, code, message });
}

/**
 * Potencia pico FV requerida a partir de energía DC diaria / rendimiento DC
 * por Wp. La carga diurna se convierte por eta_inversor; la energía nocturna
 * usa la misma cadena de descarga/carga que dailyRechargeKwh().
 */
export function requiredPvWatts(
  energy: EnergyBreakdown,
  params: DesignParams,
  battery?: Pick<BatterySpec, 'dod' | 'dischargeEff' | 'chargeEff'>,
  panel?: PanelSpec,
  solar?: SolarInputs,
): number {
  if (energy.dailyKwh <= 0) return 0;
  const inverterEfficiency = Number.isFinite(params.inverterEfficiency) &&
    params.inverterEfficiency > 0 && params.inverterEfficiency <= 1
    ? params.inverterEfficiency
    : 0.92;
  const energyToGenerateKwh = energy.dayKwh / inverterEfficiency +
    dailyRechargeKwh(energy, params, battery);
  const dailyDcKwhPerWp = estimateConservativePvDailyDcKwhPerWp(
    params,
    panel,
    solar ?? solarFromParams(params, panel),
  );
  if (!(dailyDcKwhPerWp > 0)) return Number.POSITIVE_INFINITY;
  return energyToGenerateKwh * Math.max(0, params.safetyFactor) / dailyDcKwhPerWp;
}

/**
 * Elige inversor y número de placas de forma conjunta: un inversor pequeño
 * puede ser compatible con la carga pero no admitir el array necesario.
 */
export function chooseInverterAndPanels(input: {
  inverters: InverterSpec[];
  panel: PanelSpec;
  battery: BatterySpec;
  params: DesignParams;
  requiredVoltages: readonly (110 | 220)[];
  unassignedVoltageCount?: number;
  continuousW: number;
  peakW: number;
  surgeProfiles?: readonly StartSurgeProfile[];
  targetPvW: number;
  batteryCount?: number;
  preferredInverterId?: string;
  solar?: SolarInputs;
  diagnostics: Diagnostic[];
}): { inverter: InverterSpec | null; panelCount: number } {
  const { inverters, panel, battery, params, requiredVoltages, unassignedVoltageCount, continuousW, peakW, targetPvW, preferredInverterId, solar, diagnostics } = input;
  const batteryCount = Math.max(1, Math.floor(input.batteryCount ?? 1));
  const dailyDcKwhPerWp = estimateConservativePvDailyDcKwhPerWp(params, panel, solar);
  const requiredDcKwh = targetPvW * dailyDcKwhPerWp;

  const candidates = [...inverters].sort((a, b) => {
    if (a.id === preferredInverterId) return -1;
    if (b.id === preferredInverterId) return 1;
    return a.ratedW - b.ratedW;
  });

  for (const inverter of candidates) {
    const maxPvW = usablePvLimitW(inverter, panel, params);
    const maxPanelCount = Math.floor(maxPvW / Math.max(1, panel.powerW));
    const yieldEstimator = createPvDailyYieldEstimator(panel, inverter, params, solar);
    const panelCount = yieldEstimator.minimumPanelCount(requiredDcKwh, maxPanelCount);
    if (!Number.isFinite(panelCount) || panelCount < 1) continue;
    const check = checkInverterCompatibility({
      inverter,
      battery,
      panel,
      panelCount,
      batteryCount,
      continuousW,
      peakW,
      surgeProfiles: input.surgeProfiles,
      requiredVoltages,
      unassignedVoltageCount,
      params,
    });
    if (check.compatible) return { inverter, panelCount };
  }

  note(
    diagnostics,
    'warning',
    'NO_INVERTER',
    'Ningún inversor del catálogo cumple simultáneamente potencia, arranque, batería y entrada PV. Revisa el catálogo o añade un modelo compatible.',
  );
  return { inverter: null, panelCount: Math.ceil(targetPvW / Math.max(1, panel.powerW)) };
}

const REJECTION_EXPLANATIONS: Record<string, string> = {
  AC_OUTPUT_110_MISSING: 'No ofrece salida de 110 V para los equipos que la necesitan.',
  AC_OUTPUT_220_MISSING: 'No ofrece salida de 220 V para los equipos que la necesitan.',
  INV_RATED: 'Su potencia continua es menor de la que piden tus equipos a la vez.',
  INV_SURGE: 'No admite el pico de arranque de tus motores o compresores.',
  INV_SURGE_DURATION: 'El pico supera durante demasiado tiempo la sobrecarga temporal admitida por el inversor.',
  BATT_VOLTAGE: 'La tensión del banco de baterías no coincide con la que admite.',
  INV_DISCHARGE_A: 'No puede entregar la corriente que exigiría ese arranque.',
  BATT_DISCHARGE_W: 'La batería no puede entregar esa potencia.',
  PV_INPUT: 'No admite toda la potencia de paneles calculada.',
  MPPT: 'Los strings de paneles no entran en los límites de tensión o corriente del MPPT.',
};

export function explainInverterRejections(input: {
  inverters: InverterSpec[];
  panel: PanelSpec;
  battery: BatterySpec;
  params: DesignParams;
  requiredVoltages: readonly (110 | 220)[];
  unassignedVoltageCount?: number;
  continuousW: number;
  peakW: number;
  surgeProfiles?: readonly StartSurgeProfile[];
  panelCount: number;
  batteryCount?: number;
}): InverterRejection[] {
  return input.inverters
    .map((inverter) => {
      const check = checkInverterCompatibility({ ...input, inverter });
      const codes = [...new Set(check.diagnostics.filter((d) => d.level === 'error').map((d) => d.code))];
      return {
        id: inverter.id,
        model: `${inverter.brand ? inverter.brand + ' ' : ''}${inverter.model}`.trim(),
        reasons: codes.map((code) => REJECTION_EXPLANATIONS[code] ?? code),
      };
    })
    .filter((item) => item.reasons.length > 0);
}

export function computeSizing(input: SizingInput): SizingResult {
  const demand = buildDailyDemand(input.appliances, input.params);
  const energy = analyzeEnergy(input.appliances, input.params, demand);
  const voltageRequirements = applianceVoltageRequirements(input.appliances);
  const diagnostics: Diagnostic[] = [];
  // Dimensionamos con la envolvente conservadora, incluso si alguna potencia
  // sólo es una referencia estimada. La advertencia UNKNOWN_INSTANT_POWER
  // conserva explícita la falta de verificación de placa.
  const continuousW = energy.peakSimultaneousW;
  const surgeExtraById = new Map(energy.peaks.map((peak) => [peak.applianceId, peak.extraW]));
  const surgeDurationById = new Map(input.appliances.map((item) => [
    item.id,
    estimatedStartDurationSeconds(item),
  ]));
  const profilesByKey = new Map<string, StartSurgeProfile>();
  let peakW = continuousW;
  for (const interval of demand) {
    const details = maxSimultaneousWithStartSurgesDetails(
      interval.spans ?? [],
      surgeExtraById,
      surgeDurationById,
    );
    peakW = Math.max(peakW, details.peakW);
    for (const profile of details.profiles) {
      const key = `${profile.runningW.toFixed(4)}|${profile.surges
        .map((item) => `${item.id}:${item.extraW.toFixed(4)}:${item.durationSeconds}`)
        .sort().join('|')}`;
      profilesByKey.set(key, profile);
    }
  }
  const surgeProfiles = [...profilesByKey.values()];

  const targetBatteryKwh = requiredBatteryNominalKwh(energy, input.params, input.battery);
  const batteryCount = batteryCountFor(targetBatteryKwh, input.battery);
  const targetPvW = requiredPvWatts(energy, input.params, input.battery, input.panel, input.solar);

  const unknownInstantCount = input.appliances.filter((a) =>
    a.quantity > 0 && a.consumption && a.consumption.kwh > 0 &&
    (!a.instantaneousPowerSource || a.instantaneousPowerSource === 'unknown')
  ).length;
  if (unknownInstantCount > 0) {
    note(
      diagnostics,
      'warning',
      'UNKNOWN_INSTANT_POWER',
      'Hay equipos cuya potencia instantánea no está confirmada. Se usa una referencia con margen conservador para dimensionar, pero el pico real y el arranque no pueden verificarse sin la placa.',
    );
  }

  if (energy.dailyKwh <= 0) {
    note(diagnostics, 'warning', 'NO_LOADS', 'Aún no hay equipos con consumo. Añade equipos en el paso 1.');
    // A8/M17: sin consumo no hay nada que dimensionar. Antes se seguía
    // adelante y «Ningún inversor del catálogo cumple…» se mostraba además
    // de NO_LOADS, con `config = null`.
    return {
      energy,
      peakW,
      surgeProfiles,
      targetBatteryKwh: 0,
      batteryCount: 0,
      targetPvW: 0,
      panelCount: 0,
      inverter: null,
      autonomyH: 0,
      diagnostics,
      inverterRejections: [],
      config: null,
    };
  }
  if (batteryCount === 0 && targetBatteryKwh > 0) {
    note(diagnostics, 'error', 'NO_BATTERY', 'La capacidad de batería solicitada no es alcanzable con el modelo elegido.');
  }

  const { inverter, panelCount } = chooseInverterAndPanels({
    ...input,
    ...voltageRequirements,
    continuousW,
    peakW,
    surgeProfiles,
    targetPvW,
    batteryCount,
    diagnostics,
  });

  if (inverter) {
    const check = checkInverterCompatibility({
      inverter,
      battery: input.battery,
      panel: input.panel,
      panelCount,
      batteryCount,
      continuousW,
      peakW,
      surgeProfiles,
      ...voltageRequirements,
      params: input.params,
    });
    diagnostics.push(...check.diagnostics);
    const array = checkBalancedArrayConfiguration(input.panel, inverter, panelCount, input.params);
    const arrayLevel = array.status === 'incompatible' ? 'error' as const : array.status === 'insufficient' ? 'warning' as const : 'info' as const;
    diagnostics.push(...(array.violations.length ? array.violations : array.notes).map((message) => ({
      level: arrayLevel, code: array.status === 'verified' ? 'STRING' : 'STRING_UNVERIFIED', message,
    })));
  }

  if (panelCount * input.panel.powerW < targetPvW) {
    note(
      diagnostics,
      'warning',
      'PV_LIMITED',
      'La potencia PV se ha limitado a lo que admite el inversor disponible. Puede ser necesario otro inversor o más MPPT.',
    );
  }

  const pack = batteryPack(input.battery, batteryCount, input.params);
  // C5: sin carga crítica NO se fuerza un mínimo de 1 W: la autonomía de una
  // batería sin carga que consumir es infinita (o no aplica), no 3496 h.
  const criticalW = peakPriorityW(demand, 'critical');
  const autonomy = autonomyHours(pack, criticalW, input.params);

  const inverterRejections = explainInverterRejections({
    inverters: input.inverters,
    panel: input.panel,
    battery: input.battery,
    params: input.params,
    ...voltageRequirements,
    continuousW,
    peakW,
    surgeProfiles,
    panelCount,
    batteryCount,
  });

  const config: EnergySystemConfig | null = inverter
    ? {
        panel: input.panel,
        panelCount,
        battery: input.battery,
        batteryCount,
        inverter,
        appliances: input.appliances,
        grid: input.grid,
        solar: solarForPanel(input.solar, input.panel),
        params: input.params,
      }
    : null;

  return {
    energy,
    peakW,
    surgeProfiles,
    targetBatteryKwh,
    batteryCount,
    targetPvW,
    panelCount,
    inverter,
    autonomyH: autonomy,
    diagnostics,
    inverterRejections,
    config,
  };
}

export interface ComparedOption {
  id: 'economica' | 'equilibrada' | 'autonomia';
  label: string;
  description: string;
  panelCount: number;
  batteryCount: number;
  batteryKwh: number;
  pvW: number;
  inverter: InverterSpec | null;
  config: EnergySystemConfig | null;
  warnings: string[];
  capacityNote: string;
  /** Totales comerciales separados por moneda; no forman parte de las fichas técnicas. */
  prices?: KitPriceOption[];
}

/**
 * Tres tamaños derivados de la necesidad real del usuario, no capacidades
 * fijas. Cada opción se valida contra el inversor disponible.
 */
export function buildComparison(input: SizingInput, base: SizingResult): ComparedOption[] {
  const variants: Array<{
    id: ComparedOption['id'];
    label: string;
    description: string;
    batteryFactor: number;
    pvFactor: number;
  }> = [
    {
      id: 'economica',
      label: 'Económica',
      description: 'Prioriza el coste inicial. Puede dejar parte del consumo sin cubrir en apagones largos.',
      batteryFactor: 0.65,
      pvFactor: 0.85,
    },
    {
      id: 'equilibrada',
      label: 'Equilibrada',
      description: 'Cubre el consumo crítico nocturno con el margen de diseño configurado.',
      batteryFactor: 1,
      pvFactor: 1,
    },
    {
      id: 'autonomia',
      label: 'Mayor autonomía',
      description: 'Más almacenamiento para apagones prolongados y mayor margen de recarga.',
      batteryFactor: 1.6,
      pvFactor: 1.15,
    },
  ];

  return variants.map((variant) => {
    const warnings: string[] = [];
    const targetBattery = base.targetBatteryKwh * variant.batteryFactor;
    const suggestedModules = targetBattery > 0 ? batteryCountFor(targetBattery, input.battery) : 0;
    // La simulación usa la capacidad objetivo derivada del consumo, no la
    // capacidad de un módulo comercial fijo. Es una estimación, no un modelo.
    const batteryForOption: BatterySpec = {
      ...input.battery,
      nominalKwh: Math.max(0.01, targetBattery),
      capacityAh: input.battery.nominalV > 0 ? (targetBattery * 1000) / input.battery.nominalV : 0,
      isReference: true,
      note: 'Capacidad objetivo calculada a partir del consumo. Selecciona un modelo real equivalente.',
    };
    const targetPv = base.targetPvW * variant.pvFactor;
    const { inverter, panelCount } = chooseInverterAndPanels({
      ...input,
      ...applianceVoltageRequirements(input.appliances),
      battery: batteryForOption,
      continuousW: base.energy.peakSimultaneousW,
      peakW: base.peakW,
      surgeProfiles: base.surgeProfiles,
      targetPvW: targetPv,
      batteryCount: 1,
      diagnostics: [],
    });
    if (inverter && panelCount * input.panel.powerW < targetPv) {
      warnings.push('La entrada PV del inversor limita el número de paneles de esta opción.');
    }
    if (!inverter) warnings.push('No hay un inversor compatible con esta combinación.');
    const capacityNote =
      targetBattery > 0
        ? `Capacidad objetivo ${targetBattery.toFixed(2)} kWh · aprox. ${suggestedModules} módulo(s) de ${input.battery.nominalKwh} kWh.`
        : 'Sin almacenamiento: no hay consumo nocturno declarado.';
    const config: EnergySystemConfig | null = inverter
      ? {
          panel: input.panel,
          panelCount,
          battery: batteryForOption,
          batteryCount: targetBattery > 0 ? 1 : 0,
          inverter,
          appliances: input.appliances,
          grid: input.grid,
          solar: input.solar,
          params: input.params,
        }
      : null;
    const prices = config && inverter
      ? kitPrices({
          panel: input.panel,
          panelCount,
          battery: input.battery,
          batteryCount: suggestedModules,
          inverter,
        }, input.offers ?? [])
      : [];
    return {
      id: variant.id,
      label: variant.label,
      description: variant.description,
      panelCount,
      batteryCount: suggestedModules,
      batteryKwh: targetBattery,
      pvW: panelCount * input.panel.powerW,
      inverter,
      config,
      warnings,
      capacityNote,
      prices,
    };
  });
}
