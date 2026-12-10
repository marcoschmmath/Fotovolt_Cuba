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
 * Este módulo comprueba la potencia instantánea que pueden aportar red, PV,
 * batería e inversor, pero no predice el SOC futuro ni la energía almacenada
 * disponible. Esa viabilidad dinámica la decide el motor durante el despacho;
 * si la batería se agota, la demanda permanece y se informa como no servida.
 * El criterio de cobertura es deliberadamente conservador: no cuenta con que
 * otras cargas se apaguen para hacer sitio a la comida.
 */

import { preferredPrepStartHour, type CookingActivity, type CookingSubstitution } from '../household/types';
import type { Appliance, CookingPlanSummary, CookingPlacement, DesignParams } from '../core/types';
import { eventSegments, hoursBetween, wrapHours } from '../core/time';
import { resolveCookingEquipment } from '../calculator/consumption';
import { sourceCapacity } from './sourceCapacity';
import { intervalCount, type DemandSpan } from '../calculator/energy';

export { preferredPrepStartHour };
export type CookingMode = 'usual' | 'flexible';
export type { CookingPlanSummary, CookingPlacement };

export interface CookingPlanInput {
  activities: CookingActivity[];
  appliances?: Appliance[];
  /** Demanda media del resto de la vivienda por intervalo (W), fallback legado. */
  baseDemandW: number[];
  /** Comidas completas que un despacho previo no pudo servir con SOC real. */
  forceFuelIds?: ReadonlySet<string>;
  /** Tramos instantáneos del resto de la vivienda; preferidos a la media para no subestimar picos. */
  baseDemandSpans?: DemandSpan[][];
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
  const plannedSpans: DemandSpan[][] = Array.from({ length: count }, () => []);
  let avoidedDemandKwh = 0;
  let mealsCoveredByFuel = 0;
  const EPS = 1e-7;

  const baseSpansAt = (index: number): DemandSpan[] => {
    const provided = input.baseDemandSpans?.[index];
    if (provided) return provided;
    // Compatibilidad para llamadas antiguas y pruebas unitarias: una potencia
    // media se trata como si estuviera presente durante todo el intervalo.
    // Es deliberadamente conservador frente a picos que no conocemos.
    const powerW = Math.max(0, input.baseDemandW[index] ?? 0);
    return powerW > 0
      ? [{
          id: `base-${index}`, name: 'Demanda existente', priority: 'important',
          powerW, known: false, energyKwh: powerW * dtHours / 1000,
          from: index * dtHours, to: (index + 1) * dtHours,
        }]
      : [];
  };

  interface CandidateAssessment {
    /** Fracción del tiempo que la red + PV pueden cubrir sin batería. */
    directCoverage: number;
    /** Fracción del tiempo que todas las fuentes pueden cubrir. */
    electricCoverage: number;
    /** Energía AC aproximada que tendría que aportar la batería. */
    batteryDrawKwh: number;
  }

