/**
 * Agrupa resultados internos equivalentes. El identificador heredado no se
 * presenta como una categoría de consumo en la interfaz.
 */
import { TIER_IDS, TIER_INFO, type RecommendationTierId } from '../household/tiers';
import type { Kit } from './meets';
import { recommendationKits, type Recommendation } from './recommend';

export interface RecommendationGroup {
  /** Identificadores internos de compatibilidad que comparten este resultado. */
  tiers: RecommendationTierId[];
  /** Resultado calculado para la vivienda completa. */
  result: Recommendation;
}

export const kitKey = (kit: Kit): string =>
  [kit.panel.id, kit.panelCount, kit.battery.id, kit.batteryCount, kit.inverter.id, kit.powerStation?.id ?? ''].join('|');

export const kitModelKey = (kit: Kit): string =>
  [kit.panel.id, kit.battery.id, kit.inverter.id, kit.powerStation?.id ?? ''].join('|');

function sameOutcome(a: Recommendation, b: Recommendation): boolean {
  const aKits = recommendationKits(a);
  const bKits = recommendationKits(b);
  if (aKits.length && bKits.length) {
    return aKits.length === bKits.length &&
      aKits.every((kit, index) => kitKey(kit) === kitKey(bKits[index]));
  }
  if (!aKits.length && !bKits.length) return a.reason === b.reason;
  return false;
}

/** Fusiona resultados internos consecutivos con el mismo kit. */
export function groupRecommendations(results: Recommendation[]): RecommendationGroup[] {
  const groups: RecommendationGroup[] = [];
  for (const result of results) {
    const last = groups[groups.length - 1];
    if (last && sameOutcome(last.result, result)) {
      last.tiers.push(result.tier);
      last.result = result;
    } else {
      groups.push({ tiers: [result.tier], result });
    }
  }
  return groups;
}

const lower = (tier: RecommendationTierId) => {
  const label = TIER_INFO[tier].label;
  return label.charAt(0).toLowerCase() + label.slice(1);
};

/** «Casa normal», «Lo imprescindible y casa normal» o «Tu kit recomendado» si es el mismo para todo. */
export function groupTitle(tiers: RecommendationTierId[]): string {
  if (tiers.length === 1) return TIER_INFO[tiers[0]].label;
  if (tiers.length === TIER_IDS.length) return 'Tu kit recomendado';
  const names = tiers.map(lower);
  return `${TIER_INFO[tiers[0]].label} y ${names.slice(1).join(' y ')}`;
}

export function groupDescription(tiers: RecommendationTierId[]): string {
  const highest = TIER_INFO[tiers[tiers.length - 1]].description;
  if (tiers.length === 1) return highest;
  if (tiers.length === TIER_IDS.length) return `Con tu catálogo, el mismo kit sirve para los tres niveles. ${highest}`;
  return `Con tu catálogo, el mismo kit sirve para ${tiers.map(lower).join(' y ')}. ${highest}`;
}
