import { PERIOD_LABELS } from '../domain/calculator/consumption';
import { effectivePowerW } from '../domain/calculator/energy';
import type { Appliance, DesignParams } from '../domain/core/types';
import { fmt, fmtW } from './components';

/** Lo que se declaró del equipo: «300 kWh por año» si usa la etiqueta, o su potencia en W. */
export function loadText(appliance: Appliance, params: DesignParams): string {
  const label = appliance.consumption;
  if (label && label.kwh > 0) return `${fmt(label.kwh, Number.isInteger(label.kwh) ? 0 : 2)} kWh ${PERIOD_LABELS[label.per]}`;
  return fmtW(effectivePowerW(appliance, params));
}
