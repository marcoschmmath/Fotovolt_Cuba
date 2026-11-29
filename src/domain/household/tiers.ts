import { effectivePriority, isNightEssential, type HouseholdProfile } from './types';

/** Niveles de recomendación: qué parte de la casa debe sostener el kit. */
export type RecommendationTierId = 'essential' | 'normal' | 'blackout';

export const TIER_INFO: Record<RecommendationTierId, { label: string; description: string }> = {
  essential: { label: 'Lo imprescindible', description: 'Equipos críticos, lo que marcaste para la noche y las comidas imprescindibles.' },
  normal: { label: 'Casa normal', description: 'Equipos críticos e importantes y todas tus comidas. Deja fuera lo opcional.' },
  blackout: { label: 'Todo, aun sin corriente', description: 'Todos tus equipos y comidas, incluso un día entero sin corriente.' },
};

export const TIER_IDS: RecommendationTierId[] = ['essential', 'normal', 'blackout'];

export function isTierId(value: unknown): value is RecommendationTierId {
  return TIER_IDS.includes(value as RecommendationTierId);
}

// La misma casa y el mismo nivel devuelven el mismo objeto: los resultados
// memorizados por identidad no se recalculan en cada render.
const cache = new WeakMap<HouseholdProfile, Partial<Record<RecommendationTierId, HouseholdProfile>>>();

/** Perfil de consumo de un nivel, sin modificar la casa guardada. */
export function householdForTier(household: HouseholdProfile, tier?: RecommendationTierId): HouseholdProfile {
  if (!tier || tier === 'blackout') return household;
  const cached = cache.get(household)?.[tier];
  if (cached) return cached;

  const appliances = household.appliances.filter((appliance) => {
    const priority = effectivePriority(appliance, household.night);
    return tier === 'essential'
      ? priority === 'critical' || isNightEssential(appliance, household.night)
      : priority !== 'discretionary';
  });
  const ids = new Set(appliances.map((appliance) => appliance.id));
  const result: HouseholdProfile = {
    ...household,
    appliances,
    // Sin combustible el simulador mantiene todas las comidas, así que sólo
    // se pueden quitar de la lista, no desactivar.
    activities: tier === 'essential' ? household.activities.filter((activity) => activity.essential) : household.activities,
    night: { essentialIds: household.night.essentialIds.filter((id) => ids.has(id)) },
  };
  cache.set(household, { ...cache.get(household), [tier]: result });
  return result;
}
