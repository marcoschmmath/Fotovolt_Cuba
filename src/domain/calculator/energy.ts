import type { Appliance, DesignParams, Priority } from '../core/types';
import { eventSegments, hoursBetween, wrapHours } from '../core/time';
import { conservativeUsageDailyKwh, ESTIMATED_ENERGY_SAFETY_FACTOR, labelDailyKwh, UNKNOWN_POWER_SAFETY_FACTOR, usageEvent, usageInstantaneousPowerW, wattsFromLabel } from './consumption';

export { hoursBetween, wrapHours };

/**
 * Tramo de demanda de un equipo dentro de un intervalo. Separa dos magnitudes
 * que no se pueden confundir: la ENERGÍA (que fija los kWh y la batería) y la
 * POTENCIA INSTANTÁNEA mientras dura (que fija lo que el inversor debe poder
 * entregar). Una cafetera de 900 W que gasta 0,10 kWh ocupa sólo 6,7 minutos de
 * un intervalo de 15, pero mientras funciona pide 900 W, no los 400 W de media.
 */
export interface DemandSpan {
  id: string;
  name: string;
  priority: Priority;
  /** Potencia instantánea o proxy conservador de diseño mientras el tramo está activo (W). */
  powerW: number;
  /** false cuando la potencia instantánea es un proxy y no está confirmada por placa. */
  known: boolean;
  /** Energía del tramo (kWh), repartida de forma uniforme entre `from` y `to`. */
  energyKwh: number;
  /** Horas del día (0–24) en las que el tramo empieza y acaba. */
  from: number;
  to: number;
}

export interface DemandInterval {
  index: number;
  hour: number;
  byPriority: Record<Priority, number>;
  totalW: number;
  /** Máxima potencia realmente simultánea dentro del intervalo (sólo potencias conocidas). */
  instantaneousW?: number;
  /** Tramos que componen la demanda; el motor los usa para comprobar la capacidad. */
  spans?: DemandSpan[];
  /** Potencia media por equipo durante este intervalo; permite explicar la carga. */
  activeLoads: Array<{ id: string; name: string; powerW: number }>;
}

export interface EnergyBreakdown {
  /** E_d = Σ(Pᵢ·nᵢ·hᵢ)/1000, en kWh. */
  dailyKwh: number;
  /** E_n = energía consumida en franja nocturna, en kWh. */
  nightKwh: number;
  dayKwh: number;
  criticalKwh: number;
  byPriorityKwh: Record<Priority, number>;
  /** Potencia media de demanda. */
  averageW: number;
  /** Máxima potencia simultánea de la serie temporal. */
  peakSimultaneousW: number;
  peaks: PeakInfo[];
}

export interface PeakInfo {
  applianceId: string;
  name: string;
  runningW: number;
  surgeW: number;
  extraW: number;
}

export const PRIORITIES: Priority[] = ['critical', 'important', 'discretionary'];

export function emptyPriorityRecord(): Record<Priority, number> {
  return { critical: 0, important: 0, discretionary: 0 };
}

export function isWithinWindow(hour: number, start: number, end: number): boolean {
  const h = wrapHours(hour);
  const s = wrapHours(start);
  const e = wrapHours(end);
  if (s === e) return true;
  if (s < e) return h >= s && h < e;
  return h >= s || h < e;
}

export function intervalCount(params: DesignParams): number {
  return Math.round((24 * 60) / params.stepMinutes);
}

export function stepHours(params: DesignParams): number {
  return params.stepMinutes / 60;
}

/**
 * Potencia instantánea de UN equipo, independiente de su energía diaria. Una
 * etiqueta nunca convierte kWh en potencia instantánea; sólo fija la energía.
 * El resultado 0 significa explícitamente «desconocida». Orden de precedencia:
 *  1. Con consumo de etiqueta: la potencia declarada o estimada; si no la hay,
 *     la del evento de los modelos por uso o ciclo; si no, desconocida.
 *  2. BTU/h estimados con su EER (sólo si no se ha corregido con la placa).
 *  3. La potencia del modelo de uso.
 *  4. La potencia declarada.
 */
