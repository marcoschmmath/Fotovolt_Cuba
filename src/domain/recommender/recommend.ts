/**
 * Recomendador de kits como búsqueda con restricciones:
 *  1. se descartan sin simular las combinaciones eléctricamente inválidas;
 *  2. los candidatos (panel, batería, inversor, nº de baterías) se ordenan por
 *     su coste mínimo posible;
 *  3. en cada uno se busca por bisección el menor número de paneles que cumple;
 *  4. se para cuando el siguiente candidato ya no puede ser más barato.
 *
 * La optimalidad supone que añadir paneles nunca empeora el cumplimiento (lo
 * vigila una prueba contra fuerza bruta). El kit devuelto siempre se ha
 * simulado y cumple, se cumpla o no esa suposición.
 */

import type { BatterySpec, DesignParams, InverterSpec, PanelSpec } from '../core/types';
import type { HouseholdProfile } from '../household/types';
import { householdForTier, type RecommendationTierId } from '../household/tiers';
import { checkInverterCompatibility, type TechnicalVerificationStatus } from '../calculator/inverter';
import { checkBalancedArrayConfiguration } from '../calculator/pv';
import { electricalDemand } from '../calculator/loads';
import { createRequirement, type Kit } from './meets';

export const RECOMMENDER_LIMITS = { maxPanels: 30, maxBatteries: 8 };

export interface CatalogInput {
  panels: PanelSpec[];
  batteries: BatterySpec[];
  inverters: InverterSpec[];
}

export interface RecommendedKit extends Kit {
  status: TechnicalVerificationStatus;
  /** Precio total sólo si todo el catálogo utilizable tiene precio en una misma moneda. */
  price?: { amount: number; currency: 'USD' | 'CUP' };
  /** Baterías con los mismos datos eléctricos, intercambiables en este kit. */
  equivalentBatteries: BatterySpec[];
}

export interface Recommendation {
  tier: RecommendationTierId;
  kit: RecommendedKit | null;
  /** Motivo cuando no hay kit. */
  reason: string | null;
  /** Equipos de la casa que este nivel no incluye. */
  excluded: string[];
  simulations: number;
}

// Las plantillas genéricas y los equipos copiados de una oferta no se recomiendan.
const usable = (item: { id: string; isReference?: boolean }) => !item.isReference && !item.id.startsWith('oferta-');

export function eligibleCatalog(catalog: CatalogInput): CatalogInput {
  return {
    panels: catalog.panels.filter((p) => usable(p) && p.powerW > 0 && p.vocV > 0 && p.vmppV > 0 && p.iscA > 0),
    batteries: catalog.batteries.filter((b) => usable(b) && b.nominalKwh > 0 && b.nominalV > 0),
    inverters: catalog.inverters.filter((i) => usable(i) && i.ratedW > 0 && i.surgeW > 0 && i.maxPvInputW > 0 && i.batteryVoltageV > 0),
  };
}

function pricing(catalog: CatalogInput): { currency?: 'USD' | 'CUP'; cost: (kit: Kit) => number } {
  const all = [...catalog.panels, ...catalog.batteries, ...catalog.inverters];
  const currency = all[0]?.currency;
  if (currency && all.every((item) => (item.price ?? 0) > 0 && item.currency === currency)) {
    return { currency, cost: (k) => k.panelCount * k.panel.price! + k.batteryCount * k.battery.price! + k.inverter.price! };
  }
  // Sin precios completos se ordena por TAMAÑO con pesos relativos internos.
  // No son precios y nunca se muestran.
  return { cost: (k) => k.panelCount * k.panel.powerW * 0.25 + k.batteryCount * k.battery.nominalKwh * 250 + k.inverter.ratedW * 0.18 };
}

const batterySignature = (b: BatterySpec, priced: boolean) =>
  [b.nominalKwh, b.nominalV, b.maxChargeW, b.maxDischargeW, b.dod, b.chargeEff, b.dischargeEff, priced ? b.price : ''].join('|');

export interface Candidate {
  base: Omit<Kit, 'panelCount'>;
  /** Cantidades de paneles eléctricamente válidas, de menor a mayor. */
  panelCounts: number[];
  lowerBound: number;
}

