/**
 * Puente entre las entidades del producto (hogar + instalación) y el motor
 * físico (`EnergySystemConfig`). El motor no sabe qué es un hogar ni una
 * instalación: aquí se traduce, con las mismas reglas para TODAS las
 * instalaciones, para que las comparaciones sean coherentes.
 */

import type {
  Appliance,
  DesignParams,
  EnergySystemConfig,
  GridModel,
  InverterSpec,
  Priority,
} from '../core/types';
import { solarFromParams } from '../core/defaults';
import type { HouseholdProfile } from '../household/types';
import { effectivePriority, isNightEssential } from '../household/types';
import type { SystemConfiguration } from '../system/types';
import { batteryPack } from '../calculator/battery';
import { eventSegments, hoursBetween } from '../core/time';
import { buildDailyDemand } from '../calculator/energy';
import { conservativeNightEnergyKwh, nightCookingReserveKwh, ordinaryAppliances } from '../calculator/loads';

export interface Catalog {
  panels: Array<{ id: string }>;
  batteries: Array<{ id: string }>;
  inverters: Array<{ id: string }>;
}

/**
 * Eficiencia del inversor con la MISMA precedencia que usa el motor: primero
 * la del equipo, luego la de los parámetros, luego 0,92. La reserva nocturna y
 * la simulación no pueden usar eficiencias distintas.
 */
export function effectiveInverterEfficiency(
  inverter: Pick<InverterSpec, 'efficiency'> | null | undefined,
  params: DesignParams,
): number {
  const declared: number | undefined = inverter?.efficiency;
  if (typeof declared === 'number' && Number.isFinite(declared) && declared > 0 && declared <= 1) return declared;
  if (Number.isFinite(params.inverterEfficiency) && params.inverterEfficiency > 0 && params.inverterEfficiency <= 1) {
    return params.inverterEfficiency;
  }
  return 0.92;
}

export interface BridgeInput {
  household: HouseholdProfile;
  system: SystemConfiguration;
  /** Equipo resuelto por id desde el catálogo del usuario. */
  panel: EnergySystemConfig['panel'];
  battery: EnergySystemConfig['battery'];
  inverter: EnergySystemConfig['inverter'];
  /** Disponibilidad de red del escenario (longitud = intervalos del día). */
  gridAvailable: boolean[];
}

/** Prioridad efectiva de un equipo: los esenciales de noche no caen a «opcional». */
function householdAppliances(household: HouseholdProfile): Appliance[] {
  const mealIdsByAppliance = new Map<string, string[]>();
  for (const activity of household.activities) {
    for (const applianceId of activity.applianceIds) {
      mealIdsByAppliance.set(applianceId, [...(mealIdsByAppliance.get(applianceId) ?? []), activity.id]);
    }
  }
  return household.appliances.map((appliance) => ({
    ...appliance,
    priority: effectivePriority(appliance, household.night) as Priority,
    cookingMealIds: mealIdsByAppliance.get(appliance.id) ?? appliance.cookingMealIds,
  }));
}

/** Configuración física a simular para este hogar y esta instalación. */
export function buildEnergySystemConfig(input: BridgeInput): EnergySystemConfig {
  const grid: GridModel = {
    available: input.gridAvailable,
    maxPowerW: Math.max(0, input.system.params.gridMaxPowerW),
    // Campo legado del modelo de red: la compatibilidad AC se valida por aparato.
    voltage: 'both',
  };
  return {
    panel: input.panel,
    panelCount: Math.max(0, input.system.panelCount),
    battery: input.battery,
    batteryCount: Math.max(0, input.system.batteryCount),
    inverter: input.inverter,
    appliances: householdAppliances(input.household),
    grid,
    solar: solarFromParams(input.system.params, input.panel),
    params: input.system.params,
  };
}

