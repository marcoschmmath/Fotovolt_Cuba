/**
 * Conversión entre los consumos que aparecen en las etiquetas (kWh por año,
 * mes o día) y la potencia que usa el simulador. Funciones puras y sin
 * dependencias: las usan el editor de equipos, el motor y la pantalla «Aprender».
 *
 * Reglas (las mismas que se explican en «Aprender»):
 *  · kWh al día = kWh al año ÷ 365 = kWh al mes ÷ (365 ÷ 12 ≈ 30,4).
 *  · Wh = kWh × 1000.
 *  · W mientras funciona = Wh al día ÷ (horas de uso × fracción de tiempo a plena potencia).
 */
import type { Appliance, ConsumptionPeriod, LabelConsumption } from '../core/types';
import { hoursBetween } from '../core/time';
import type { CookingActivity } from '../household/types';

/** Días de cada periodo. Un mes medio tiene 365 ÷ 12 días. */
export const PERIOD_DAYS: Record<ConsumptionPeriod, number> = {
  day: 1,
  month: 365 / 12,
  year: 365,
};

export const PERIOD_LABELS: Record<ConsumptionPeriod, string> = {
  day: 'por día',
  month: 'por mes',
  year: 'por año',
};

const safe = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0);

/** Margen de diseño para potencia instantánea no confirmada por placa. */
export const UNKNOWN_POWER_SAFETY_FACTOR = 1.25;

/** Margen energético de las plantillas y hábitos estimados (no de una etiqueta). */
export const ESTIMATED_ENERGY_SAFETY_FACTOR = 1.15;

/** kWh al día equivalentes a un consumo de `kwh` por periodo. */
export function toDailyKwh(kwh: number, per: ConsumptionPeriod): number {
  return safe(kwh) / PERIOD_DAYS[per];
}

/** Expresa un consumo diario (kWh/día) en el periodo pedido. */
export function fromDailyKwh(dailyKwh: number, per: ConsumptionPeriod): number {
  return safe(dailyKwh) * PERIOD_DAYS[per];
}

/** Convierte un consumo de un periodo a otro: de kWh/año a kWh/mes, etc. */
export function convertConsumption(kwh: number, from: ConsumptionPeriod, to: ConsumptionPeriod): number {
  return fromDailyKwh(toDailyKwh(kwh, from), to);
}

/** Wh al día por equipo de un consumo de etiqueta. */
export function labelDailyWh(consumption: LabelConsumption): number {
  return toDailyKwh(consumption.kwh, consumption.per) * 1000;
}

/**
 * Potencia (W) mientras el equipo funciona, por equipo, para que su energía
 * diaria sea la de la etiqueta. `dutyCycle` es la fracción del tiempo de uso
 * en que consume a plena potencia (nevera ≈ 0,35; resto, 1).
 * Sin horas de uso no se puede deducir: devuelve 0.
 */
export function wattsFromDailyWh(dailyWh: number, hoursPerDay: number, dutyCycle = 1): number {
  const activeHours = Math.min(24, safe(hoursPerDay)) * Math.min(1, safe(dutyCycle));
  return activeHours > 0 ? safe(dailyWh) / activeHours : 0;
}

/** Potencia deducida de la etiqueta de un equipo (por unidad). */
export function wattsFromLabel(consumption: LabelConsumption, hoursPerDay: number, dutyCycle = 1): number {
  return wattsFromDailyWh(labelDailyWh(consumption), hoursPerDay, dutyCycle);
}

/** Energía diaria (Wh) de un equipo a potencia constante. Inversa de `wattsFromDailyWh`. */
export function dailyWhFromWatts(watts: number, hoursPerDay: number, dutyCycle = 1): number {
  return safe(watts) * Math.min(24, safe(hoursPerDay)) * Math.min(1, safe(dutyCycle));
}

/** Potencia (W) a partir de voltios y amperios de la placa. Con motor, el real es algo menor (factor de potencia). */
export function wattsFromVoltsAmps(volts: number, amps: number): number {
  return safe(volts) * safe(amps);
}

/** kWh por periodo a partir de un consumo por ciclo (lavadora, horno) y de cuántos ciclos se hacen. */
export function kwhFromCycles(kwhPerCycle: number, cyclesPerPeriod: number): number {
  return safe(kwhPerCycle) * safe(cyclesPerPeriod);
}

/** Consumo diario de la etiqueta de UN equipo (kWh), o 0 si el equipo no usa etiqueta. */
export function labelDailyKwh(appliance: Pick<Appliance, 'consumption'>): number {
  return appliance.consumption && appliance.consumption.kwh > 0
    ? toDailyKwh(appliance.consumption.kwh, appliance.consumption.per)
    : 0;
}

/**
 * Un evento de uso de UN equipo: una cocción, un ciclo de lavado, una carga.
 * La energía y la potencia máxima se conservan por separado: la duración nunca
 * baja de energía ÷ potencia, así la potencia media del evento no supera la
 * potencia máxima declarada.
 */
