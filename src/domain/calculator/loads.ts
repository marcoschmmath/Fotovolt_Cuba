import { cookingActivities, preferredPrepStartHour, type CookingActivity, type HouseholdProfile } from '../household/types';
import type { Appliance, DesignParams } from '../core/types';
import { eventSegments, hoursBetween } from '../core/time';
import {
  analyzeEnergy,
  buildDailyDemand,
  maxSimultaneousW,
  peakDesignW,
  stepHours,
} from './energy';
import { labelDailyKwh, resolveCookingEquipment } from './consumption';

/**
 * Qué equipos son demanda ordinaria y cuáles se programan como comidas. Un
 * equipo asociado a una comida no se cuenta dos veces: su energía y su
 * potencia entran con la comida. El simulador y el resumen usan esta función.
 */
export function ordinaryAppliances(appliances: Appliance[], activities: CookingActivity[]): Appliance[] {
  const mealEquipment = new Set(activities.flatMap((activity) => activity.applianceIds));
  // Sólo una asociación presente en las actividades actuales mueve el equipo
  // a la cocina. Un `cookingMealIds` histórico/obsoleto no puede hacer que la
  // carga desaparezca de la demanda cuando la actividad ya no existe.
  return appliances.flatMap((appliance) => {
    if (!mealEquipment.has(appliance.id)) return [appliance];
    const usage = appliance.usage;
    if (usage?.kind !== 'per-use' || labelDailyKwh(appliance) > 0) return [];
    const linkedUses = activities.filter((activity) => activity.applianceIds.includes(appliance.id)).length;
    const extraUses = usage.usesPerDay - linkedUses;
    return extraUses > 0 ? [{ ...appliance, cookingMealIds: [], usage: { ...usage, usesPerDay: extraUses } }] : [];
  });
}

/**
 * Actividades que realmente pueden generar demanda eléctrica. Con combustible
 * confirmado, las desactivadas no se cocinan eléctricamente y tampoco deben
 * reducir la energía diaria repartida entre las comidas que sí siguen activas.
 * Sin combustible se conservan todas: el motor no puede borrar una comida.
 */
function electricalCookingActivities(
  household: Pick<HouseholdProfile, 'cooking'>,
  activities: CookingActivity[],
): CookingActivity[] {
  const hasFuel = household.cooking.fuelKind !== null && household.cooking.fuelConfirmed;
  return hasFuel && household.cooking.substitution !== 'never'
    ? activities.filter((activity) => activity.enabled) : activities;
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
  const night = params.nightStart === params.nightEnd
    ? []
    : eventSegments(params.nightStart, hoursBetween(params.nightStart, params.nightEnd), 0, 24);
  let overlap = 0;
  for (const [from, to] of eventSegments(startHour, durationHours, 0, 24)) {
    for (const [nightFrom, nightTo] of night) overlap += Math.max(0, Math.min(to, nightTo) - Math.max(from, nightFrom));
  }
  return overlap;
}

/**
 * Energía nocturna conservadora de una serie temporal. Si un intervalo toca
 * la noche, se reserva completo en vez de prorratearlo por el punto medio: el
 * pequeño exceso de frontera es preferible a liberar batería antes de tiempo.
 */
export function conservativeNightEnergyKwh(
  demand: ReturnType<typeof buildDailyDemand>,
  params: DesignParams,
): number {
  if (params.nightStart === params.nightEnd) return 0;
  const dt = stepHours(params);
  const nightDuration = hoursBetween(params.nightStart, params.nightEnd);
  return demand.reduce((sum, interval) => {
    const from = interval.index * dt;
    const to = from + dt;
    const touchesNight = eventSegments(params.nightStart, nightDuration, from, to).length > 0;
    return sum + (touchesNight ? (interval.totalW * dt) / 1000 : 0);
  }, 0);
}

interface MealEvent {
  startHour: number;
  durationHours: number;
  powerW: number;
  energyKwh: number;
}

/** Las comidas del hogar a su hora preferida, con equipos resueltos. */
function mealEvents(household: Pick<HouseholdProfile, 'appliances' | 'activities' | 'cooking'>, activities: CookingActivity[]): MealEvent[] {
  const allocationActivities = electricalCookingActivities(household, activities);
  const events: MealEvent[] = [];
  for (const activity of allocationActivities) {
    if (activity.durationMinutes <= 0) continue;
    const resolved = resolveCookingEquipment(activity, household.appliances, allocationActivities);
    events.push({
      startHour: preferredPrepStartHour({ ...activity, durationMinutes: resolved.durationMinutes }),
      durationHours: resolved.durationMinutes / 60,
      powerW: resolved.powerW,
      energyKwh: resolved.energyPerEventKwh,
    });
  }
  return events;
}

/**
 * Energía nocturna de cocina que debe reservarse en batería. Preferimos una
 * reserva alta: sin combustible, en modo electric-first o never, las comidas
 * pueden acabar consumiendo batería; fuel-first confirmado sólo reserva las
 * actividades marcadas como imprescindibles eléctricamente.
 */
