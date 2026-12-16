import { cookingActivities, preferredPrepStartHour, type CookingActivity, type HouseholdProfile } from '../household/types';
import type { Appliance, DesignParams } from '../core/types';
import { eventSegments, hoursBetween } from '../core/time';
import {
  analyzeEnergy,
  buildDailyDemand,
  maxSimultaneousW,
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
 * Actividades que realmente pueden generar demanda eléctrica. Con una
 * alternativa disponible, las desactivadas no se cocinan eléctricamente y
 * tampoco deben reducir la energía diaria repartida entre las comidas activas.
 * Sin alternativa se conservan todas: el motor no puede borrar una comida.
 */
function electricalCookingActivities(
  household: Pick<HouseholdProfile, 'cooking'>,
  activities: CookingActivity[],
): CookingActivity[] {
  return household.cooking.hasAlternativeFuel && household.cooking.substitution !== 'never'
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
  id: string;
  applianceIds: string[];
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
      id: activity.id,
      applianceIds: [...activity.applianceIds],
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
  const activities = electricalCookingActivities(household, allActivities);
  const reserveAll = !household.cooking.hasAlternativeFuel || household.cooking.substitution !== 'fuel-first';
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

/**
 * Máximo de potencia simultánea más los márgenes de arranque de los motores
 * que sí están activos en ese mismo instante. No suma el arranque de equipos
 * que trabajan en franjas diferentes.
 */
export interface SimultaneousSurgePeakLoad {
  id: string;
  name: string;
  kind: 'appliance' | 'cooking';
  runningW: number;
  surgeExtraW: number;
  surgeW: number;
  startDurationSeconds: number;
}

export interface StartSurgeProfile {
  /** Potencia normal de las cargas que coinciden (W). */
  runningW: number;
  /** Arranques considerados simultáneos, con duración orientativa por equipo. */
  surges: Array<{ id: string; extraW: number; durationSeconds: number }>;
}

export interface SimultaneousSurgePeak {
  peakW: number;
  atHour?: number;
  loads: SimultaneousSurgePeakLoad[];
  profiles: StartSurgeProfile[];
}

/** Estimación interna de duración del arranque; no se pide al usuario. */
export function estimatedStartDurationSeconds(
  appliance: Pick<Appliance, 'name' | 'category' | 'surgeFactor' | 'surgeDurationSeconds'>,
): number {
  const supplied = appliance.surgeDurationSeconds;
  if (typeof supplied === 'number' && Number.isFinite(supplied) && supplied > 0) return supplied;
  if (!(appliance.surgeFactor > 1.01)) return 0;
  const name = appliance.name.toLowerCase();
  const category = appliance.category.toLowerCase();
  if (name.includes('aire acondicionado') && !name.includes('inverter')) return 3;
  if (name.includes('split') || category.includes('climatiz')) return 0.75;
  if (name.includes('bomba') || category.includes('refriger')) return 2;
  if (name.includes('lavadora')) return 1.5;
  if (name.includes('ventilador') || name.includes('fan')) return 0.5;
  if (name.includes('licuadora') || name.includes('blender')) return 0.3;
  return appliance.surgeFactor >= 3 ? 1 : appliance.surgeFactor >= 2 ? 0.5 : 0.25;
}

/**
 * Devuelve el instante de mayor envolvente de diseño. Cada margen de arranque
 * se añade una sola vez por equipo activo, aunque sus tramos estén divididos
 * por los límites de los intervalos de simulación.
 */
export function maxSimultaneousWithStartSurgesDetails(
  spans: ReadonlyArray<{ id: string; name?: string; powerW: number; from: number; to: number; kind?: 'appliance' | 'cooking' }>,
  surgeExtraById: ReadonlyMap<string, number>,
  surgeDurationById: ReadonlyMap<string, number> = new Map(),
): SimultaneousSurgePeak {
  if (spans.length === 0) return { peakW: 0, loads: [], profiles: [] };
  const edges = spans.flatMap((span) => [
    { time: span.from, starts: true, id: span.id, name: span.name ?? span.id, kind: span.kind ?? 'appliance' as const, powerW: span.powerW },
    { time: span.to, starts: false, id: span.id, name: span.name ?? span.id, kind: span.kind ?? 'appliance' as const, powerW: span.powerW },
  ]).sort((a, b) => a.time - b.time || Number(a.starts) - Number(b.starts));

  const active = new Map<string, { count: number; name: string; kind: 'appliance' | 'cooking'; runningW: number }>();
  let peak: SimultaneousSurgePeak = { peakW: 0, loads: [], profiles: [] };
  const profiles = new Map<string, StartSurgeProfile>();
  let index = 0;
  while (index < edges.length) {
    const time = edges[index].time;
    const sameTime: typeof edges = [];
    while (index < edges.length && Math.abs(edges[index].time - time) <= 1e-9) {
      sameTime.push(edges[index]);
      index += 1;
    }

    // Los tramos que terminan dejan de contar antes de añadir los nuevos.
    for (const edge of sameTime.filter((item) => !item.starts)) {
      const current = active.get(edge.id);
      if (!current) continue;
      current.count -= 1;
      current.runningW -= edge.powerW;
      if (current.count <= 0) active.delete(edge.id);
    }
    for (const edge of sameTime.filter((item) => item.starts)) {
      const current = active.get(edge.id);
      if (current) {
        current.count += 1;
        current.runningW += edge.powerW;
      } else {
        active.set(edge.id, {
          count: 1,
          name: edge.name,
          kind: edge.kind,
          runningW: edge.powerW,
        });
      }
    }

    const loads = [...active.entries()].map(([id, item]) => {
      const surgeExtraW = Math.max(0, surgeExtraById.get(id) ?? 0);
      return {
        id,
        name: item.name,
        kind: item.kind,
        runningW: Math.max(0, item.runningW),
        surgeExtraW,
        surgeW: Math.max(0, item.runningW) + surgeExtraW,
        startDurationSeconds: Math.max(0, surgeDurationById.get(id) ?? 0),
      };
    }).filter((item) => item.runningW > 1e-9);
    const runningW = loads.reduce((sum, load) => sum + load.runningW, 0);
    const peakW = loads.reduce((sum, load) => sum + load.runningW + load.surgeExtraW, 0);
    const surges = loads.filter((load) => load.surgeExtraW > 1e-9 && load.startDurationSeconds > 0)
      .map((load) => ({ id: load.id, extraW: load.surgeExtraW, durationSeconds: load.startDurationSeconds }));
    if (surges.length) {
      const key = `${runningW.toFixed(4)}|${surges.map((item) => `${item.id}:${item.extraW.toFixed(4)}:${item.durationSeconds}`).sort().join('|')}`;
      profiles.set(key, { runningW, surges });
    }
    if (peakW > peak.peakW + 1e-6) {
      peak = { peakW, atHour: time, loads, profiles: [] };
    }
  }
  return { ...peak, profiles: [...profiles.values()] };
}

export function maxSimultaneousWithStartSurges(
  spans: ReadonlyArray<{ id: string; name?: string; powerW: number; from: number; to: number }>,
  surgeExtraById: ReadonlyMap<string, number>,
): number {
  return maxSimultaneousWithStartSurgesDetails(spans, surgeExtraById).peakW;
}

export function electricalDemand(
  household: Pick<HouseholdProfile, 'appliances' | 'activities' | 'cooking'>,
  params: DesignParams,
): { continuousW: number; peakW: number; surgeProfiles: StartSurgeProfile[] } {
  const summary = householdEnergySummary(household, params);
  const allActivities = cookingActivities(household);
  const activities = electricalCookingActivities(household, allActivities);
  const appliances = ordinaryAppliances(household.appliances, allActivities);
  const demand = buildDailyDemand(appliances, params);

  // Conserva el margen de arranque de cada equipo, pero sólo lo aplica cuando
  // su carga coincide temporalmente con las demás.
  const energy = analyzeEnergy(household.appliances, params, demand);
  const surgeExtraById = new Map(energy.peaks.map((item) => [item.applianceId, item.extraW]));
  const surgeDurationById = new Map(household.appliances.map((item) => [item.id, estimatedStartDurationSeconds(item)]));
  const events = mealEvents(household, activities);
  const dt = stepHours(params);
  for (const event of events) {
    const linkedIds = [...new Set(event.applianceIds)];
    const linkedSurgeW = linkedIds.reduce((sum, id) => sum + (surgeExtraById.get(id) ?? 0), 0);
    if (linkedSurgeW > 0) {
      surgeExtraById.set('meal-' + event.id, linkedSurgeW);
      surgeDurationById.set('meal-' + event.id, Math.max(0, ...linkedIds.map((id) => surgeDurationById.get(id) ?? 0)));
    }
  }

  let peakW = summary.peakSimultaneousW;
  const surgeProfiles = new Map<string, StartSurgeProfile>();
  for (const interval of demand) {
    const from = interval.index * dt;
    const to = from + dt;
    const mealSpans = events.flatMap((event) =>
      eventSegments(event.startHour, event.durationHours, from, to).map(([lo, hi]) => ({
        id: 'meal-' + event.id,
        powerW: event.powerW,
        from: lo,
        to: hi,
      })),
    );
    const details = maxSimultaneousWithStartSurgesDetails(
      [...(interval.spans ?? []), ...mealSpans], surgeExtraById, surgeDurationById,
    );
    peakW = Math.max(peakW, details.peakW);
    for (const profile of details.profiles) {
      const key = `${profile.runningW.toFixed(4)}|${profile.surges.map((item) => `${item.id}:${item.extraW.toFixed(4)}:${item.durationSeconds}`).sort().join('|')}`;
      surgeProfiles.set(key, profile);
    }
  }

  // Envolvente conservadora: las cargas activas en una franja se prueban como
  // arranques coincidentes, sin suponer ni solicitar desfases reales.
  return { continuousW: summary.peakSimultaneousW, peakW, surgeProfiles: [...surgeProfiles.values()] };
}