export interface UsageEvent {
  /** Eventos al día; en un ciclo semanal es el valor esperado (ciclos ÷ 7). */
  perDay: number;
  /** Energía de un evento (kWh). */
  energyKwh: number;
  /** Duración del evento (h). */
  durationH: number;
  /** Potencia máxima mientras dura (W). */
  powerW: number;
}

/** Duración declarada ampliada si la energía no cabe a la potencia máxima. */
export function eventDurationH(declaredMinutes: number, powerW: number, energyKwh: number): number {
  const needed = powerW > 0 ? (energyKwh * 1000) / powerW : 0;
  return Math.max(safe(declaredMinutes) / 60, needed);
}

/**
 * Evento de los modelos «por uso» y «ciclo semanal». Con consumo de etiqueta,
 * la energía diaria de la etiqueta manda y se reparte entre los eventos.
 */
export function usageEvent(appliance: Appliance): UsageEvent | null {
  const usage = appliance.usage;
  if (usage?.kind !== 'per-use' && usage?.kind !== 'weekly-cycle') return null;
  const powerW = safe(usage.powerW) || safe(appliance.powerW);
  const label = labelDailyKwh(appliance);
  let perDay: number;
  let energyKwh: number;
  if (usage.kind === 'per-use') {
    perDay = Math.max(1, Math.round(safe(usage.usesPerDay)));
    energyKwh = label > 0 ? label / perDay : safe(usage.energyPerUseKwh);
  } else {
    perDay = safe(usage.cyclesPerWeek) / 7;
    energyKwh = label > 0 ? (perDay > 0 ? label / perDay : 0) : safe(usage.energyPerCycleKwh);
  }
  return { perDay, energyKwh, durationH: eventDurationH(usage.durationMinutes, powerW, energyKwh), powerW };
}

/**
 * Energía diaria normalizada de UN equipo × su cantidad. Una sola precedencia
 * para todos los modelos: si hay consumo de etiqueta, ése es el consumo; si no,
 * el que dice el modelo de uso. `ratedPowerW` sólo importa en la ventana
 * horaria (por defecto, la potencia declarada).
 */
export function usageDailyKwh(appliance: Appliance, ratedPowerW: number = appliance.powerW): number {
  const label = labelDailyKwh(appliance);
  if (label > 0) return label * appliance.quantity;
  const usage = appliance.usage;
  if (!usage) return 0;
  switch (usage.kind) {
    case 'continuous':
      return safe(usage.dailyKwh) * appliance.quantity;
    case 'time-window': {
      const hours = hoursBetween(usage.startHour, usage.endHour);
      return (dailyWhFromWatts(ratedPowerW, hours, appliance.dutyCycle) * appliance.quantity) / 1000;
    }
    case 'per-use':
    case 'weekly-cycle': {
      const event = usageEvent(appliance)!;
      return event.energyKwh * event.perDay * appliance.quantity;
    }
  }
}

/**
 * Energía diaria que debe usar el dimensionamiento conservador. Los modelos
 * estimados reciben +15 %; una lectura de etiqueta se conserva como entrada
 * explícita. Una ventana con W de placa confirmados usa W × horas sin margen
 * energético, porque esa operación ya está determinada por el usuario.
 */
export function conservativeUsageDailyKwh(
  appliance: Appliance,
  ratedPowerW: number = appliance.powerW,
): number {
  const raw = usageDailyKwh(appliance, ratedPowerW);
  if (labelDailyKwh(appliance) > 0) return raw;
  if (appliance.usage?.kind === 'time-window' && appliance.instantaneousPowerSource === 'known') return raw;
  return raw * ESTIMATED_ENERGY_SAFETY_FACTOR;
}

/** Energía conservadora de un evento individual, sin alterar su potencia nominal. */
export function conservativeUsageEventKwh(appliance: Appliance, event: UsageEvent): number {
  return event.energyKwh * (labelDailyKwh(appliance) > 0 ? 1 : ESTIMATED_ENERGY_SAFETY_FACTOR);
}

/** Potencia instantánea adecuada para picos. Los modelos de energía no la inventan. */
export function usageInstantaneousPowerW(appliance: Appliance): number {
  const event = usageEvent(appliance);
  return event ? event.powerW : appliance.powerW;
}

export interface ResolvedCookingEquipment {
  /** Potencia de diseño de la comida: suma de los equipos asociados (W). */
  powerW: number;
  /** true sólo si todas las potencias de placa están confirmadas. */
  powerKnown: boolean;
  /** Energía conservadora de UNA comida (kWh). */
  energyPerEventKwh: number;
  durationMinutes: number;
}

