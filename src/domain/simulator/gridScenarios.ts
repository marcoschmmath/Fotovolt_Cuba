/**
 * Escenarios de retorno de la red eléctrica.
 *
 * Modelo: una ventana continua de disponibilidad al día, de 3 horas por
 * defecto, con comienzos separados una hora. Las ventanas pueden cruzar la
 * medianoche. Con 24 horas de red basta un único escenario.
 *
 * Es un ANÁLISIS REPRESENTATIVO, no una afirmación sobre la distribución real
 * de los apagones en Cuba. Lo importante es que TODAS las instalaciones y
 * variantes de comportamiento usen exactamente el mismo conjunto de
 * escenarios, para que las comparaciones sean coherentes.
 *
 * Generación determinista: los identificadores y el contenido no dependen de
 * la instalación evaluada.
 */

import type { DesignParams } from '../core/types';
import { intervalCount } from '../calculator/energy';

/** Duración de la ventana de disponibilidad diaria, en horas. */
export const GRID_RETURN_WINDOW_HOURS = 3;

/** Número de comienzos representativos por día. */
export const GRID_RETURN_SCENARIO_COUNT = 24;

/** Identificador del escenario de apagón total. */
export const BLACKOUT_SCENARIO_ID = 'blackout';

export interface GridReturnScenario {
  /** Identificador estable y reproducible: `rt-00` … `rt-23`. */
  id: string;
  /** Hora de comienzo de la ventana (0-23). */
  startHour: number;
  /** Etiqueta legible del tramo, p. ej. `09:00 – 12:00`. */
  label: string;
  /** Disponibilidad por intervalo; longitud = intervalos del día. */
  available: boolean[];
}

/** Disponibilidad de una ventana de `windowHours` que empieza en `startHour`. */
export function windowAvailability(params: DesignParams, startHour: number, windowHours: number): boolean[] {
  const count = intervalCount(params);
  const dt = params.stepMinutes / 60;
  const intervalsInWindow = Math.round((windowHours * 60) / params.stepMinutes);
  return Array.from({ length: count }, (_, index) => {
    const intervalStartHour = index * dt;
    const offsetFromStart = ((intervalStartHour - startHour) % 24 + 24) % 24;
    return offsetFromStart < (intervalsInWindow * dt - 1e-9);
  });
}

function formatHour(hour: number): string {
  const h = Math.round(hour * 60) / 60;
  return `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
}

/**
 * Los 24 escenarios representativos. `params` sólo determina el número de
 * intervalos del día: la generación es idéntica para cualquier instalación.
 */
export function gridReturnScenarios(params: DesignParams, windowHours = GRID_RETURN_WINDOW_HOURS): GridReturnScenario[] {
  return Array.from({ length: windowHours === 24 ? 1 : GRID_RETURN_SCENARIO_COUNT }, (_, startHour) => {
    const endHour = (startHour + windowHours) % 24;
    return {
      id: `rt-${String(startHour).padStart(2, '0')}`,
      startHour,
      label: windowHours === 24 ? 'Todo el día' : `${formatHour(startHour)} – ${formatHour(endHour)}`,
      available: windowAvailability(params, startHour, windowHours),
    };
  });
}

/** Escenario de apagón total: 24 h sin red eléctrica. */
export function blackoutScenario(params: DesignParams): GridReturnScenario {
  return {
    id: BLACKOUT_SCENARIO_ID,
    startHour: 0,
    label: 'Apagón total (24 h)',
    available: new Array<boolean>(intervalCount(params)).fill(false),
  };
}

export function scenarioById(id: string, params: DesignParams): GridReturnScenario {
  if (id === BLACKOUT_SCENARIO_ID) return blackoutScenario(params);
  const start = Number(id.replace('rt-', ''));
  return gridReturnScenarios(params)[Number.isFinite(start) ? Math.max(0, Math.min(23, start)) : 0];
}