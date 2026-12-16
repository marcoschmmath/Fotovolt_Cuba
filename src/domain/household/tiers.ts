import { effectivePriority, isNightEssential, type HouseholdProfile } from './types';

/** Niveles de cobertura: qué parte de la casa debe sostener el kit.
 * El nivel `blackout` también exige cubrir una jornada completa de 24 h sin red. */
export type RecommendationTierId = 'essential' | 'normal' | 'blackout';

export const TIER_INFO: Record<RecommendationTierId, { label: string; description: string }> = {
  essential: { label: 'Lo imprescindible', description: 'Equipos críticos, lo que marcaste para la noche y las comidas imprescindibles.' },
  normal: { label: 'Rutina diaria', description: 'Equipos críticos e importantes y las comidas que necesitas mantener.' },
  blackout: { label: '24 horas sin red', description: 'Todos los equipos y comidas seleccionados, con una prueba adicional de funcionamiento durante 24 h continuas sin conexión a la red.' },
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
  // Si no existe una alternativa para cocinar, o la familia ha elegido no
  // sustituir nunca la cocina eléctrica, TODAS las comidas siguen siendo
  // obligatorias incluso en el nivel «Lo imprescindible». El nivel sólo puede
  // reducir comidas opcionales cuando realmente se permite usar combustible.
  const mealsMustBeElectrical =
    !household.cooking.hasAlternativeFuel || household.cooking.substitution === 'never';
  const result: HouseholdProfile = {
    ...household,
    appliances,
    activities: tier === 'essential' && !mealsMustBeElectrical
      ? household.activities.filter((activity) => activity.essential)
      : household.activities,
    night: { essentialIds: household.night.essentialIds.filter((id) => ids.has(id)) },
  };
  cache.set(household, { ...cache.get(household), [tier]: result });
  return result;
}
