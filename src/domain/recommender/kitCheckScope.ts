import type { RecommendationTierId } from '../household/tiers';
import type { SystemConfiguration } from '../system/types';

export interface KitCheckRecommendationScope {
  /** Solo se buscan configuraciones para el nivel que eligió el cliente. */
  tiers: readonly [RecommendationTierId];
  requireBlackout: boolean;
  /** Los equipos editados en /comprobar son la demanda exacta que hay que cubrir. */
  includeAllSelectedAppliances: true;
}

/**
 * Después de editar un kit, las alternativas deben conservar tanto el nivel
 * elegido como todos los aparatos que la persona confirmó en la comprobación.
 */
export function kitCheckRecommendationScope(
  system: Pick<SystemConfiguration, 'recommendationTier' | 'requireBlackout'>,
): KitCheckRecommendationScope {
  const requireBlackout = system.recommendationTier === 'blackout' || system.requireBlackout === true;
  const tier = system.recommendationTier ?? (requireBlackout ? 'blackout' : 'normal');
  return {
    tiers: [tier],
    requireBlackout,
    includeAllSelectedAppliances: true,
  };
}
