import type { HouseholdProfile } from './types';

/**
 * Identificadores retenidos sólo para leer instalaciones guardadas antes de
 * eliminar la selección por niveles. Ninguno define ya una selección de cargas.
 */
export type RecommendationTierId = 'essential' | 'normal' | 'blackout';

export const TIER_INFO: Record<RecommendationTierId, { label: string; description: string }> = {
  essential: { label: 'Selección heredada', description: 'Identificador histórico; se evalúan todos los equipos seleccionados.' },
  normal: { label: 'Selección heredada', description: 'Identificador histórico; se evalúan todos los equipos seleccionados.' },
  blackout: { label: 'Selección heredada', description: 'Identificador histórico; la prueba de 24 h es independiente.' },
};

export const TIER_IDS: RecommendationTierId[] = ['essential', 'normal', 'blackout'];

export function isTierId(value: unknown): value is RecommendationTierId {
  return TIER_IDS.includes(value as RecommendationTierId);
}

/** Compatibilidad de API: devuelve siempre todos los equipos de la vivienda. */
export function householdForTier(household: HouseholdProfile, _tier?: RecommendationTierId): HouseholdProfile {
  return household;
}
