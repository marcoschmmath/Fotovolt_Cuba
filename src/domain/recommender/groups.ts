/**
 * Agrupa resultados internos equivalentes. El identificador heredado no se
 * presenta como una categoría de consumo en la interfaz.
 */
import type { RecommendationTierId } from '../household/tiers';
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

/** Rótulo único: los identificadores restantes son sólo compatibilidad interna. */
export function groupTitle(_tiers: RecommendationTierId[]): string {
  return 'Equipos seleccionados';
}

export function groupDescription(_tiers: RecommendationTierId[]): string {
  return 'Configuración evaluada para todos los equipos seleccionados en la vivienda.';
}
