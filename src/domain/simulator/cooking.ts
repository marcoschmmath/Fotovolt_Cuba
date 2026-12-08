/**
 * Planificación de las actividades de cocción.
 *
 * La cocción NO es un electrodoméstico con horario fijo: es una actividad que
 * exige una potencia durante un rato, que puede ocurrir en un instante u otro
 * dentro de una ventana, y que cuando no se puede hacer con electricidad puede
 * hacerse con carbón o gas.
 *
 * Este módulo decide, para cada comida:
 *   1. en qué intervalos se cocina (hora de preparación);
 *   2. si se cocina con electricidad o con el combustible alternativo;
 *   3. cuánta demanda eléctrica extra añade cada intervalo.
 *
 * Lo que NO decide aquí: si la batería aguanta. Eso lo resuelve el motor con
 * sus límites reales y su reserva nocturna, y los fallos se informan desde
 * allí. Este módulo es transparente a propósito: sus criterios son pocos y
 * legibles (red disponible, PV suficiente, equipo capaz), no un optimizador.
 */

import { preferredPrepStartHour, type CookingActivity, type CookingSubstitution } from '../household/types';
import type { Appliance, CookingPlanSummary, CookingPlacement, DesignParams } from '../core/types';
import { resolveCookingEquipment } from '../calculator/consumption';
import { intervalCount } from '../calculator/energy';

export { preferredPrepStartHour };
export type CookingMode = 'usual' | 'flexible';
export type { CookingPlanSummary, CookingPlacement };

export interface CookingPlanInput {
  activities: CookingActivity[];
  appliances?: Appliance[];
  /** Demanda del resto de la vivienda por intervalo (W). */
  baseDemandW: number[];
  /** Producción PV disponible en AC por intervalo (W, a la salida del inversor). */
  pvAvailableAcW: number[];
  gridAvailable: boolean[];
  /** Potencia máxima de salida AC del inversor (W). */
  inverterAcLimitW: number;
  /**
   * Potencia máxima que la batería puede entregar YA EN AC (W): el límite de
   * descarga del lado batería multiplicado por el rendimiento de descarga y del
   * inversor, no el valor DC.
   */
  batteryAcLimitW: number;
  /** Potencia máxima de importación de la vivienda (W). */
  gridImportLimitW: number;
  params: DesignParams;
  mode: CookingMode;
  substitution: CookingSubstitution;
  /** El hogar declara combustible alternativo. */
  hasFuel: boolean;
}

export interface CookingPlanResult extends CookingPlanSummary {
  /** Demanda eléctrica extra por intervalo (W). */
  demandAddW: number[];
}

function intervalsFor(params: DesignParams): number {
  return intervalCount(params);
}

