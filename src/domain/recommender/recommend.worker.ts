import { createRecommendationSequence, type Recommendation } from './recommend';
import type { CatalogInput } from './candidateGeneration';
import type { DesignParams } from '../core/types';
import type { HouseholdProfile } from '../household/types';
import type { RecommendationTierId } from '../household/tiers';
import type { CubanProvince } from '../geography/provinces';

export interface RecommendationWorkerRequest {
  household: HouseholdProfile;
  catalog: CatalogInput;
  params: DesignParams;
  tiers: readonly RecommendationTierId[];
  province: CubanProvince;
  requireBlackout?: boolean;
}

export type RecommendationWorkerResponse =
  | { type: 'result'; recommendation: Recommendation }
  | { type: 'complete' }
  | { type: 'error'; message: string };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<RecommendationWorkerRequest>) => void) | null;
  postMessage: (message: RecommendationWorkerResponse) => void;
};

workerScope.onmessage = (event) => {
  const { household, catalog, params, tiers, province, requireBlackout = false } = event.data;
  const sequence = createRecommendationSequence(household, catalog, params, tiers, requireBlackout, {}, province);

  const next = () => {
    try {
      const recommendation = sequence.next();
      if (!recommendation) {
        workerScope.postMessage({ type: 'complete' });
        return;
      }
      workerScope.postMessage({ type: 'result', recommendation });
      // Cede el turno del worker entre niveles para procesar cancelaciones.
      setTimeout(next, 0);
    } catch (error) {
      workerScope.postMessage({
        type: 'error',
        message: error instanceof Error ? error.message : 'Error inesperado al calcular los kits.',
      });
    }
  };

  next();
};
