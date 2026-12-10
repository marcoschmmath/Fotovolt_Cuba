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
 *
 * Los tres niveles forman una escalera: cada kit debe ser MÁS GRANDE que el
 * del nivel anterior (más inversor o más batería, y nunca menos de ninguna de
 * las dos ni de paneles). Los paneles se vuelven a calcular para el kit mayor.
 * Si el catálogo no ofrece nada mayor que funcione, el nivel repite el kit
 * anterior y la pantalla lo muestra una sola vez (ver `groups.ts`).
 */

import type { BatterySpec, DesignParams, InverterSpec, PanelSpec } from '../core/types';
import type { HouseholdProfile } from '../household/types';
import { TIER_IDS, householdForTier, type RecommendationTierId } from '../household/tiers';
import { checkInverterCompatibility, type TechnicalVerificationStatus } from '../calculator/inverter';
import { checkBalancedArrayConfiguration } from '../calculator/pv';
import { electricalDemand, householdEnergySummary } from '../calculator/loads';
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

/** Tamaño de un kit en las tres magnitudes que se comparan entre niveles. */
export interface KitSize {
  inverterW: number;
  batteryKwh: number;
  pvW: number;
}

export function kitSize(kit: Kit): KitSize {
  return {
    inverterW: kit.inverter.ratedW,
    batteryKwh: kit.batteryCount * kit.battery.nominalKwh,
    pvW: kit.panelCount * kit.panel.powerW,
  };
}

const EPS = 1e-6;

/**
 * Aumento mínimo (relativo) del inversor o de la batería para llamar «mayor» a
 * un kit. Evita escalones de cosmética (5,12 → 5,37 kWh) que en pantalla
 * parecerían el mismo kit. Con 0 basta cualquier aumento.
 */
export const MIN_SIZE_STEP = 0.1;

/** Inversor y batería de un candidato (los paneles se deciden después, por bisección). */
const baseSize = (base: Candidate['base']) => ({
  inverterW: base.inverter.ratedW,
  batteryKwh: base.batteryCount * base.battery.nominalKwh,
});

/** ¿`size` no es menor que `floor` en inversor ni en batería? */
const notSmaller = (size: { inverterW: number; batteryKwh: number }, floor: KitSize): boolean =>
  size.inverterW >= floor.inverterW - EPS && size.batteryKwh >= floor.batteryKwh - EPS;

/** ¿Tiene `size` al menos `step` más inversor o más batería que `floor`? */
const grewBy = (size: { inverterW: number; batteryKwh: number }, floor: KitSize, step: number): boolean =>
  size.inverterW >= floor.inverterW * (1 + step) - EPS || size.batteryKwh >= floor.batteryKwh * (1 + step) - EPS;

/**
 * ¿`kit` es mayor que `floor`? Sin menos en ninguna magnitud (inversor,
 * batería, paneles) y con al menos `step` más inversor o más batería.
 */
export function isLargerKit(kit: KitSize, floor: KitSize, step: number = MIN_SIZE_STEP): boolean {
  return notSmaller(kit, floor) && kit.pvW >= floor.pvW - EPS && grewBy(kit, floor, step);
}

interface Floor {
  size: KitSize;
  /** Aumento relativo mínimo de inversor o batería; 0 = basta con no ser menor. */
  step: number;
}

