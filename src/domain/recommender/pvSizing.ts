import type { BatterySpec, DesignParams, InverterSpec, PanelSpec } from '../core/types';
import type { HouseholdEnergySummary } from '../calculator/loads';

export interface PvEnergySizing {
  /** Requisito FV para cubrir la energía diaria por la ruta directa (kWh de panel). */
  dailyLoadPvRequirementKwh: number;
  /** Requisito FV para cargas diurnas y reposición de la descarga nocturna (kWh de panel). */
  batteryRecoveryPvRequirementKwh: number;
  /** Máximo de ambos requisitos; no descuenta carga que pueda aportar la red. */
  requiredPvDailyKwh: number;
  /** Rendimiento diario estimado de un panel, después de systemEfficiency. */
  pvDailyKwhPerPanel: number;
  /** Mínimo de paneles por cobertura de energía diaria. */
  minimumPanelsForDailyLoad: number;
  /** Mínimo de paneles para cargas diurnas y reposición del banco. */
  minimumPanelsForBatteryRecovery: number;
  /** Máximo de los dos mínimos energéticos, antes del filtro eléctrico de strings. */
  minimumPanelCount: number;
}

/**
 * HEURÍSTICA DE DIMENSIONAMIENTO FV (aritmética O(1), no simulación temporal):
 * estima el mínimo energético usando HSP y systemEfficiency para una
 * combinación fija de equipos. La búsqueda de strings comprueba después las
 * restricciones eléctricas por MPPT y el simulador temporal conserva el veredicto.
 *
 * No se usa la capacidad nominal del banco como energía a recargar: sólo se
 * repone la energía nocturna de diseño realmente retirada cada día. Tampoco
 * se resta la aportación de red, porque este suelo exige que el campo FV tenga
 * capacidad energética estimada para mantener el ciclo diario por sí mismo.
 */
export function pvEnergySizing(
  energy: HouseholdEnergySummary,
  panel: PanelSpec,
  battery: BatterySpec,
  inverter: InverterSpec,
  params: DesignParams,
): PvEnergySizing {
  const inverterEfficiency = inverter.efficiency > 0
    ? inverter.efficiency
    : params.inverterEfficiency;
  const dischargeEfficiency = battery.dischargeEff > 0
    ? battery.dischargeEff
    : params.batteryDischargeEff;
  const chargeEfficiency = battery.chargeEff > 0
    ? battery.chargeEff
    : params.batteryChargeEff;
  const safetyFactor = Math.max(0, params.safetyFactor);

  const validConversion = inverterEfficiency > 0 && inverterEfficiency <= 1 &&
    dischargeEfficiency > 0 && dischargeEfficiency <= 1 &&
    chargeEfficiency > 0 && chargeEfficiency <= 1;
  // systemEfficiency ya representa el rendimiento global usado por el
  // dimensionamiento PV legado. No volvemos a dividir las cargas diurnas por
  // eta_inversor, porque supondría contar de nuevo parte de esas pérdidas.
  const dailyLoadPvRequirementKwh = validConversion
    ? Math.max(0, energy.dailyKwh) * safetyFactor
    : Number.POSITIVE_INFINITY;
  const nightRechargePvKwh = energy.nightKwh > 0 && validConversion
    ? energy.nightKwh / (dischargeEfficiency * inverterEfficiency * chargeEfficiency)
    : energy.nightKwh > 0
      ? Number.POSITIVE_INFINITY
      : 0;
  const batteryRecoveryPvRequirementKwh = validConversion
    ? (Math.max(0, energy.dayKwh) + nightRechargePvKwh) * safetyFactor
    : Number.POSITIVE_INFINITY;
  const requiredPvDailyKwh = Math.max(
    dailyLoadPvRequirementKwh,
    batteryRecoveryPvRequirementKwh,
  );
  const pvDailyKwhPerPanel = panel.powerW > 0
    ? panel.powerW / 1000 * Math.max(0, params.hsp) * Math.max(0, params.systemEfficiency)
    : 0;
  const panelsFor = (requiredKwh: number) => {
    if (requiredKwh <= 0) return 1;
    if (!(pvDailyKwhPerPanel > 0) || !Number.isFinite(requiredKwh)) return Number.POSITIVE_INFINITY;
    return Math.max(1, Math.ceil(requiredKwh / pvDailyKwhPerPanel - 1e-10));
  };
  const minimumPanelsForDailyLoad = panelsFor(dailyLoadPvRequirementKwh);
  const minimumPanelsForBatteryRecovery = panelsFor(batteryRecoveryPvRequirementKwh);

  return {
    dailyLoadPvRequirementKwh,
    batteryRecoveryPvRequirementKwh,
    requiredPvDailyKwh,
    pvDailyKwhPerPanel,
    minimumPanelsForDailyLoad,
    minimumPanelsForBatteryRecovery,
    minimumPanelCount: Math.max(minimumPanelsForDailyLoad, minimumPanelsForBatteryRecovery),
  };
}