  /**
   * Evalúa la potencia real que coincide con la comida, no las medias de 15 min.
   * Se reserva primero la capacidad para toda la demanda existente y las comidas
   * ya colocadas. La batería sólo puede aportar la potencia residual que deja el
   * inversor después de PV. Este cálculo es intencionadamente conservador: no
   * presupone que una carga existente vaya a apagarse para hacer sitio a cocinar.
   */
  const assessCandidate = (
    startIndex: number,
    powerW: number,
    durationHours: number,
  ): CandidateAssessment => {
    const startHour = startIndex * dtHours;
    let totalHours = 0;
    let directHours = 0;
    let electricHours = 0;
    let batteryDrawKwh = 0;

    for (let index = 0; index < count; index += 1) {
      const intervalStart = index * dtHours;
      const intervalEnd = (index + 1) * dtHours;
      const pieces = eventSegments(startHour, durationHours, intervalStart, intervalEnd);
      if (pieces.length === 0) continue;

      const existing = [...baseSpansAt(index), ...plannedSpans[index]];
      const { direct: directCapacityW, battery: batteryHeadroomW } = sourceCapacity(
        input.inverterAcLimitW, input.pvAvailableAcW[index] ?? 0, input.batteryAcLimitW,
        input.gridAvailable[index] ? input.gridImportLimitW : 0,
      );

      for (const [pieceStart, pieceEnd] of pieces) {
        const cuts = [pieceStart, pieceEnd];
        for (const span of existing) {
          if (span.from > pieceStart + EPS && span.from < pieceEnd - EPS) cuts.push(span.from);
          if (span.to > pieceStart + EPS && span.to < pieceEnd - EPS) cuts.push(span.to);
        }
        cuts.sort((a, b) => a - b);
        const uniqueCuts = cuts.filter((value, i) => i === 0 || value - cuts[i - 1] > EPS);

        for (let cut = 0; cut + 1 < uniqueCuts.length; cut += 1) {
          const from = uniqueCuts[cut];
          const to = uniqueCuts[cut + 1];
          const segmentHours = to - from;
          if (segmentHours <= EPS) continue;
          const activePowerW = existing.reduce((sum, span) => {
            const active = span.from <= from + EPS && span.to >= to - EPS;
            return active ? sum + Math.max(0, span.powerW) : sum;
          }, 0);
          const directSpareW = directCapacityW - activePowerW;
          const totalSpareW = directSpareW + batteryHeadroomW;
          totalHours += segmentHours;

          if (directSpareW + EPS >= powerW) directHours += segmentHours;
          if (totalSpareW + EPS >= powerW) electricHours += segmentHours;

          // La batería cubre primero el déficit que ya dejan las cargas base y,
          // después, la comida. Si no alcanza, la cobertura eléctrica será < 1.
          const batteryNeedW = Math.max(0, powerW - directSpareW);
          const baseBatteryW = Math.min(batteryHeadroomW, Math.max(0, -directSpareW));
          batteryDrawKwh += (Math.min(batteryHeadroomW, batteryNeedW) - baseBatteryW) * segmentHours / 1000;
        }
      }
    }

    if (totalHours <= EPS) return { directCoverage: 0, electricCoverage: 0, batteryDrawKwh: 0 };
    return {
      directCoverage: Math.min(1, directHours / totalHours),
      electricCoverage: Math.min(1, electricHours / totalHours),
      batteryDrawKwh,
    };
  };

  const registerMealSpan = (placement: CookingPlacement) => {
    for (let index = 0; index < count; index += 1) {
      const intervalStart = index * dtHours;
      const intervalEnd = (index + 1) * dtHours;
      for (const [from, to] of eventSegments(placement.startIndex * dtHours, placement.durationHours, intervalStart, intervalEnd)) {
        plannedSpans[index].push({
          id: `meal-${placement.activityId}`,
          name: placement.label,
          priority: 'important',
          powerW: placement.powerW,
          known: placement.powerKnown === true,
          energyKwh: placement.energyKwh * (to - from) / placement.durationHours,
          from,
          to,
        });
      }
    }
  };

  // Una comida desactivada no se programa cuando hay combustible alternativo.
  // Tampoco debe contar como utilización al repartir la energía diaria de un
  // aparato entre sus comidas activas: de lo contrario, apagar una comida
  // podría hacer desaparecer parte del consumo de las demás.
  const canOmitElectric = input.hasFuel && input.substitution !== 'never';
  const allocationActivities = canOmitElectric
    ? input.activities.filter((activity) => activity.enabled)
    : input.activities;