export function effectivePowerW(appliance: Appliance, params: DesignParams): number {
  if (labelDailyKwh(appliance) > 0) {
    const declared = appliance.instantaneousPowerSource;
    if (declared !== 'unknown' && appliance.powerW > 0) return appliance.powerW;
    // Una etiqueta fija la energía, pero no elimina una referencia eléctrica
    // que sí podamos estimar por BTU/h y EER (p. ej. un aire acondicionado).
    if (appliance.btuPerHour && appliance.btuPerHour > 0) {
      const eer = appliance.eer && appliance.eer > 0 ? appliance.eer : params.acEer;
      return appliance.btuPerHour / eer;
    }
    return usageEvent(appliance) ? usageInstantaneousPowerW(appliance) : 0;
  }
  if (appliance.btuPerHour && appliance.btuPerHour > 0 && appliance.powerIsEstimate !== false) {
    const eer = appliance.eer && appliance.eer > 0 ? appliance.eer : params.acEer;
    return appliance.btuPerHour / eer;
  }
  return usageInstantaneousPowerW(appliance);
}

/**
 * Potencia de diseño conservadora cuando falta confirmación de placa. No se
 * presenta como dato conocido: conserva la potencia de referencia del catálogo
 * (o del evento) y nunca la sustituye por la media energética del intervalo.
 */
export function conservativePowerW(appliance: Appliance, params: DesignParams): number {
  const verified = effectivePowerW(appliance, params);
  const eventPower = usageInstantaneousPowerW(appliance);
  const reference = Math.max(0, verified, appliance.powerW, eventPower);
  if (reference <= 0) return 0;

  const source = appliance.instantaneousPowerSource;
  const unverified = source !== 'known';
  // No convertimos una referencia desconocida en un dato de placa. La
  // envolvemos con un margen del 25 % para que los cálculos de pico no usen
  // una media energética como sustituto optimista de la potencia instantánea.
  return unverified ? reference * UNKNOWN_POWER_SAFETY_FACTOR : reference;
}

/** Indica si el pico de funcionamiento está confirmado, no sólo estimado. */
export function hasKnownInstantaneousPower(appliance: Appliance, params: DesignParams): boolean {
  // «estimated» aporta una referencia útil, pero no debe presentarse como un
  // pico confirmado. Sólo «known» significa que el usuario verificó la placa.
  return appliance.instantaneousPowerSource === 'known' && effectivePowerW(appliance, params) > 0;
}

/** Fracción de un intervalo en la que un equipo con ciclo de trabajo está activo. */
export function dutyOnFraction(
  offsetHours: number,
  dt: number,
  dutyCycle: number,
  periodHours: number,
): number {
  const duty = Math.min(1, Math.max(0, dutyCycle));
  if (duty >= 1) return 1;
  if (duty <= 0) return 0;
  const period = Math.max(1e-6, periodHours);
  const onWindow = period * duty;
  let on = 0;
  let t = offsetHours;
  const end = offsetHours + dt;
  let guard = 0;
  while (t < end - 1e-9 && guard < 1000) {
    const rawPhase = wrapPeriod(t, period);
    // Evita que un error de coma flotante cerca del límite de periodo
    // produzca pasos infinitamente pequeños y pérdida de energía.
    const phase = rawPhase > period - 1e-9 ? 0 : rawPhase;
    const remainingInPeriod = period - phase;
    const next = Math.min(t + (remainingInPeriod > 1e-12 ? remainingInPeriod : period), end);
    const phaseEnd = phase + (next - t);
    on += Math.max(0, Math.min(phaseEnd, onWindow) - phase);
    t = next;
    guard += 1;
  }
  return Math.min(1, on / dt);
}

function wrapPeriod(value: number, period: number): number {
  return ((value % period) + period) % period;
}

interface ActiveWindow {
  start: number;
  hours: number;
}

