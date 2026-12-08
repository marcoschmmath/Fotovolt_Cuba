/** Utilidades de reloj de 24 h compartidas por el cálculo de demanda y la cocina. */

export function wrapHours(hour: number): number {
  return ((hour % 24) + 24) % 24;
}

/** Horas desde `start` hasta `end` (con vuelta de medianoche). Inicio = fin significa todo el día. */
export function hoursBetween(start: number, end: number): number {
  const span = wrapHours(end - start);
  return span === 0 ? 24 : span;
}

/**
 * Tramos [desde, hasta] dentro de [from, to] (0–24 h) ocupados por un evento que
 * empieza en `startHour` y dura `durationHours`. Un evento que cruza la
 * medianoche aporta su parte final al principio del día.
 */
export function eventSegments(
  startHour: number,
  durationHours: number,
  from: number,
  to: number,
): Array<[number, number]> {
  const start = wrapHours(startHour);
  const segments: Array<[number, number]> = [];
  for (const shift of [0, -24]) {
    const lo = Math.max(from, start + shift);
    const hi = Math.min(to, start + shift + durationHours);
    if (hi - lo > 1e-9) segments.push([lo, hi]);
  }
  return segments;
}