/** El kit más barato que cumple, con sus paneles mínimos; `floor` fija el tamaño mínimo. */
function cheapest(
  candidates: Candidate[],
  cost: (kit: Kit) => number,
  check: ReturnType<typeof createRequirement>['check'],
  floor?: Floor,
): { kit: Kit; powerStatus: 'verified' | 'partial' } | null {
  let best: { kit: Kit; powerStatus: 'verified' | 'partial' } | null = null;
  let bestCost = Infinity;
  for (const { base, panelCounts, lowerBound } of candidates) {
    if (lowerBound >= bestCost) break;
    if (floor) {
      const size = baseSize(base);
      if (!notSmaller(size, floor.size)) continue;
      if (floor.step > 0 && !grewBy(size, floor.size, floor.step)) continue;
    }
    const counts = panelCounts.filter(
      (panelCount) =>
        cost({ ...base, panelCount }) < bestCost &&
        (!floor || panelCount * base.panel.powerW >= floor.size.pvW - EPS),
    );
    if (!counts.length) continue;
    let powerStatus = check({ ...base, panelCount: counts[counts.length - 1] });
    if (powerStatus === 'fails') continue;
    let low = 0;
    let high = counts.length - 1; // `counts[high]` siempre es un número que cumple
    while (low < high) {
      const middle = (low + high) >> 1;
      const status = check({ ...base, panelCount: counts[middle] });
      if (status === 'fails') low = middle + 1;
      else {
        high = middle;
        powerStatus = status;
      }
    }
    best = { kit: { ...base, panelCount: counts[high] }, powerStatus };
    bestCost = cost(best.kit);
  }
  return best;
}

export interface RecommendOptions {
  /**
   * Kit del nivel anterior. El kit devuelto es mayor que éste (más inversor o
   * más batería) siempre que el catálogo lo permita; si no, es el mismo kit.
   */
  previous?: Kit;
}

export function recommend(
  household: HouseholdProfile,
  catalog: CatalogInput,
  params: DesignParams,
  tier: RecommendationTierId,
  options: RecommendOptions = {},
): Recommendation {
  const profile = householdForTier(household, tier);
  const included = new Set(profile.appliances.map((a) => a.id));
  const excluded = household.appliances.filter((a) => !included.has(a.id)).map((a) => a.name);
  const none = (reason: string, simulations = 0): Recommendation => ({ tier, kit: null, reason, excluded, simulations });

  if (!(householdEnergySummary(profile, params).dailyKwh > 0)) {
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

  const { check, stats } = createRequirement(profile, params, tier === 'blackout');
  // Con kit anterior: 1.º el más barato que sea mayor (MIN_SIZE_STEP más inversor
  // o batería); 2.º si no hay, el más barato que no sea menor (suele ser el mismo
  // kit). Si tampoco existe, no se recomienda un nivel menor.
  const floorSize = options.previous ? kitSize(options.previous) : null;
  const best =
    floorSize
      ? cheapest(candidates, cost, check, { size: floorSize, step: MIN_SIZE_STEP }) ||
        cheapest(candidates, cost, check, { size: floorSize, step: 0 })
      : cheapest(candidates, cost, check);

  if (!best) {
    return none(
      options.previous
        ? 'No hay una combinación compatible para este nivel que mantenga o aumente el tamaño del kit anterior.'
        : `Con este catálogo, hasta ${RECOMMENDER_LIMITS.maxPanels} paneles y ${RECOMMENDER_LIMITS.maxBatteries} baterías no alcanzan.`,
      stats.simulations,
    );
  }
  const { kit, powerStatus } = best;
  const { continuousW, peakW } = electricalDemand(profile, params);
  const { status: technicalStatus } = checkInverterCompatibility({ ...kit, continuousW, peakW, voltage: household.voltage, params });
  const status = technicalStatus === 'verified' && powerStatus !== 'verified' ? 'partial' : technicalStatus;
  return {
    tier,
    kit: {
      ...kit,
      status,
      price: currency ? { amount: cost(kit), currency } : undefined,
      equivalentBatteries: (groups.get(batterySignature(kit.battery, Boolean(currency))) ?? []).slice(1),
    },
    reason: null,
    excluded,
    simulations: stats.simulations,
  };
}

/** Último kit encontrado: el punto de partida del nivel siguiente. */
export function lastKit(results: Recommendation[]): RecommendedKit | undefined {
  for (let index = results.length - 1; index >= 0; index -= 1) {
    const kit = results[index].kit;
    if (kit) return kit;
  }
  return undefined;
}

/** Los tres niveles en orden, cada uno mayor que el anterior. */
export function recommendAll(household: HouseholdProfile, catalog: CatalogInput, params: DesignParams): Recommendation[] {
  const results: Recommendation[] = [];
  for (const tier of TIER_IDS) {
    results.push(recommend(household, catalog, params, tier, { previous: lastKit(results) }));
  }
  return results;
}