function windowsFor(appliance: Appliance, params: DesignParams): ActiveWindow[] {
  const h = Math.max(0, Math.min(24, appliance.hoursPerDay));
  if (h === 0) return [];
  if (appliance.schedule === 'custom') {
    return [{ start: appliance.startHour, hours: h }];
  }
  if (appliance.schedule === 'day') {
    return [{ start: params.dayStart, hours: h }];
  }
  if (appliance.schedule === 'night') {
    return [{ start: params.nightStart, hours: h }];
  }
  // 'both': se reparte proporcionalmente según la duración de cada franja.
  const dayLen = hoursBetween(params.dayStart, params.nightStart);
  const nightLen = 24 - dayLen;
  const dayHours = h * (dayLen / 24);
  return [
    { start: params.dayStart, hours: Math.min(dayLen, dayHours) },
    { start: params.nightStart, hours: Math.min(nightLen, h - dayHours) },
  ];
}

function offsetIn(hour: number, window: ActiveWindow): number {
  return wrapHours(hour - window.start);
}

/**
 * Tramos de un equipo en el intervalo [from, to] (horas). Cada modelo de uso
 * decide cuándo y con qué potencia trabaja, pero todos devuelven la misma
 * estructura: así la demanda media y la potencia simultánea salen de la misma
 * fuente y no pueden contradecirse.
 */
