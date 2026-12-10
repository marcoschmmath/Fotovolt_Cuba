import { PERIOD_LABELS, conservativeUsageDailyKwh } from '../domain/calculator/consumption';
import { effectivePowerW } from '../domain/calculator/energy';
import type { Appliance, DesignParams } from '../domain/core/types';
import { fmt, fmtW } from './components';

/** Lo que se declaró del equipo: «300 kWh por año» si usa la etiqueta, o su potencia en W. */
export function loadText(appliance: Appliance, params: DesignParams): string {
  if (appliance.usage) {
    const daily = conservativeUsageDailyKwh(appliance);
    if (appliance.usage.kind === 'time-window') return `${fmtW(appliance.powerW)} · ${appliance.usage.startHour}–${appliance.usage.endHour} h`;
    if (appliance.usage.kind === 'continuous') return `${fmt(daily, 2)} kWh/día · 24 h`;
    if (appliance.usage.kind === 'per-use') return `${fmt(daily, 2)} kWh/día · ${appliance.usage.usesPerDay} uso(s)`;
    return `${fmt(daily, 3)} kWh/día · ${appliance.usage.cyclesPerWeek} ciclos/semana`;
  }
  const label = appliance.consumption;
  if (label && label.kwh > 0) return `${fmt(label.kwh, Number.isInteger(label.kwh) ? 0 : 2)} kWh ${PERIOD_LABELS[label.per]}`;
  return fmtW(effectivePowerW(appliance, params));
}