/**
 * Suelo de SOC por intervalo (§6): de día la batería no baja de la reserva
 * que necesitan los equipos esenciales de noche; de noche baja al suelo
 * mínimo del banco (DoD/manufacturero).
 *
 * La reserva NO es un porcentaje arbitrario: se calcula con la energía
 * nocturna real de los equipos que el hogar marcó como esenciales,
 * convertida a energía interna mediante las eficiencias de descarga.
 */
export function nightReserveSoc(
  household: HouseholdProfile,
  params: DesignParams,
  battery: EnergySystemConfig['battery'],
  batteryCount: number,
  inverter?: Pick<InverterSpec, 'efficiency'> | null,
): number {
  const ordinary = ordinaryAppliances(household.appliances, household.activities);
  const essentials = ordinary.filter((a) => isNightEssential(a, household.night) && a.quantity > 0);
  const demand = essentials.length ? buildDailyDemand(essentials, params) : [];
  const applianceNightKwh = conservativeNightEnergyKwh(demand, params);
  // La cocina eléctrica nocturna también consume la reserva. Los equipos
  // asociados a comidas están excluidos de buildDailyDemand para no contarlos
  // dos veces, así que añadimos sus eventos una sola vez aquí.
  const nightKwh = applianceNightKwh + nightCookingReserveKwh(household, params);
  if (nightKwh <= 0) return 0;
  const pack = batteryPack(battery, batteryCount, params);
  const etaDischarge = pack.dischargeEff;
  const etaInverter = effectiveInverterEfficiency(inverter, params);
  if (!(etaDischarge > 0 && pack.nominalKwh > 0)) return 1;
  const storedKwh = nightKwh / (etaDischarge * etaInverter);
  const reserveSoc = pack.minSoc + storedKwh / pack.nominalKwh;
  return Math.min(1, Math.max(pack.minSoc, reserveSoc));
}

/** Suelo por intervalo: de día reserva, de noche suelo del banco. */
export function socFloorByInterval(
  household: HouseholdProfile,
  params: DesignParams,
  battery: EnergySystemConfig['battery'],
  batteryCount: number,
  inverter?: Pick<InverterSpec, 'efficiency'> | null,
): number[] {
  const pack = batteryPack(battery, batteryCount, params);
  // Nunca permitimos que el suelo quede por debajo del DoD mínimo del banco,
  // incluso si no existe reserva nocturna configurada.
  const reserve = Math.max(pack.minSoc, nightReserveSoc(household, params, battery, batteryCount, inverter));
  const count = Math.round((24 * 60) / params.stepMinutes);
  const dt = params.stepMinutes / 60;
  const nightSegments = params.nightStart === params.nightEnd
    ? []
    : eventSegments(params.nightStart, hoursBetween(params.nightStart, params.nightEnd), 0, 24);
  return Array.from({ length: count }, (_, index) => {
    const from = index * dt;
    const to = from + dt;
    const nightOverlap = nightSegments.reduce(
      (sum, [nightFrom, nightTo]) => sum + Math.max(0, Math.min(to, nightTo) - Math.max(from, nightFrom)),
      0,
    );
    // Si el intervalo toca tanto día como noche, mantenemos la reserva alta
    // durante TODO el intervalo. Liberarla por el punto medio puede consumir
    // energía reservada antes de que empiece realmente la noche.
    const whollyNight = nightOverlap >= dt - 1e-9;
    return whollyNight ? pack.minSoc : reserve;
  });
}

/** Energía nocturna esencial declarada por el hogar (kWh/día). */
export function nightEssentialKwh(household: HouseholdProfile, params: DesignParams): number {
  const ordinary = ordinaryAppliances(household.appliances, household.activities);
  const essentials = ordinary.filter((a) => isNightEssential(a, household.night) && a.quantity > 0);
  const applianceNightKwh = essentials.length
    ? conservativeNightEnergyKwh(buildDailyDemand(essentials, params), params)
    : 0;
  return applianceNightKwh + nightCookingReserveKwh(household, params);
}