function applianceSpans(appliance: Appliance, from: number, to: number, params: DesignParams): DemandSpan[] {
  const dt = to - from;
  const quantity = appliance.quantity;
  const spans: DemandSpan[] = [];
  const push = (powerW: number, known: boolean, energyKwh: number, start: number, end: number) => {
    if (energyKwh <= 1e-12) return;
    spans.push({ id: appliance.id, name: appliance.name, priority: appliance.priority, powerW, known, energyKwh, from: start, to: end });
  };
  const usage = appliance.usage;

  if (usage?.kind === 'continuous') {
    const targetDailyWh = conservativeUsageDailyKwh(appliance) * 1000;
    const referenceRated = conservativePowerW(appliance, params) * quantity;
    const averageW = targetDailyWh / 24;
    // Si la etiqueta exige más energía que la potencia declarada puede entregar
    // en 24 h, elevamos el proxy al menos a la potencia media necesaria. No se
    // pierde energía ni se inventa una potencia «conocida».
    const declaredPowerIsConsistent = referenceRated + 1e-6 >= averageW;
    const averagePowerProxy = hasKnownInstantaneousPower(appliance, params) && declaredPowerIsConsistent
      ? averageW
      : averageW * UNKNOWN_POWER_SAFETY_FACTOR;
    const rated = Math.max(referenceRated, averagePowerProxy);
    if (rated > 0) {
      const duty = Math.max(0, Math.min(1, targetDailyWh / (rated * 24)));
      // Para el chequeo de potencia se conserva el valor nominal durante todo
      // el intervalo que toca el ciclo. Es una envolvente deliberadamente alta:
      // puede dar falsos positivos, pero no oculta coincidencias de arranque.
      const fraction = appliance.profile === 'cyclic' ? dutyOnFraction(from, dt, duty, params.cyclicCycleMinutes / 60) : duty;
      const known = hasKnownInstantaneousPower(appliance, params) && referenceRated + 1e-6 >= averageW;
      push(rated, known, (rated * fraction * dt) / 1000, from, to);
    }
    return spans;
  }

  if (usage?.kind === 'per-use' || usage?.kind === 'weekly-cycle') {
    const event = usageEvent(appliance);
    if (!event || event.perDay <= 0 || event.energyKwh <= 0 || event.durationH <= 0) return spans;
    // Ciclo semanal: día «esperado» (ciclos ÷ 7 veces la energía del ciclo), con la
    // potencia máxima completa mientras dura. Es el promedio diario semanal, NO
    // el peor día de lavado; el margen energético se aplica además a la estimación.
    // Por uso: cada uso completo.
    const events = Math.max(1, Math.ceil(event.perDay - 1e-9));
    const eventEnergyKwh = event.energyKwh * (labelDailyKwh(appliance) > 0 ? 1 : ESTIMATED_ENERGY_SAFETY_FACTOR);
    const energyPerEvent = (eventEnergyKwh * event.perDay) / events;
    const durationH = Math.min(24, Math.max(event.durationH, (eventEnergyKwh * 1000) / Math.max(1, event.powerW)));
    const inferredAverageW = durationH > 0 ? (eventEnergyKwh * 1000) / durationH : 0;
    const known = hasKnownInstantaneousPower(appliance, params) && event.powerW + 1e-6 >= inferredAverageW;
    const eventPowerW = Math.max(
      conservativePowerW(appliance, params),
      known ? inferredAverageW : inferredAverageW * UNKNOWN_POWER_SAFETY_FACTOR,
    );
    for (let k = 0; k < events; k += 1) {
      const start = wrapHours(appliance.startHour + (k * 24) / events);
      for (const [lo, hi] of eventSegments(start, durationH, from, to)) {
        push(eventPowerW * quantity, known, (energyPerEvent * quantity * (hi - lo)) / durationH, lo, hi);
      }
    }
    return spans;
  }

  // Ventana horaria o equipo sin modelo de uso: potencia × horas × ciclo de trabajo.
  const timeWindow = usage?.kind === 'time-window' ? usage : null;
  const activeHours = timeWindow ? hoursBetween(timeWindow.startHour, timeWindow.endHour) : Math.max(0, Math.min(24, appliance.hoursPerDay));
  const verifiedW = effectivePowerW(appliance, params);
  const referenceW = conservativePowerW(appliance, params);
  const hasLabelEnergy = labelDailyKwh(appliance) > 0;
  const energyRatedW = hasLabelEnergy && appliance.consumption
    ? wattsFromLabel(appliance.consumption, activeHours, appliance.dutyCycle)
    : effectivePowerW(appliance, params) * (
      appliance.instantaneousPowerSource === 'known' ? 1 : ESTIMATED_ENERGY_SAFETY_FACTOR
    );
  const known = hasKnownInstantaneousPower(appliance, params) && verifiedW + 1e-6 >= energyRatedW;
  // Cuando la etiqueta es el único dato disponible, su potencia media durante
  // la ventana no se trata como pico exacto: se añade margen al proxy y se
  // mantiene explícita la incertidumbre mediante `known=false`.
  const energyPowerProxyW = known ? energyRatedW : energyRatedW * UNKNOWN_POWER_SAFETY_FACTOR;
  // La potencia usada para dimensionar nunca es menor que el proxy disponible
  // ni que la necesaria para integrar la energía declarada dentro de la ventana.
  const spanPowerW = Math.max(referenceW, energyPowerProxyW);
  if (spanPowerW <= 0 || activeHours <= 0) return spans;
  const windows: ActiveWindow[] = timeWindow ? [{ start: timeWindow.startHour, hours: activeHours }] : windowsFor(appliance, params);
  for (const window of windows) {
    for (const [lo, hi] of eventSegments(window.start, window.hours, from, to)) {
      const segmentHours = hi - lo;
      if (segmentHours <= 1e-12) continue;
      // La fase del ciclo se mide desde el INICIO real del solapamiento. Usar
      // el punto medio y después integrar el intervalo completo desplazaba
      // ciclos cortos (p. ej. compresores de 20 min) y podía reducir energía.
      const offsetAtStart = offsetIn(lo, window);
      let fraction: number;
      if (appliance.profile === 'cyclic') {
        fraction = dutyOnFraction(offsetAtStart, segmentHours, appliance.dutyCycle, params.cyclicCycleMinutes / 60);
      } else if (appliance.profile === 'modulated' && !hasLabelEnergy) {
        const offsetAtMidpoint = offsetIn((lo + hi) / 2, window);
        const shape = 1 + 0.35 * Math.cos((2 * Math.PI * offsetAtMidpoint) / Math.max(window.hours, 0.1));
        // La modulación puede aumentar respecto al promedio, nunca reducirlo.
        fraction = Math.max(
          Math.min(1, Math.max(0, appliance.dutyCycle)),
          Math.min(1, Math.max(0, appliance.dutyCycle) * shape),
        );
      } else {
        fraction = appliance.dutyCycle;
      }
      push(
        spanPowerW * quantity,
        known,
        (energyRatedW * quantity * fraction * segmentHours) / 1000,
        lo,
        hi,
      );
    }
  }
  return spans;
}

