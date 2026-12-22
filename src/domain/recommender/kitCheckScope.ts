import type { RecommendationTierId } from '../household/tiers';
import type { SystemConfiguration } from '../system/types';

export interface KitCheckRecommendationScope {
  /** Identificador interno retenido por compatibilidad con el motor. */
  tiers: readonly [RecommendationTierId];
  /** La prueba de 24 h sólo se añade si la persona la solicita expresamente. */
  requireBlackout: boolean;
  /** Todos los equipos editados en /comprobar forman la demanda a cubrir. */
  includeAllSelectedAppliances: true;
}

/**
 * Compatibilidad con instalaciones antiguas: recommendationTier ya no define
 * qué equipos entran en el cálculo ni fuerza una prueba de apagón.
 */
export function kitCheckRecommendationScope(
  system: Pick<SystemConfiguration, 'recommendationTier' | 'requireBlackout'>,
): KitCheckRecommendationScope {
  return {
    tiers: ['essential'],
    requireBlackout: system.requireBlackout === true,
    includeAllSelectedAppliances: true,
  };
}