/**
 * Fuente única para traducir los equipos asociados a una comida en demanda
 * eléctrica. `activities` son todas las comidas del hogar: una cocción cuenta
 * como un evento de cada equipo, y un equipo con ciclo semanal o con consumo de
 * etiqueta reparte su energía esperada del día entre las comidas que usa en
 * lugar de repetir un ciclo completo en cada una.
 */
export function resolveCookingEquipment(
  activity: CookingActivity,
  appliances: Appliance[] = [],
  activities: CookingActivity[] = [activity],
): ResolvedCookingEquipment {
  const selected = activity.applianceIds
    .map((id) => appliances.find((appliance) => appliance.id === id))
    .filter((appliance): appliance is Appliance => Boolean(appliance));
  if (selected.length === 0) {
    // La comida genérica es una hipótesis editable, no un dato de placa. Se
    // mantiene la duración, pero elevamos energía (+15 %) y pico (+25 %).
    return {
      powerW: activity.powerW * UNKNOWN_POWER_SAFETY_FACTOR,
      powerKnown: false,
      energyPerEventKwh: (activity.powerW * activity.durationMinutes / 60000) * ESTIMATED_ENERGY_SAFETY_FACTOR,
      durationMinutes: activity.durationMinutes,
    };
  }

  let powerW = 0;
  let energyKwh = 0;
  let durationH = 0;
  let powerKnown = true;
  for (const appliance of selected) {
    const quantity = Math.max(1, appliance.quantity);
    const event = usageEvent(appliance);
    if (event) {
      const meals = Math.max(1, activities.filter((meal) => meal.applianceIds.includes(appliance.id)).length);
      const hasLabelEnergy = labelDailyKwh(appliance) > 0;
      const eventEnergyKwh = conservativeUsageEventKwh(appliance, event);
      const spreadsDailyEnergy = appliance.usage?.kind === 'weekly-cycle' || hasLabelEnergy;
      // Una comida equivale a un uso. Los adicionales conservan su horario
      // propio; sólo el consumo semanal o de etiqueta se reparte entre comidas.
      const perMeal = spreadsDailyEnergy ? (eventEnergyKwh * event.perDay) / meals : eventEnergyKwh;
      const declaredMinutes = appliance.usage && 'durationMinutes' in appliance.usage ? appliance.usage.durationMinutes : 0;
      const source = appliance.instantaneousPowerSource;
      const powerUnverified = event.powerW <= 0 || source !== 'known';
      powerKnown = powerKnown && !powerUnverified;
      const physicalReferenceW = Math.max(
        event.powerW,
        event.durationH > 0 ? (event.energyKwh * 1000) / event.durationH : 0,
      );
      const designPowerW = physicalReferenceW * (powerUnverified ? UNKNOWN_POWER_SAFETY_FACTOR : 1);
      powerW += designPowerW * quantity;
      energyKwh += perMeal * quantity;
      // La duración se deriva de la potencia física de referencia, no de la
      // potencia inflada para dimensionamiento: así el margen no reduce tiempo
      // ni energía del evento.
      durationH = Math.max(durationH, eventDurationH(declaredMinutes, physicalReferenceW, perMeal));
    } else {
      // Un equipo antiguo sin modelo por evento puede tener una etiqueta. Ésta
      // fija la energía diaria y se reparte entre sus comidas asociadas; el
      // formulario genérico no debe borrar ese consumo al entrar en la cocina.
      const dailyLabelKwh = labelDailyKwh(appliance);
      const perMealKwh = dailyLabelKwh > 0 ? dailyLabelKwh / Math.max(1, activities.filter((meal) => meal.applianceIds.includes(appliance.id)).length) : 0;
      const activityHours = Math.max(1 / 60, activity.durationMinutes / 60);
      const source = appliance.instantaneousPowerSource;
      const energyForMealKwh = perMealKwh > 0
        ? perMealKwh
        : ((appliance.powerW * activity.durationMinutes) / 60000) *
          (source === 'known' ? 1 : ESTIMATED_ENERGY_SAFETY_FACTOR);
      const physicalReferenceW = Math.max(appliance.powerW, (energyForMealKwh * 1000) / activityHours);
      const powerUnverified = source !== 'known';
      powerKnown = powerKnown && !powerUnverified;
      const designPowerW = physicalReferenceW * (powerUnverified ? UNKNOWN_POWER_SAFETY_FACTOR : 1);
      powerW += designPowerW * quantity;
      energyKwh += energyForMealKwh * quantity;
      durationH = Math.max(durationH, activityHours, eventDurationH(activity.durationMinutes, physicalReferenceW, energyForMealKwh));
    }
  }
  if (durationH <= 0) durationH = activity.durationMinutes / 60;
  if (energyKwh <= 0 && powerW > 0) energyKwh = (powerW * durationH) / 1000;
  return {
    powerW: Math.max(0, powerW),
    powerKnown,
    energyPerEventKwh: Math.max(0, energyKwh),
    durationMinutes: Math.max(1, durationH * 60),
  };
}
