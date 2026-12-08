/**
 * Cambio entre «conozco la potencia (W)» y «conozco el consumo de la etiqueta
 * (kWh)» en el perfil de un equipo, sin que la energía diaria cambie al pasar
 * de un modo a otro.
 */
import type { Appliance, ConsumptionPeriod, DesignParams } from '../core/types';
import { dailyWhFromWatts, fromDailyKwh, labelDailyKwh, usageDailyKwh, usageEvent } from './consumption';
import { effectivePowerW } from './energy';

/** Redondeo legible de un consumo: 2 decimales por debajo de 10 kWh, 1 por debajo de 100, entero después. */
export function niceKwh(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0.01;
  const rounded = value >= 100 ? Math.round(value) : value >= 10 ? Math.round(value * 10) / 10 : Math.round(value * 100) / 100;
  return Math.max(0.01, rounded);
}

/** kWh al día de UN equipo, con el modo que tenga (etiqueta o potencia). */
export function dailyKwhPerUnit(appliance: Appliance, params: DesignParams): number {
  const label = labelDailyKwh(appliance);
  if (label > 0) return label;
  if (appliance.usage) return usageDailyKwh(appliance, effectivePowerW(appliance, params)) / Math.max(1, appliance.quantity);
  return dailyWhFromWatts(effectivePowerW(appliance, params), appliance.hoursPerDay, appliance.dutyCycle) / 1000;
}

/** Cambios para pasar a «consumo de la etiqueta» con la energía que el equipo ya tiene. */
export function startLabelInput(appliance: Appliance, params: DesignParams, per: ConsumptionPeriod = 'year'): Partial<Appliance> {
  const dailyKwh = dailyKwhPerUnit(appliance, params);
  const usage = appliance.usage?.kind === 'continuous'
    ? { kind: 'continuous' as const, dailyKwh: appliance.quantity > 0 ? dailyKwh / appliance.quantity : dailyKwh }
    : appliance.usage;
  return {
    consumption: { kwh: niceKwh(fromDailyKwh(dailyKwh, per)), per },
    ...(usage ? { usage } : {}),
    instantaneousPowerSource: 'unknown',
  };
}

/**
 * Energía del consumo de etiqueta ya traducida al modelo de uso, para que al
 * volver a «potencia» no reaparezca la energía anterior. Sólo los modelos que
 * guardan la energía (continuo, por uso, ciclo semanal) la necesitan: en los
 * demás la energía es potencia × horas × ciclo y la potencia es la declarada.
 */
function usageKeepingLabelEnergy(appliance: Appliance): Partial<Appliance> {
  const usage = appliance.usage;
  if (!usage || labelDailyKwh(appliance) <= 0) return {};
  if (usage.kind === 'continuous') return { usage: { ...usage, dailyKwh: labelDailyKwh(appliance) } };
  const event = usageEvent(appliance);
  if (!event) return {};
  if (usage.kind === 'per-use') return { usage: { ...usage, energyPerUseKwh: event.energyKwh } };
  if (usage.kind === 'weekly-cycle') return { usage: { ...usage, energyPerCycleKwh: event.energyKwh } };
  return {};
}

/**
 * Cambios para volver a «potencia»: el usuario declara explícitamente esa
 * potencia. La energía que el modelo de uso guarda es la de la etiqueta actual
 * (aunque se haya editado), nunca el valor anterior a usar la etiqueta.
 */
export function startPowerInput(appliance: Appliance, params: DesignParams): Partial<Appliance> {
  const watts = effectivePowerW(appliance, params) > 0
    ? Math.max(1, Math.round(effectivePowerW(appliance, params)))
    : appliance.powerW > 0
      ? appliance.powerW
      : 0;
  return {
    powerW: watts,
    ...usageKeepingLabelEnergy(appliance),
    consumption: undefined,
    powerIsEstimate: false,
    instantaneousPowerSource: watts > 0 ? 'known' : 'unknown',
  };
}
