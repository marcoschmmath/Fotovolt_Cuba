import type { HouseholdProfile } from './types';

/**
 * Identificadores retenidos sólo para leer instalaciones guardadas antes de
 * eliminar la selección por niveles. Ninguno define ya una selección de cargas.
 */
export type RecommendationTierId = 'essential' | 'normal' | 'blackout';

export const TIER_INFO: Record<RecommendationTierId, { label: string; description: string }> = {
  essential: { label: 'Equipos seleccionados', description: 'Se evalúan todos los equipos seleccionados en la vivienda.' },
  normal: { label: 'Equipos seleccionados', description: 'Se evalúan todos los equipos seleccionados en la vivienda.' },
  blackout: { label: 'Equipos seleccionados', description: 'La prueba de 24 horas es independiente de la selección de equipos.' },
};

export const TIER_IDS: RecommendationTierId[] = ['essential', 'normal', 'blackout'];

export function isTierId(value: unknown): value is RecommendationTierId {
  return TIER_IDS.includes(value as RecommendationTierId);
}

/** Compatibilidad de API: devuelve siempre todos los equipos de la vivienda. */
export function householdForTier(household: HouseholdProfile, _tier?: RecommendationTierId): HouseholdProfile {
  return household;
}