/** Fase sin simulación: combinaciones que superan las comprobaciones eléctricas. */
export function electricalCandidates(
  household: HouseholdProfile,
  catalog: CatalogInput,
  params: DesignParams,
  cost: (kit: Kit) => number,
): Candidate[] {
  const { continuousW, peakW } = electricalDemand(household, params);
  const candidates: Candidate[] = [];
  const arrays = new Map<string, boolean>();
  for (const panel of catalog.panels) {
    for (const inverter of catalog.inverters) {
      for (const battery of catalog.batteries) {
        for (let batteryCount = 1; batteryCount <= RECOMMENDER_LIMITS.maxBatteries; batteryCount += 1) {
          const panelCounts: number[] = [];
          for (let panelCount = 1; panelCount <= RECOMMENDER_LIMITS.maxPanels; panelCount += 1) {
            const key = `${panel.id}|${inverter.id}|${panelCount}`;
            let connectable = arrays.get(key);
            if (connectable === undefined) {
              connectable = checkBalancedArrayConfiguration(panel, inverter, panelCount, params).status === 'verified';
              arrays.set(key, connectable);
            }
            if (!connectable) continue;
            const check = checkInverterCompatibility({
              inverter, battery, panel, panelCount, batteryCount, continuousW, peakW, voltage: household.voltage, params,
            });
            if (check.compatible) panelCounts.push(panelCount);
          }
          if (!panelCounts.length) continue;
          const base = { panel, inverter, battery, batteryCount };
          candidates.push({ base, panelCounts, lowerBound: cost({ ...base, panelCount: panelCounts[0] }) });
        }
      }
    }
  }
  return candidates.sort((a, b) => a.lowerBound - b.lowerBound);
}

export function recommend(
  household: HouseholdProfile,
  catalog: CatalogInput,
  params: DesignParams,
  tier: RecommendationTierId,
): Recommendation {
  const profile = householdForTier(household, tier);
  const included = new Set(profile.appliances.map((a) => a.id));
  const excluded = household.appliances.filter((a) => !included.has(a.id)).map((a) => a.name);
  const none = (reason: string, simulations = 0): Recommendation => ({ tier, kit: null, reason, excluded, simulations });

  if (!profile.appliances.some((a) => a.quantity > 0 && a.hoursPerDay > 0)) {
    return none('Ningún equipo de tu casa entra en este nivel.');
  }
  const eligible = eligibleCatalog(catalog);
  if (!eligible.panels.length || !eligible.batteries.length || !eligible.inverters.length) {
    return none('Faltan equipos con datos completos en el catálogo.');
  }
  const { cost, currency } = pricing(eligible);
  const groups = new Map<string, BatterySpec[]>();
  for (const battery of eligible.batteries) {
    const key = batterySignature(battery, Boolean(currency));
    groups.set(key, [...(groups.get(key) ?? []), battery]);
  }
  const batteries = [...groups.values()].map((group) => group[0]);
  const candidates = electricalCandidates(profile, { ...eligible, batteries }, params, cost);
  if (!candidates.length) {
    return none('Ningún inversor del catálogo admite a la vez la potencia de tus equipos, la batería y los paneles.');
  }

  const { meets, stats } = createRequirement(profile, params, tier === 'blackout');
  let best: Kit | null = null;
  let bestCost = Infinity;
  for (const { base, panelCounts, lowerBound } of candidates) {
    if (lowerBound >= bestCost) break;
    const counts = panelCounts.filter((panelCount) => cost({ ...base, panelCount }) < bestCost);
    if (!counts.length || !meets({ ...base, panelCount: counts[counts.length - 1] })) continue;
    let low = 0;
    let high = counts.length - 1; // `counts[high]` siempre es un número que cumple
    while (low < high) {
      const middle = (low + high) >> 1;
      if (meets({ ...base, panelCount: counts[middle] })) high = middle;
      else low = middle + 1;
    }
    best = { ...base, panelCount: counts[high] };
    bestCost = cost(best);
  }

  if (!best) {
    return none(
      `Con este catálogo, hasta ${RECOMMENDER_LIMITS.maxPanels} paneles y ${RECOMMENDER_LIMITS.maxBatteries} baterías no alcanzan.`,
      stats.simulations,
    );
  }
  const { continuousW, peakW } = electricalDemand(profile, params);
  const { status } = checkInverterCompatibility({ ...best, continuousW, peakW, voltage: household.voltage, params });
  return {
    tier,
    kit: {
      ...best,
      status,
      price: currency ? { amount: bestCost, currency } : undefined,
      equivalentBatteries: (groups.get(batterySignature(best.battery, Boolean(currency))) ?? []).slice(1),
    },
    reason: null,
    excluded,
    simulations: stats.simulations,
  };
}