  for (const declaredActivity of input.activities) {
    if (!declaredActivity.enabled && canOmitElectric) continue;
    const resolved = resolveCookingEquipment(declaredActivity, input.appliances, allocationActivities);
    const activity: CookingActivity = { ...declaredActivity, powerW: resolved.powerW, durationMinutes: resolved.durationMinutes };
    const energyKwh = resolved.energyPerEventKwh;
    // Sin gas/carbón declarado, las comidas no se pueden borrar de la demanda:
    // se programan eléctricamente y el motor informa si faltan recursos.
    if (activity.powerW <= 0 || activity.durationMinutes <= 0) continue;

    const durationHours = activity.durationMinutes / 60;
    const touched = Math.max(1, Math.ceil(durationHours / dtHours - 1e-9));
    const windowStartHour = wrapHours(activity.windowStartHour);
    const windowDurationHours = hoursBetween(activity.windowStartHour, activity.windowEndHour);
    const windowEndHour = wrapHours(activity.windowEndHour);
    const windowStart = Math.ceil(windowStartHour / dtHours - 1e-9) % count;
    const windowEnd = Math.ceil(windowEndHour / dtHours - 1e-9) % count;
    const windowTooShort = windowDurationHours < durationHours - 1e-9;
    const preferredStart = Math.ceil(wrapHours(preferredPrepStartHour(activity)) / dtHours - 1e-9) % count;

    const candidates: number[] = [];
    if (!windowTooShort) {
      const candidateSet = new Set<number>();
      for (let offsetHours = 0; offsetHours + durationHours <= windowDurationHours + 1e-9; offsetHours += stepIntervals * dtHours) {
        const requestedHour = windowStartHour + offsetHours;
        const candidate = Math.ceil(requestedHour / dtHours - 1e-9) % count;
        const candidateHour = candidate * dtHours;
        const offsetFromWindow = wrapHours(candidateHour - windowStartHour);
        // Nunca iniciar antes de la ventana por efecto del redondeo al paso.
        if (offsetFromWindow + durationHours <= windowDurationHours + 1e-9) candidateSet.add(candidate);
      }
      candidates.push(...candidateSet);
    }
    // Una ventana inválida nunca hace desaparecer la demanda: se coloca en la
    // hora preferida y se deja constancia de que el proceso rebasa la ventana.
    // Así la simulación no regala energía por un error de configuración.
    const windowExceeded = candidates.length === 0;
    if (windowExceeded) candidates.push(preferredStart);

    const assessments = new Map<number, CandidateAssessment>();
    const assessmentAt = (start: number) => {
      const cached = assessments.get(start);
      if (cached) return cached;
      const result = assessCandidate(start, activity.powerW, durationHours);
      assessments.set(start, result);
      return result;
    };

    const choose = input.mode === 'usual'
      ? candidates.reduce((a, b) => (Math.abs(b - preferredStart) < Math.abs(a - preferredStart) ? b : a), candidates[0])
      : undefined;

    let start: number;
    if (choose !== undefined) {
      start = choose;
    } else {
      // El modo flexible busca primero cobertura eléctrica completa; luego
      // prioriza red/PV y minimiza la energía que tendría que salir de batería.
      // Nunca usa una media de intervalo para ocultar una coincidencia de picos.
      let best = candidates[0];
      let bestScore = Number.NEGATIVE_INFINITY;
      for (const candidate of candidates) {
        const assessment = assessmentAt(candidate);
        const hour = candidate * dtHours;
        const nightPenalty = hour < 5 ? -0.6 : 0;
        const score =
          assessment.electricCoverage * 1000 +
          assessment.directCoverage * 100 -
          assessment.batteryDrawKwh * 4 -
          Math.abs(candidate - preferredStart) * 0.05 +
          nightPenalty;
        if (score > bestScore) {
          bestScore = score;
          best = candidate;
        }
      }
      start = best;
    }

    const assessment = assessmentAt(start);
    const needsBattery = assessment.directCoverage < 1 - 1e-6;
    const cannotCoverElectrically = assessment.electricCoverage < 1 - 1e-6;
    // Si la ventana es físicamente más corta que la preparación, la comida no
    // puede considerarse eléctricamente cubierta dentro del horario declarado.
    // Con combustible confirmado se usa éste (salvo política "never"); sin
    // combustible se conserva la demanda eléctrica fuera de ventana y se avisa.
    const fuelUsed = input.hasFuel && input.substitution !== 'never' && (
      input.forceFuelIds?.has(activity.id) || windowExceeded || (input.substitution === 'fuel-first' ? needsBattery : cannotCoverElectrically)
    );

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
      windowExceeded,
      powerKnown: resolved.powerKnown,
      coveredByFuel: fuelUsed,
      avoidedDemandKwh: fuelUsed ? energyKwh : 0,
      electricalCoverage: fuelUsed ? 0 : assessment.electricCoverage,
    };
    placements.push(placement);

    if (fuelUsed) {
      mealsCoveredByFuel += 1;
      avoidedDemandKwh += energyKwh;
      continue;
    }

    // Se agrega el evento como tramo real para que la próxima comida compute su
    // simultaneidad exacta. El promedio sólo sirve para la contabilidad de kWh.
    registerMealSpan(placement);
    const averageW = (energyKwh * 1000) / durationHours;
    for (let k = 0; k < touched; k += 1) {
      const occupied = Math.min(dtHours, durationHours - k * dtHours);
      if (occupied > 0) demandAddW[(start + k) % count] += averageW * (occupied / dtHours);
    }
  }

  return { placements, demandAddW, avoidedDemandKwh, mealsCoveredByFuel };
}

/** Resumen legible de una actividad para la interfaz. */
export function cookingActivitySummary(activity: CookingActivity): string {
  const hours = activity.durationMinutes / 60;
  return `${activity.label}: ${activity.powerW} W durante ${hours.toFixed(1)} h (estimación declarada, editable)`;
}