export function nightCookingReserveKwh(
  household: Pick<HouseholdProfile, 'appliances' | 'activities' | 'cooking'>,
  params: DesignParams,
): number {
  const allActivities = cookingActivities(household);
  if (params.nightStart === params.nightEnd) return 0;
  const hasFuel = household.cooking.fuelKind !== null && household.cooking.fuelConfirmed;
  const activities = electricalCookingActivities(household, allActivities);
  const reserveAll = !hasFuel || household.cooking.substitution !== 'fuel-first';
  const night = eventSegments(params.nightStart, hoursBetween(params.nightStart, params.nightEnd), 0, 24);
  let total = 0;
  for (const activity of activities) {
    if (!reserveAll && !activity.essential) continue;
    const resolved = resolveCookingEquipment(activity, household.appliances, activities);
    if (resolved.energyPerEventKwh <= 0 || resolved.durationMinutes <= 0) continue;

    // En modo flexible la comida puede moverse dentro de toda su ventana. Para
    // no reservar menos batería de la necesaria, si cualquier parte de esa
    // ventana toca la noche reservamos el evento completo, no sólo la fracción
    // que cae de noche a la hora preferida. Esto sobre-reserva, nunca libera
    // energía nocturna que una reprogramación podría necesitar.
    const windowHours = hoursBetween(activity.windowStartHour, activity.windowEndHour);
    const dt = stepHours(params);
    const preferred = Math.ceil(preferredPrepStartHour({ ...activity, durationMinutes: resolved.durationMinutes }) / dt - 1e-9) * dt;
    const window = [
      ...eventSegments(activity.windowStartHour, windowHours, 0, 24),
      ...eventSegments(preferred, resolved.durationMinutes / 60, 0, 24),
    ];
    const mayRunAtNight = night.some(([nightFrom, nightTo]) =>
      window.some(([windowFrom, windowTo]) => Math.min(nightTo, windowTo) - Math.max(nightFrom, windowFrom) > 1e-9),
    );
    if (mayRunAtNight) total += resolved.energyPerEventKwh;
  }
  return total;
}

export function householdEnergySummary(
  household: Pick<HouseholdProfile, 'appliances' | 'activities' | 'cooking'>,
  params: DesignParams,
): HouseholdEnergySummary {
  const activities = cookingActivities(household);
  const electricalActivities = electricalCookingActivities(household, activities);
  const appliances = ordinaryAppliances(household.appliances, activities);
  const demand = buildDailyDemand(appliances, params);
  const energy = analyzeEnergy(appliances, params, demand);
  const events = mealEvents(household, electricalActivities);
  let dailyKwh = energy.dailyKwh;
  // No se pierde energía nocturna por un intervalo que cruce exactamente el
  // límite entre día y noche: asignamos el intervalo completo a la reserva.
  let nightKwh = conservativeNightEnergyKwh(demand, params);
  let dayKwh = dailyKwh - nightKwh;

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
    // El pico de diseño incluye los proxies no confirmados de potencia.
    // Se marca su incertidumbre en simulación, pero no se los ignora al dimensionar.
    peak = Math.max(peak, maxSimultaneousW([...(interval.spans ?? []), ...mealSpans]));
  }

  return { dailyKwh, nightKwh, dayKwh, peakSimultaneousW: peak };
}

export function electricalDemand(
  household: Pick<HouseholdProfile, 'appliances' | 'activities' | 'cooking'>,
  params: DesignParams,
): { continuousW: number; peakW: number } {
  const summary = householdEnergySummary(household, params);
  const allActivities = cookingActivities(household);
  const activities = electricalCookingActivities(household, allActivities);
  const appliances = ordinaryAppliances(household.appliances, allActivities);
  const demand = buildDailyDemand(appliances, params);
  // La demanda temporal usa sólo cargas ordinarias, pero el cálculo de picos
  // debe conservar también los factores de arranque de los aparatos asociados
  // a comidas. `analyzeEnergy` recibe todas las plantillas y la demanda común.
  const energy = analyzeEnergy(household.appliances, params, demand);
  // Para dimensionar, no suponemos que dos comidas con ventanas distintas
  // nunca coincidan: podrían desplazarse o solaparse. Sumamos sus envolventes
  // de potencia sobre el pico ordinario. Es deliberadamente más alto que el
  // horario preferido y evita que una instalación quede corta por optimismo.
  const mealDesignW = activities.reduce((sum, activity) => {
    if (activity.durationMinutes <= 0) return sum;
    return sum + Math.max(0, resolveCookingEquipment(activity, household.appliances, activities).powerW);
  }, 0);
  const ordinaryPeakW = energy.peakSimultaneousW;
  const continuousW = Math.max(summary.peakSimultaneousW, ordinaryPeakW + mealDesignW);
  // `peakDesignW` suma los excedentes de arranque de todos los motores, no
  // sólo el mayor: sin información de fase, la coincidencia total es el
  // escenario superior de diseño.
  const surgeExtraW = peakDesignW(energy) - energy.peakSimultaneousW;
  return { continuousW, peakW: continuousW + surgeExtraW };
}
