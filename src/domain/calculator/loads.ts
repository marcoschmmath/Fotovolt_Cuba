import { cookingActivities, type HouseholdProfile } from '../household/types';
import type { DesignParams } from '../core/types';
import { analyzeEnergy, buildDailyDemand, isWithinWindow, peakDesignW } from './energy';

/**
 * Potencia que debe soportar el inversor: electrodomésticos Y cocina.
 *
 * Cada comida se suma a la mayor demanda de los demás equipos DENTRO de su
 * ventana de preparación (no a la punta de todo el día, que sería conservador
 * en exceso). Las comidas no se suman entre sí. Se cuentan las mismas
 * actividades que programa el simulador: las desactivadas sólo se omiten si
 * hay combustible alternativo.
 */
export function electricalDemand(
  household: Pick<HouseholdProfile, 'appliances' | 'activities' | 'cooking'>,
  params: DesignParams,
): { continuousW: number; peakW: number } {
  const demand = buildDailyDemand(household.appliances, params);
  const energy = analyzeEnergy(household.appliances, params, demand);
  const hasFuel = household.cooking.fuelKind !== null && household.cooking.fuelConfirmed;
  let continuousW = energy.peakSimultaneousW;
  for (const activity of cookingActivities(household)) {
    if ((!activity.enabled && hasFuel) || activity.powerW <= 0 || activity.durationMinutes <= 0) continue;
    const baseW = demand.reduce(
      (max, interval) =>
        isWithinWindow(interval.hour, activity.windowStartHour, activity.windowEndHour) ? Math.max(max, interval.totalW) : max,
      0,
    );
    continuousW = Math.max(continuousW, baseW + activity.powerW);
  }
  // Se conserva el arranque del motor más grande, igual que `peakDesignW`.
  const surgeExtraW = peakDesignW(energy) - energy.peakSimultaneousW;
  return { continuousW, peakW: continuousW + surgeExtraW };
}
