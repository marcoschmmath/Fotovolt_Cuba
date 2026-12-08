import { cookingActivities, preferredPrepStartHour, type CookingActivity, type HouseholdProfile } from '../household/types';
import type { Appliance, DesignParams } from '../core/types';
import { eventSegments, hoursBetween } from '../core/time';
import {
  analyzeEnergy,
  buildDailyDemand,
  isWithinWindow,
  maxSimultaneousW,
  peakDesignW,
  stepHours,
} from './energy';
import { resolveCookingEquipment } from './consumption';

/**
 * Qué equipos son demanda ordinaria y cuáles se programan como comidas. Un
 * equipo asociado a una comida no se cuenta dos veces: su energía y su
 * potencia entran con la comida. El simulador y el resumen usan esta función.
 */
export function ordinaryAppliances(appliances: Appliance[], activities: CookingActivity[]): Appliance[] {
  const mealEquipment = new Set(activities.flatMap((activity) => activity.applianceIds));
  return appliances.filter(
    (appliance) => !mealEquipment.has(appliance.id) && !(appliance.cookingMealIds && appliance.cookingMealIds.length > 0),
  );
}

/**
 * Potencia que debe soportar el inversor: electrodomésticos Y cocina.
 *
 * Cada comida se coloca a su hora preferida con la duración y la potencia que
 * resuelven sus equipos (las mismas que usa el simulador). Las comidas que
 * coinciden en el tiempo SÍ se suman entre sí y con los demás equipos que
 * funcionan a la vez. Se cuentan las mismas actividades que programa el
 * simulador: las desactivadas sólo se omiten si hay combustible alternativo.
 */
export interface HouseholdEnergySummary {
  dailyKwh: number;
  nightKwh: number;
  dayKwh: number;
  peakSimultaneousW: number;
}

/** Horas que un evento [start, start+duration] pasa dentro de la noche del hogar. */
function nightHours(startHour: number, durationHours: number, params: DesignParams): number {
  if (params.nightStart === params.nightEnd) return 0;
  const night = eventSegments(params.nightStart, hoursBetween(params.nightStart, params.nightEnd), 0, 24);
  let overlap = 0;
  for (const [from, to] of eventSegments(startHour, durationHours, 0, 24)) {
    for (const [nightFrom, nightTo] of night) overlap += Math.max(0, Math.min(to, nightTo) - Math.max(from, nightFrom));
  }
  return overlap;
}

interface MealEvent {
  startHour: number;
  durationHours: number;
  powerW: number;
  energyKwh: number;
}

/** Las comidas del hogar a su hora preferida, con equipos resueltos. */
function mealEvents(household: Pick<HouseholdProfile, 'appliances' | 'activities' | 'cooking'>, activities: CookingActivity[]): MealEvent[] {
  const hasFuel = household.cooking.fuelKind !== null && household.cooking.fuelConfirmed;
  const events: MealEvent[] = [];
  for (const activity of activities) {
    if ((!activity.enabled && hasFuel) || activity.durationMinutes <= 0) continue;
    const resolved = resolveCookingEquipment(activity, household.appliances, activities);
    events.push({
      startHour: preferredPrepStartHour({ ...activity, durationMinutes: resolved.durationMinutes }),
      durationHours: resolved.durationMinutes / 60,
      powerW: resolved.powerW,
      energyKwh: resolved.energyPerEventKwh,
    });
  }
  return events;
}

export function householdEnergySummary(
  household: Pick<HouseholdProfile, 'appliances' | 'activities' | 'cooking'>,
  params: DesignParams,
): HouseholdEnergySummary {
  const activities = cookingActivities(household);
  const appliances = ordinaryAppliances(household.appliances, activities);
  const demand = buildDailyDemand(appliances, params);
  const energy = analyzeEnergy(appliances, params, demand);
  const events = mealEvents(household, activities);
  let dailyKwh = energy.dailyKwh;
  let nightKwh = energy.nightKwh;
  let dayKwh = energy.dayKwh;

  for (const event of events) {
    dailyKwh += event.energyKwh;
    const nightPart = event.energyKwh * Math.min(1, nightHours(event.startHour, event.durationHours, params) / Math.max(event.durationHours, 1e-6));
    nightKwh += nightPart;
    dayKwh += event.energyKwh - nightPart;
  }

  // Potencia simultánea exacta: equipos que coinciden dentro del intervalo
  // más las comidas que ocurren a la vez, sin sumar lo que no se solapa.
  const dt = stepHours(params);
  let peak = energy.peakSimultaneousW;
  for (const interval of demand) {
    const from = interval.index * dt;
    const mealSpans = events.flatMap((event) =>
      eventSegments(event.startHour, event.durationHours, from, from + dt).map(([lo, hi]) => ({ powerW: event.powerW, from: lo, to: hi })),
    );
    if (mealSpans.length === 0) continue;
    const known = (interval.spans ?? []).filter((span) => span.known);
    peak = Math.max(peak, maxSimultaneousW([...known, ...mealSpans]));
  }

  return { dailyKwh, nightKwh, dayKwh, peakSimultaneousW: peak };
}

export function electricalDemand(
  household: Pick<HouseholdProfile, 'appliances' | 'activities' | 'cooking'>,
  params: DesignParams,
): { continuousW: number; peakW: number } {
  const summary = householdEnergySummary(household, params);
  const activities = cookingActivities(household);
  const appliances = ordinaryAppliances(household.appliances, activities);
  const demand = buildDailyDemand(appliances, params);
  const energy = analyzeEnergy(appliances, params, demand);
  const hasFuel = household.cooking.fuelKind !== null && household.cooking.fuelConfirmed;
  let continuousW = summary.peakSimultaneousW;
  // La comida puede moverse dentro de su ventana de preparación: se suma a la
  // mayor potencia simultánea de los demás equipos en cualquier punto de ella.
  for (const activity of activities) {
    if ((!activity.enabled && hasFuel) || activity.durationMinutes <= 0) continue;
    const { powerW } = resolveCookingEquipment(activity, household.appliances, activities);
    if (powerW <= 0) continue;
    const baseW = demand.reduce(
      (max, interval) =>
        isWithinWindow(interval.hour, activity.windowStartHour, activity.windowEndHour)
          ? Math.max(max, interval.instantaneousW ?? interval.totalW)
          : max,
      0,
    );
    continuousW = Math.max(continuousW, baseW + powerW);
  }
  // Se conserva el arranque del motor más grande, igual que `peakDesignW`.
  const surgeExtraW = peakDesignW(energy) - energy.peakSimultaneousW;
  return { continuousW, peakW: continuousW + surgeExtraW };
}