/** Máxima suma de potencias que coinciden en algún instante (barrido por los extremos de los tramos). */
export function maxSimultaneousW(spans: ReadonlyArray<Pick<DemandSpan, 'powerW' | 'from' | 'to'>>): number {
  if (spans.length <= 1) return spans[0]?.powerW ?? 0;
  const edges: Array<[number, number]> = [];
  for (const span of spans) {
    edges.push([Math.round(span.from * 1e9), span.powerW], [Math.round(span.to * 1e9), -span.powerW]);
  }
  // A igual instante, primero terminan los tramos y después empiezan los nuevos.
  edges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let current = 0;
  let max = 0;
  for (const [, delta] of edges) {
    current += delta;
    if (current > max) max = current;
  }
  return max;
}

const PRIORITY_RANK: Record<Priority, number> = { critical: 0, important: 1, discretionary: 2 };

/**
 * Qué energía de cada tramo no cabe en `capacityW`. En cada instante se admiten
 * los equipos por prioridad (y, a igual prioridad, los de menos potencia) hasta
 * llenar la capacidad; un equipo que no cabe no arranca: no recibe «media
 * potencia». Devuelve la energía no atendida (kWh) de cada tramo.
 */
export function shedBeyondCapacity(spans: ReadonlyArray<DemandSpan>, capacityW: number): number[] {
  const shed = spans.map(() => 0);
  if (spans.length === 0 || maxSimultaneousW(spans) <= capacityW + 1e-6) return shed;
  const cuts = [...new Set(spans.flatMap((span) => [Math.round(span.from * 1e9), Math.round(span.to * 1e9)]))].sort((a, b) => a - b);
  for (let c = 0; c + 1 < cuts.length; c += 1) {
    const t0 = cuts[c];
    const t1 = cuts[c + 1];
    const active = spans
      .map((span, index) => ({ span, index }))
      .filter(({ span }) => Math.round(span.from * 1e9) <= t0 && Math.round(span.to * 1e9) >= t1)
      .sort((a, b) => PRIORITY_RANK[a.span.priority] - PRIORITY_RANK[b.span.priority] || a.span.powerW - b.span.powerW);
    let used = 0;
    for (const { span, index } of active) {
      if (used + span.powerW <= capacityW + 1e-6) used += span.powerW;
      else shed[index] += (span.energyKwh * (t1 - t0)) / Math.max(1, span.to * 1e9 - span.from * 1e9);
    }
  }
  return shed;
}

/**
 * Construye la demanda eléctrica AC de cada intervalo del día, respetando
 * prioridades. El llamador debe pasar las cargas ordinarias: cuando existe
 * contexto del hogar, `ordinaryAppliances()` separa las que se programan como
 * comidas. Este nivel de dominio no descarta equipos por asociaciones históricas
 * que podrían estar obsoletas o no tener una actividad correspondiente.
 */
export function buildDailyDemand(
  appliances: Appliance[],
  params: DesignParams,
): DemandInterval[] {
  const count = intervalCount(params);
  const dt = stepHours(params);
  const intervals: DemandInterval[] = [];

  for (let i = 0; i < count; i += 1) {
    const byPriority = emptyPriorityRecord();
    const spans: DemandSpan[] = [];
    for (const appliance of appliances) {
      if (!appliance || appliance.quantity <= 0) continue;
      spans.push(...applianceSpans(appliance, i * dt, (i + 1) * dt, params));
    }

    const loads = new Map<string, DemandInterval['activeLoads'][number]>();
    for (const span of spans) {
      byPriority[span.priority] += (span.energyKwh * 1000) / dt;
      const load = loads.get(span.id);
      if (load) load.powerW += (span.energyKwh * 1000) / dt;
      else loads.set(span.id, { id: span.id, name: span.name, powerW: (span.energyKwh * 1000) / dt });
    }
    const totalW = PRIORITIES.reduce((sum, p) => sum + byPriority[p], 0);
    intervals.push({
      index: i,
      hour: (i + 0.5) * dt,
      byPriority,
      totalW,
      instantaneousW: maxSimultaneousW(spans.filter((span) => span.known)),
      spans,
      activeLoads: [...loads.values()].filter((load) => load.powerW > 1e-9),
    });
  }
  return intervals;
}

