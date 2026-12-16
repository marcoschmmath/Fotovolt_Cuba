import type { BatterySpec, DesignParams, InverterSpec, PanelSpec } from '../core/types';
import type { HouseholdEnergySummary } from '../calculator/loads';
import { batteryPack } from '../calculator/battery';
import { createPvDailyYieldEstimator, type PvDailyYieldEstimator } from '../calculator/pv';
import { effectiveInverterEfficiency } from '../simulator/bridge';

export interface PvEnergySizing {
  /** Requisito FV para cubrir la energía diaria por la ruta directa (kWh de panel). */
  dailyLoadPvRequirementKwh: number;
  /** Requisito FV para cargas diurnas y reposición de la descarga nocturna (kWh de panel). */
  batteryRecoveryPvRequirementKwh: number;
  /** Máximo de ambos requisitos; no descuenta carga que pueda aportar la red. */
  requiredPvDailyKwh: number;
  /** Producción DC conservadora de un panel, con el mismo perfil del simulador (kWh/día). */
  pvDailyDcKwhPerPanel: number;
  /** Mínimo de paneles por cobertura de energía diaria. */
  minimumPanelsForDailyLoad: number;
  /** Mínimo de paneles para cargas diurnas y reposición del banco. */
  minimumPanelsForBatteryRecovery: number;
  /** Máximo de los dos mínimos energéticos, antes del filtro eléctrico de strings. */
  minimumPanelCount: number;
}

/**
 * HEURÍSTICA DE DIMENSIONAMIENTO FV, evaluada sobre el mismo modelo temporal
 * de potencia solar que engine.ts. El rendimiento por intervalo se precalcula
 * y reutiliza: no se simulan cargas ni escenarios adicionales.
 *
 * Todas las necesidades se convierten al lado DC de entrada del inversor:
 * - carga AC directa: E_AC / eta_inversor;
 * - reposición de batería: E_noche / (eta_descarga · eta_inversor · eta_carga).
 *
 * systemEfficiency se conserva sólo para compatibilidad con instalaciones
 * antiguas; no vuelve a multiplicar un modelo que ya incluye temperatura,
 * NOCT, inclinación, sombras y eficiencia del inversor.
 */
export function pvEnergySizing(
  energy: HouseholdEnergySummary,
  panel: PanelSpec,
  battery: BatterySpec,
  inverter: InverterSpec,
  params: DesignParams,
  yieldEstimator: PvDailyYieldEstimator = createPvDailyYieldEstimator(panel, inverter, params),
): PvEnergySizing {
  const inverterEfficiency = effectiveInverterEfficiency(inverter, params);
  const pack = batteryPack(battery, 1, params);
  const dischargeEfficiency = pack.dischargeEff;
  const chargeEfficiency = pack.chargeEff;
  const safetyFactor = Math.max(0, params.safetyFactor);

  const validConversion = inverterEfficiency > 0 && inverterEfficiency <= 1 &&
    dischargeEfficiency > 0 && dischargeEfficiency <= 1 &&
    chargeEfficiency > 0 && chargeEfficiency <= 1;
  const dailyLoadPvRequirementKwh = validConversion
    ? Math.max(0, energy.dailyKwh) / inverterEfficiency * safetyFactor
    : Number.POSITIVE_INFINITY;
  const nightRechargePvKwh = energy.nightKwh > 0 && validConversion
    ? energy.nightKwh / (dischargeEfficiency * inverterEfficiency * chargeEfficiency)
    : energy.nightKwh > 0
      ? Number.POSITIVE_INFINITY
      : 0;
  const batteryRecoveryPvRequirementKwh = validConversion
    ? (
        Math.max(0, energy.dayKwh) / inverterEfficiency +
        nightRechargePvKwh
      ) * safetyFactor
    : Number.POSITIVE_INFINITY;
  const requiredPvDailyKwh = Math.max(
    dailyLoadPvRequirementKwh,
    batteryRecoveryPvRequirementKwh,
  );
  const pvDailyDcKwhPerPanel = yieldEstimator.dailyDcKwh(1);
  const maximumPanelCount = panel.powerW > 0 && inverter.maxPvInputW > 0
    ? Math.floor(inverter.maxPvInputW / panel.powerW + 1e-9)
    : 0;
  const panelsFor = (requiredKwh: number) =>
    yieldEstimator.minimumPanelCount(requiredKwh, maximumPanelCount);
  const minimumPanelsForDailyLoad = panelsFor(dailyLoadPvRequirementKwh);
  const minimumPanelsForBatteryRecovery = panelsFor(batteryRecoveryPvRequirementKwh);

  return {
    dailyLoadPvRequirementKwh,
    batteryRecoveryPvRequirementKwh,
    requiredPvDailyKwh,
    pvDailyDcKwhPerPanel,
    minimumPanelsForDailyLoad,
    minimumPanelsForBatteryRecovery,
    minimumPanelCount: Math.max(minimumPanelsForDailyLoad, minimumPanelsForBatteryRecovery),
  };
}
