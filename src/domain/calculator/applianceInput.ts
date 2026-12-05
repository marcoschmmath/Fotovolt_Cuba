/**
 * Cambio entre «conozco la potencia (W)» y «conozco el consumo de la etiqueta
 * (kWh)» en el perfil de un equipo, sin que la energía diaria cambie al pasar
 * de un modo a otro.
 */
import type { Appliance, ConsumptionPeriod, DesignParams } from '../core/types';
import { dailyWhFromWatts, fromDailyKwh, toDailyKwh } from './consumption';
import { effectivePowerW } from './energy';

/** Redondeo legible de un consumo: 2 decimales por debajo de 10 kWh, 1 por debajo de 100, entero después. */
export function niceKwh(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0.01;
  const rounded = value >= 100 ? Math.round(value) : value >= 10 ? Math.round(value * 10) / 10 : Math.round(value * 100) / 100;
  return Math.max(0.01, rounded);
}

/** kWh al día de UN equipo, con el modo que tenga (etiqueta o potencia). */
export function dailyKwhPerUnit(appliance: Appliance, params: DesignParams): number {
  if (appliance.consumption && appliance.consumption.kwh > 0) return toDailyKwh(appliance.consumption.kwh, appliance.consumption.per);
  return dailyWhFromWatts(effectivePowerW(appliance, params), appliance.hoursPerDay, appliance.dutyCycle) / 1000;
}

/** Cambios para pasar a «consumo de la etiqueta» con la energía que el equipo ya tiene. */
export function startLabelInput(appliance: Appliance, params: DesignParams, per: ConsumptionPeriod = 'year'): Partial<Appliance> {
  return {
    consumption: { kwh: niceKwh(fromDailyKwh(dailyKwhPerUnit(appliance, params), per)), per },
    instantaneousPowerSource: 'unknown',
  };
}

/** Cambios para volver a «potencia»: el usuario declara explícitamente esa potencia. */
export function startPowerInput(appliance: Appliance, params: DesignParams): Partial<Appliance> {
  const watts = effectivePowerW(appliance, params) > 0
    ? Math.max(1, Math.round(effectivePowerW(appliance, params)))
    : appliance.powerW > 0
      ? appliance.powerW
      : 0;
  return {
    powerW: watts,
    consumption: undefined,
    powerIsEstimate: false,
    instantaneousPowerSource: watts > 0 ? 'known' : 'unknown',
  };
}
