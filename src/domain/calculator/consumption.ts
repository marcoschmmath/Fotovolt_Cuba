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
import type { ConsumptionPeriod, LabelConsumption } from '../core/types';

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