export function analyzeEnergy(
  appliances: Appliance[],
  params: DesignParams,
  demand = buildDailyDemand(appliances, params),
): EnergyBreakdown {
  const dt = stepHours(params);
  const byPriorityKwh = emptyPriorityRecord();
  let dailyKwh = 0;
  let nightKwh = 0;
  let dayKwh = 0;
  let peak = 0;
  for (const interval of demand) {
    const kwh = (interval.totalW * dt) / 1000;
    dailyKwh += kwh;
    // El pico de diseño incluye también proxies no confirmados: excluirlos
    // haría que un equipo con consumo de etiqueta pareciera no pedir potencia.
    // `instantaneousW` sigue reservado para la parte confirmada.
    peak = Math.max(peak, maxSimultaneousW(interval.spans ?? []), interval.instantaneousW ?? interval.totalW);
    for (const p of PRIORITIES) byPriorityKwh[p] += (interval.byPriority[p] * dt) / 1000;
    const isNight =
      isWithinWindow(interval.hour, params.nightStart, params.nightEnd) &&
      params.nightStart !== params.nightEnd;
    if (isNight) nightKwh += kwh;
    else dayKwh += kwh;
  }

  const peaks: PeakInfo[] = appliances
    .filter((a) => a.quantity > 0 && a.surgeFactor > 1.01)
    .filter((a) => conservativePowerW(a, params) > 0)
    .map((a) => {
      const runningW = conservativePowerW(a, params) * a.quantity;
      return {
        applianceId: a.id,
        name: a.name,
        runningW,
        surgeW: runningW * a.surgeFactor,
        extraW: runningW * (a.surgeFactor - 1),
      };
    })
    .sort((a, b) => b.extraW - a.extraW);

  return {
    dailyKwh,
    nightKwh,
    dayKwh,
    criticalKwh: byPriorityKwh.critical,
    byPriorityKwh,
    averageW: (dailyKwh * 1000) / 24,
    peakSimultaneousW: peak,
    peaks,
  };
}

/**
 * Demanda de pico de diseño: potencia simultánea más TODOS los excedentes de
 * arranque declarados. No se conoce la fase de arranque de cada motor; usar
 * sólo el mayor puede subestimar cuando dos compresores/bombas arrancan juntos.
 * La suma supone coincidencia de todos los arranques: es una envolvente
 * deliberadamente conservadora para no infra-dimensionar el inversor.
 */
export function peakDesignW(energy: EnergyBreakdown): number {
  const simultaneousStartMargin = energy.peaks.reduce((sum, peak) => sum + peak.extraW, 0);
  return energy.peakSimultaneousW + simultaneousStartMargin;
}

/**
 * Pico instantáneo de una prioridad concreta en la demanda diaria.
 * Es la base única de «autonomía estimada»: con un valor medio diario la
 * autonomía se exageraba hasta por `24 / horas de uso` (C5/M9).
 */
export function peakPriorityW(demand: ReturnType<typeof buildDailyDemand>, priority: Priority): number {
  return demand.reduce((max, interval) => Math.max(max, interval.byPriority[priority]), 0);
}

/** Máximo simultáneo sólo con potencias instantáneas conocidas o estimadas. */
export function peakKnownInstantaneousW(
  appliances: Appliance[],
  params: DesignParams,
  demand: ReturnType<typeof buildDailyDemand>,
): number {
  void appliances;
  void params;
  return demand.reduce((peak, interval) => Math.max(peak, interval.instantaneousW ?? interval.totalW), 0);
}

export function appliancePowerInput(
  appliance: Appliance,
  params: DesignParams,
): { watts: number; estimatedFromBtu: boolean } {
  return {
    watts: effectivePowerW(appliance, params),
    estimatedFromBtu: Boolean(
      appliance.btuPerHour && appliance.btuPerHour > 0 && appliance.powerIsEstimate !== false,
    ),
  };
}
