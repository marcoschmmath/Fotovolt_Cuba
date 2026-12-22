/**
 * Agrupa los niveles que acaban en el mismo resultado para mostrarlo una sola
 * vez: tres tarjetas idénticas no ayudan a decidir nada.
 */
import { TIER_IDS, TIER_INFO, type RecommendationTierId } from '../household/tiers';
import type { Kit } from './meets';
import { recommendationKits, type Recommendation } from './recommend';

export interface RecommendationGroup {
  /** Niveles que comparten este resultado, del más pequeño al más grande. */
  tiers: RecommendationTierId[];
  /** Resultado del nivel MÁS GRANDE del grupo: es el que cubre a todos. */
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

/** Fusiona niveles consecutivos con el mismo kit (o con el mismo motivo de no haber kit). */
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