export function planCooking(input: CookingPlanInput): CookingPlanResult {
  const count = intervalsFor(input.params);
  const dtHours = input.params.stepMinutes / 60;
  const stepIntervals = Math.max(1, Math.round(1 / dtHours));
  const demandAddW = new Array<number>(count).fill(0);
  const placements: CookingPlacement[] = [];
  let avoidedDemandKwh = 0;
  let mealsCoveredByFuel = 0;

  for (const declaredActivity of input.activities) {
    const resolved = resolveCookingEquipment(declaredActivity, input.appliances, input.activities);
    const activity: CookingActivity = { ...declaredActivity, powerW: resolved.powerW, durationMinutes: resolved.durationMinutes };
    const energyKwh = resolved.energyPerEventKwh;
    // Sin gas/carbón declarado, las comidas no se pueden borrar de la demanda:
    // se programan eléctricamente y el motor informa si faltan recursos.
    if ((!activity.enabled && input.hasFuel) || activity.powerW <= 0 || activity.durationMinutes <= 0) continue;

    // Duración REAL del proceso. Los intervalos son sólo la rejilla del reloj: se
    // redondean hacia arriba para saber cuáles toca, pero la energía y la
    // potencia máxima no cambian con el paso (un arroz de 21 min a 700 W no se
    // convierte en 15 min a 1.000 W).
    const durationHours = activity.durationMinutes / 60;
    const touched = Math.max(1, Math.ceil(durationHours / dtHours - 1e-9));
    const windowStart = Math.round(activity.windowStartHour / dtHours);
    const windowEnd = Math.min(count - 1, Math.round(activity.windowEndHour / dtHours));
    // Una ventana más corta que el proceso no admite cocinar con electricidad:
    // con combustible alternativo la actividad se descarta en lugar de partirla.
    const windowTooShort = activity.windowEndHour - activity.windowStartHour < durationHours - 1e-9;
    if (windowTooShort && input.hasFuel) continue;
    const preferredStart = Math.round(preferredPrepStartHour(activity) / dtHours);

    const candidates: number[] = [];
    if (!windowTooShort) {
      for (let start = windowStart; start * dtHours + durationHours <= activity.windowEndHour + 1e-9; start += stepIntervals) {
        candidates.push(start);
      }
    }
    // Sin combustible alternativo, la comida no desaparece por una ventana mal
    // configurada: se conserva completa empezando lo más cerca posible del
    // inicio permitido. El sistema asumirá esa demanda eléctrica y el motor
    // informará si no puede.
    if (!candidates.length) candidates.push(Math.min(count - touched, Math.max(0, windowStart)));
    const choose = input.mode === 'usual' ? candidates.reduce((a, b) => (Math.abs(b - preferredStart) < Math.abs(a - preferredStart) ? b : a), candidates[0]) : undefined;

    /**
     * ¿Red o PV cubren solos el proceso en este intervalo? Se mira la potencia
     * que SOBRA después de las demás cargas, incluidas las comidas ya colocadas:
     * que haya red no basta si su límite de importación ya está agotado.
     */
    const coveredAt = (index: number): boolean => {
      const gridW = input.gridAvailable[index] ? input.gridImportLimitW : 0;
      const spare = input.pvAvailableAcW[index] + gridW - input.baseDemandW[index] - demandAddW[index];
      return spare >= activity.powerW * 0.95;
    };

    const batteryCanDoIt =
      input.inverterAcLimitW >= activity.powerW && input.batteryAcLimitW >= activity.powerW;

    const eventCoverage = (start: number): number => {
      let covered = 0;
      for (let k = 0; k < touched; k += 1) {
        if (coveredAt((start + k) % count)) covered += 1;
      }
      return covered / touched;
    };

    const averageW = (energyKwh * 1000) / durationHours;
    /** Cuánta energía tendría que salir de la batería (kWh) con este comienzo. */
    const batteryDrawKwh = (start: number): number => {
      let kwh = 0;
      for (let k = 0; k < touched; k += 1) {
        if (coveredAt((start + k) % count)) continue;
        kwh += averageW * Math.min(dtHours, durationHours - k * dtHours);
      }
      return kwh / 1000;
    };

    let start: number;
    if (choose !== undefined) {
      start = choose;
    } else {
      // Flexible: prefiere red, luego PV, luego el mínimo gasto de batería, y
      // rompe empates acercándose a la hora preferida. Nunca cocina de
      // madrugada (entre las 00:00 y las 05:00) si hay otra opción.
      let best = candidates[0];
      let bestScore = Number.NEGATIVE_INFINITY;
      for (const candidate of candidates) {
        const coverage = eventCoverage(candidate);
        const draw = batteryDrawKwh(candidate);
        const hour = candidate * dtHours;
        const nightPenalty = hour < 5 ? -0.6 : 0;
        const score =
          coverage * 100 +
          -draw * 4 +
          -Math.abs(candidate - preferredStart) * 0.05 +
          nightPenalty;
        if (score > bestScore) {
          bestScore = score;
          best = candidate;
        }
      }
      start = best;
    }

    const coverage = eventCoverage(start);
    const needsBattery = coverage < 0.999;
    const fuelUsed =
      needsBattery &&
      input.hasFuel &&
      (input.substitution === 'fuel-first' || !batteryCanDoIt) &&
      input.substitution !== 'never';

    const placement: CookingPlacement = {
      activityId: activity.id,
      label: activity.label,
      startIndex: start,
      intervals: touched,
      powerW: activity.powerW,
      energyKwh,
      durationHours,
      windowStartIndex: windowStart,
      windowEndIndex: windowEnd,
      coveredByFuel: fuelUsed,
      avoidedDemandKwh: fuelUsed ? energyKwh : 0,
      electricalCoverage: fuelUsed ? 0 : coverage,
    };
    placements.push(placement);

    if (fuelUsed) {
      mealsCoveredByFuel += 1;
      avoidedDemandKwh += energyKwh;
      continue;
    }
    // La energía se reparte por el tiempo real que ocupa en cada intervalo.
    for (let k = 0; k < touched; k += 1) {
      const occupied = Math.min(dtHours, durationHours - k * dtHours);
      demandAddW[(start + k) % count] += averageW * (occupied / dtHours);
    }
  }

  return { placements, demandAddW, avoidedDemandKwh, mealsCoveredByFuel };
}

/** Resumen legible de una actividad para la interfaz. */
export function cookingActivitySummary(activity: CookingActivity): string {
  const hours = activity.durationMinutes / 60;
  return `${activity.label}: ${activity.powerW} W durante ${hours.toFixed(1)} h (estimación declarada, editable)`;
}