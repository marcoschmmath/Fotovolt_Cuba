/**
 * Recomendador de kits como búsqueda con restricciones:
 *  1. se descartan sin simular las combinaciones eléctricamente inválidas;
 *  2. los candidatos se ordenan por menor almacenamiento AC utilizable;
 *  3. en cada uno se busca por bisección el menor número de paneles que cumple;
 *  4. se detiene cuando el siguiente candidato no puede mejorar el orden de capacidad.
 *
 * La optimalidad supone que añadir paneles nunca empeora el cumplimiento (lo
 * vigila una prueba contra fuerza bruta). El kit devuelto siempre se ha
 * simulado y cumple, se cumpla o no esa suposición.
 *
 * Los tres niveles forman una escalera estricta: cada kit debe crecer al menos
 * un 10 % en inversor, batería o campo FV, sin reducir ninguna de las otras
 * magnitudes. Si el catálogo no permite un crecimiento físico real, el nivel
 * superior se informa como no disponible; no se recicla otro modelo del mismo tamaño.
 */

import type { BatterySpec, DesignParams, PanelSpec } from '../core/types';
import type { HouseholdProfile } from '../household/types';
import { TIER_IDS, householdForTier, type RecommendationTierId } from '../household/tiers';
import { applianceVoltageRequirements, checkInverterCompatibility, type TechnicalVerificationStatus } from '../calculator/inverter';
import { electricalDemand, householdEnergySummary } from '../calculator/loads';
import { batteryPack } from '../calculator/battery';
import { effectiveInverterEfficiency } from '../simulator/bridge';
import { GRID_RETURN_WINDOW_HOURS } from '../simulator/gridScenarios';
import { createCandidateGenerator, RECOMMENDER_LIMITS, type Candidate, type CatalogInput } from './candidateGeneration';
import { assessBlackout, createRequirement, type BlackoutAssessment, type Kit } from './meets';
import { kitPrice } from './kitPrice';

export { electricalCandidates, RECOMMENDER_LIMITS, type Candidate, type CatalogInput } from './candidateGeneration';

export interface RecommendedKit extends Kit {
  status: TechnicalVerificationStatus;
  /** Precio total de los equipos cuando todos tienen precio en la misma moneda. */
  price?: { amount: number; currency: 'USD' | 'CUP' };
  /** Baterías con los mismos datos eléctricos, intercambiables en este kit. */
  equivalentBatteries: BatterySpec[];
  /** Diagnóstico orientativo de equilibrio; nunca sustituye la simulación obligatoria. */
  batteryBalance?: BatteryBalanceAssessment;
  /** Prueba independiente de 24 h continuas sin red, siempre calculada. */
  blackoutAssessment?: BlackoutAssessment;
}

export const BATTERY_STORAGE_REFERENCE = { minimum: 1 / 3, maximum: 2 } as const;

export interface BatteryBalanceAssessment {
  /** Energía AC aproximada entregable dentro del SOC utilizable (kWh). */
  usableAcStorageKwh: number;
  /** Demanda nocturna de referencia multiplicada por la autonomía solicitada (kWh). */
  targetNightKwh: number;
  /** `usableAcStorageKwh / targetNightKwh`; null cuando no hay demanda nocturna. */
  nightStorageRatio: number | null;
  /** Energía diaria aproximada del campo PV, después de la eficiencia del sistema. */
  estimatedPvDailyKwh: number;
  /** Aporte AC→DC máximo estimado durante la ventana diaria de red (kWh). */
  estimatedGridChargeDailyKwh: number;
  /** Energía que aún debe aportar PV tras descontar el cargador AC (kWh). */
  requiredPvDailyKwh: number;
  /** `estimatedPvDailyKwh / requiredPvDailyKwh`; null si no hay demanda. */
  dailyPvRatio: number | null;
  withinStorageReference: boolean;
  enoughEstimatedDailyPv: boolean;
  preferred: boolean;
}

export interface Recommendation {
  tier: RecommendationTierId;
  /** Primera opción compatible, conservada por compatibilidad con consumidores existentes. */
  kit: RecommendedKit | null;
  /** Frontera de configuraciones no dominadas por cantidad de módulos. */
  compatibleKits?: RecommendedKit[];
  /** Motivo cuando no hay kit. */
  reason: string | null;
  /** Equipos de la casa que este nivel no incluye. */
  excluded: string[];
  simulations: number;
}

// Las plantillas genéricas y los equipos copiados de una oferta no se recomiendan.
const usable = (item: { id: string; isReference?: boolean }) => !item.isReference && !item.id.startsWith('oferta-');

export function eligibleCatalog(catalog: CatalogInput): CatalogInput {
  const positive = (value: number | undefined): boolean =>
    typeof value === 'number' && Number.isFinite(value) && value > 0;

  const completePanel = (panel: PanelSpec) =>
    usable(panel) &&
    [panel.powerW, panel.vmppV, panel.imppA, panel.vocV, panel.iscA, panel.noct]
      .every(positive) &&
    Number.isFinite(panel.tempCoeffVoc) && Number.isFinite(panel.tempCoeffPmpp);

  const completeBattery = (battery: BatterySpec) =>
    usable(battery) &&
    [battery.nominalKwh, battery.nominalV, battery.capacityAh, battery.maxChargeW,
      battery.maxDischargeW, battery.maxDischargeA, battery.dod, battery.chargeEff,
      battery.dischargeEff].every(positive) &&
    battery.dod <= 1 && battery.chargeEff <= 1 && battery.dischargeEff <= 1 &&
    Boolean(battery.chemistry?.trim());

  const completeInverter = (inverter: CatalogInput['inverters'][number]) =>
    usable(inverter) &&
    [inverter.ratedW, inverter.surgeW, inverter.surgeSeconds, inverter.efficiency,
      inverter.maxPvInputW, inverter.maxPvVoltageV, inverter.batteryVoltageV,
      inverter.maxChargeA, inverter.maxPvChargeA, inverter.maxDischargeA]
      .every(positive) &&
    inverter.efficiency <= 1 &&
    ((inverter.gridChargerW ?? 0) > 0 || (inverter.gridChargerA ?? 0) > 0);

  const mpptComplete = (inverter: CatalogInput['inverters'][number]) =>
    Array.isArray(inverter.mppt) && inverter.mppt.length > 0 &&
    inverter.mppt.every((mppt) =>
      [mppt.maxVoltageV, mppt.minVoltageV, mppt.maxCurrentA, mppt.maxPowerW]
        .every(positive) &&
      mppt.maxVoltageV > mppt.minVoltageV,
    );

  return {
    panels: catalog.panels.filter(completePanel),
    batteries: catalog.batteries.filter(completeBattery),
    inverters: catalog.inverters.filter((inverter) =>
      completeInverter(inverter) && mpptComplete(inverter) &&
      Array.isArray(inverter.acVoltages) && inverter.acVoltages.length > 0,
    ),
  };
}

function commonPriceCurrency(catalog: CatalogInput): 'USD' | 'CUP' | undefined {
  const all = [...catalog.panels, ...catalog.batteries, ...catalog.inverters];
  const currency = all[0]?.currency;
  return currency && all.every((item) => (item.price ?? 0) > 0 && item.currency === currency)
    ? currency
    : undefined;
}

/**
 * Evalúa el equilibrio del banco y del campo FV. Son referencias de
 * dimensionamiento, no límites físicos: el veredicto obligatorio sigue
 * siendo la simulación exacta de los 24 horarios.
 */
export function assessBatteryBalance(
  household: HouseholdProfile,
  params: DesignParams,
  kit: Kit,
): BatteryBalanceAssessment {
  const energy = householdEnergySummary(household, params);
  const pack = batteryPack(kit.battery, kit.batteryCount, params);
  const inverterEfficiency = effectiveInverterEfficiency(kit.inverter, params);
  const usableAcStorageKwh = pack.usableKwh * pack.dischargeEff * inverterEfficiency;
  const targetNightKwh = energy.nightKwh * Math.max(0, params.autonomyDays);
  const nightStorageRatio = targetNightKwh > 0 ? usableAcStorageKwh / targetNightKwh : null;
  const withinStorageReference = nightStorageRatio === null || (
    nightStorageRatio >= BATTERY_STORAGE_REFERENCE.minimum - 1e-9 &&
    nightStorageRatio <= BATTERY_STORAGE_REFERENCE.maximum + 1e-9
  );

  // Para entregar de nuevo la energía nocturna en AC, el banco debe reponer
  // E_n/(η_descarga·η_inversor·η_carga). Los paneles y el cargador AC pueden
  // aportar simultáneamente; se descuenta una estimación conservadora del
  // aporte AC disponible durante la ventana diaria de red (3 h). La
  // simulación horaria, no esta aproximación, decide la factibilidad real.
  const rechargeEfficiency = pack.dischargeEff * inverterEfficiency * pack.chargeEff;
  const rechargeKwh = energy.nightKwh > 0
    ? energy.nightKwh / Math.max(0.1, rechargeEfficiency)
    : 0;
  const safetyFactor = Math.max(0, params.safetyFactor);
  const combinedChargeLimitW = Math.min(
    pack.maxChargeW,
    Math.max(0, kit.inverter.maxChargeA) * Math.max(0, kit.battery.nominalV),
  );
  const chargerEfficiency = params.chargerEfficiency > 0 && params.chargerEfficiency <= 1
    ? params.chargerEfficiency : 0.95;
  const gridAcInputLimitW = Math.max(0, Math.min(
    params.gridMaxPowerW,
    kit.inverter.gridChargerW && kit.inverter.gridChargerW > 0 ? kit.inverter.gridChargerW : Number.POSITIVE_INFINITY,
    kit.inverter.gridChargerA && kit.inverter.gridChargerA > 0
      ? kit.inverter.gridChargerA * kit.battery.nominalV / chargerEfficiency
      : Number.POSITIVE_INFINITY,
  ));
  const gridDcCurrentLimitW = kit.inverter.gridChargerA && kit.inverter.gridChargerA > 0
    ? kit.inverter.gridChargerA * kit.battery.nominalV
    : Number.POSITIVE_INFINITY;
  const hasGridCharger = Boolean(
    (kit.inverter.gridChargerW && kit.inverter.gridChargerW > 0) ||
    (kit.inverter.gridChargerA && kit.inverter.gridChargerA > 0),
  );
  const estimatedGridChargeDailyKwh = hasGridCharger
    ? Math.min(combinedChargeLimitW, pack.maxChargeW, gridDcCurrentLimitW, gridAcInputLimitW * chargerEfficiency)
      * GRID_RETURN_WINDOW_HOURS / 1000 * pack.chargeEff
    : 0;
  const requiredPvDailyKwh = Math.max(0, (energy.dayKwh + rechargeKwh) * safetyFactor - estimatedGridChargeDailyKwh);
  const estimatedPvDailyKwh =
    (kit.panelCount * kit.panel.powerW / 1000) * Math.max(0, params.hsp) * Math.max(0, params.systemEfficiency);
  const dailyPvRatio = requiredPvDailyKwh > 0 ? estimatedPvDailyKwh / requiredPvDailyKwh : null;
  const enoughEstimatedDailyPv = dailyPvRatio === null || dailyPvRatio >= 1 - 1e-9;

  return {
    usableAcStorageKwh,
    targetNightKwh,
    nightStorageRatio,
    estimatedPvDailyKwh,
    estimatedGridChargeDailyKwh,
    requiredPvDailyKwh,
    dailyPvRatio,
    withinStorageReference,
    enoughEstimatedDailyPv,
    preferred: withinStorageReference && enoughEstimatedDailyPv,
  };
}

/**
 * Orden heurístico para recorrer candidatos con rapidez. No decide por sí
 * solo qué configuraciones se recomiendan: la selección final conserva toda
 * la frontera de Pareto por cantidad de paneles, baterías e inversores.
 */
export function createKitSelectionPriority(catalog: CatalogInput, params: DesignParams): (kit: Kit) => number {
  const maxPvW = Math.max(...catalog.panels.map((panel) => panel.powerW), 0) * RECOMMENDER_LIMITS.maxPanels;
  const maxInverterW = Math.max(...catalog.inverters.map((inverter) => inverter.ratedW), 0);
  const batteryCountWeight = RECOMMENDER_LIMITS.maxBatteries + 1;
  const lowerElectricalSpan = (maxInverterW + 1) * batteryCountWeight;
  const panelCountWeight = lowerElectricalSpan + 1;
  const lowerPanelSpan = RECOMMENDER_LIMITS.maxPanels * panelCountWeight + lowerElectricalSpan;
  const pvWeight = lowerPanelSpan + 1;
  const batteryWeight = (maxPvW + 1) * pvWeight + lowerPanelSpan;
  return (kit) => {
    const pack = batteryPack(kit.battery, kit.batteryCount, params);
    const usableAcWh = Math.round(
      pack.usableKwh * pack.dischargeEff * effectiveInverterEfficiency(kit.inverter, params) * 1000,
    );
    const pvW = kit.panelCount * kit.panel.powerW;
    return usableAcWh * batteryWeight + pvW * pvWeight +
      kit.panelCount * panelCountWeight +
      kit.inverter.ratedW * batteryCountWeight + kit.batteryCount;
  };
}

/** Cantidades físicas comparadas por separado; el kit actual contiene un inversor. */
export interface KitModuleCounts {
  panels: number;
  batteries: number;
  inverters: number;
}

export function kitModuleCounts(kit: Kit): KitModuleCounts {
  return { panels: kit.panelCount, batteries: kit.batteryCount, inverters: 1 };
}

/** Una opción domina a otra sólo si no usa más módulos de ninguna clase y usa menos de al menos una. */
export function dominatesModuleCounts(a: KitModuleCounts, b: KitModuleCounts): boolean {
  return a.panels <= b.panels &&
    a.batteries <= b.batteries &&
    a.inverters <= b.inverters &&
    (a.panels < b.panels || a.batteries < b.batteries || a.inverters < b.inverters);
}

/** Elimina kits dominados; conserva todas las alternativas no comparables y los empates de cantidades. */
export function paretoKitFrontier<T extends Kit>(kits: T[]): T[] {
  // Configuraciones con las mismas cantidades son equivalentes bajo este
  // criterio: se conserva un representante, no se multiplican tarjetas por SKU.
  const byCounts = new Map<string, T>();
  for (const kit of kits) {
    const counts = kitModuleCounts(kit);
    const key = [counts.panels, counts.batteries, counts.inverters].join('|');
    if (!byCounts.has(key)) byCounts.set(key, kit);
  }
  const values = [...byCounts.values()];
  return values.filter((candidate, index) =>
    !values.some((other, otherIndex) =>
      otherIndex !== index && dominatesModuleCounts(kitModuleCounts(other), kitModuleCounts(candidate)),
    ),
  );
}

export function recommendationKits(recommendation: Recommendation): RecommendedKit[] {
  if (!recommendation.kit) return [];
  return recommendation.compatibleKits?.length
    ? recommendation.compatibleKits
    : [recommendation.kit];
}

const batterySignature = (b: BatterySpec, priced: boolean) =>
  [b.chemistry, b.capacityAh, b.nominalKwh, b.nominalV, b.maxChargeW, b.maxDischargeW, b.maxDischargeA, b.dod, b.chargeEff, b.dischargeEff, priced ? b.price : ''].join('|');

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
 * Aumento mínimo (relativo) en al menos una magnitud física para llamar
 * «mayor» a un kit: inversor, batería o campo FV.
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

/** ¿Tiene `size` al menos `step` más inversor, batería o paneles que `floor`? */
const grewBy = (size: KitSize, floor: KitSize, step: number): boolean =>
  size.inverterW >= floor.inverterW * (1 + step) - EPS ||
  size.batteryKwh >= floor.batteryKwh * (1 + step) - EPS ||
  size.pvW >= floor.pvW * (1 + step) - EPS;

/**
 * ¿`kit` es mayor que `floor`? Sin menos en ninguna magnitud (inversor,
 * batería, paneles) y con al menos `step` más en una de ellas.
 */
export function isLargerKit(kit: KitSize, floor: KitSize, step: number = MIN_SIZE_STEP): boolean {
  return notSmaller(kit, floor) && kit.pvW >= floor.pvW - EPS && grewBy(kit, floor, step);
}

interface Floor {
  size: KitSize;
  /** Aumento relativo mínimo en una magnitud física, sin reducir las restantes. */
  step: number;
}

/**
 * Encuentra la frontera de Pareto de las configuraciones que cumplen.
 *
 * Para cada combinación de modelos se busca por bisección su menor número
 * de paneles válido. Cualquier cantidad mayor del mismo conjunto de equipos
 * queda dominada. Se conservan ambos kits cuando uno ahorra paneles y el otro
 * baterías (o cuando las cantidades empatan pero los modelos son distintos).
 */
function bestByCapacity(
  candidates: Candidate[],
  priority: (kit: Kit) => number,
  check: ReturnType<typeof createRequirement>['check'],
  floor?: Floor,
): Array<{ kit: Kit; powerStatus: 'verified' | 'partial' }> {
  const frontier: Array<{ kit: Kit; powerStatus: 'verified' | 'partial' }> = [];
  const ordered = [...candidates].sort((a, b) =>
    a.panelCounts[0] - b.panelCounts[0] ||
    a.base.batteryCount - b.base.batteryCount ||
    a.lowerBound - b.lowerBound,
  );

  for (const candidate of ordered) {
    const { base, panelCounts } = candidate;
    if (floor && !notSmaller(baseSize(base), floor.size)) continue;
    const counts = panelCounts.filter((panelCount) => {
      if (!floor) return true;
      const size: KitSize = {
        ...baseSize(base),
        pvW: panelCount * base.panel.powerW,
      };
      return size.pvW >= floor.size.pvW - EPS &&
        (floor.step <= 0 || grewBy(size, floor.size, floor.step));
    });
    if (!counts.length) continue;

    // Si una opción ya encontrada domina incluso el límite inferior de este
    // candidato, ningún número de paneles de esta combinación podrá entrar
    // en la frontera.
    const lowerBoundKit = { ...base, panelCount: counts[0] };
    if (frontier.some(({ kit }) =>
      dominatesModuleCounts(kitModuleCounts(kit), kitModuleCounts(lowerBoundKit)),
    )) continue;

    const high = counts.length - 1;
    if (check({ ...base, panelCount: counts[high] }) === 'fails') continue;
    let low = 0;
    let upper = high;
    while (low < upper) {
      const middle = (low + upper) >> 1;
      if (check({ ...base, panelCount: counts[middle] }) === 'fails') low = middle + 1;
      else upper = middle;
    }
    const kit = { ...base, panelCount: counts[low] };
    const powerStatus = check(kit);
    if (powerStatus === 'fails') continue;

    const equivalentIndex = frontier.findIndex(({ kit: existing }) => {
      const a = kitModuleCounts(existing);
      const b = kitModuleCounts(kit);
      return a.panels === b.panels && a.batteries === b.batteries && a.inverters === b.inverters;
    });
    if (equivalentIndex >= 0) {
      // Empate en cantidades: se conserva la opción más ajustada al tamaño
      // eléctrico necesario, sin presentarla como superior por accesorios
      // cuyo costo todavía no está en el catálogo.
      if (priority(kit) >= priority(frontier[equivalentIndex].kit)) continue;
      frontier.splice(equivalentIndex, 1);
    }

    if (frontier.some(({ kit: existing }) =>
      dominatesModuleCounts(kitModuleCounts(existing), kitModuleCounts(kit)),
    )) continue;

    for (let index = frontier.length - 1; index >= 0; index -= 1) {
      if (dominatesModuleCounts(kitModuleCounts(kit), kitModuleCounts(frontier[index].kit))) {
        frontier.splice(index, 1);
      }
    }
    frontier.push({ kit, powerStatus });
  }

  return frontier.sort((a, b) =>
    a.kit.panelCount - b.kit.panelCount ||
    a.kit.batteryCount - b.kit.batteryCount ||
    a.kit.inverter.ratedW - b.kit.inverter.ratedW,
  );
}

export interface RecommendOptions {
  /** Kits del nivel anterior: el nuevo debe superar el tamaño de todos ellos. */
  previous?: Kit | Kit[];
}

export function recommend(
  household: HouseholdProfile,
  catalog: CatalogInput,
  params: DesignParams,
  tier: RecommendationTierId,
  options: RecommendOptions = {},
): Recommendation {
  return recommendTier(household, catalog, params, tier, options, createCandidateGenerator(params));
}

function recommendTier(
  household: HouseholdProfile,
  catalog: CatalogInput,
  params: DesignParams,
  tier: RecommendationTierId,
  options: RecommendOptions,
  generate: ReturnType<typeof createCandidateGenerator>,
): Recommendation {
  const profile = householdForTier(household, tier);
  const included = new Set(profile.appliances.map((a) => a.id));
  const excluded = household.appliances.filter((a) => !included.has(a.id)).map((a) => a.name);
  const none = (reason: string, simulations = 0): Recommendation => ({ tier, kit: null, reason, excluded, simulations });

  const voltageRequirements = applianceVoltageRequirements(profile.appliances);
  if (voltageRequirements.unassignedVoltageCount > 0) {
    return none('Selecciona 110 V o 220 V en todos los equipos antes de recomendar un inversor.');
  }

  if (!(householdEnergySummary(profile, params).dailyKwh > 0)) {
    return none('Ningún equipo de tu casa entra en este nivel.');
  }
  const eligible = eligibleCatalog(catalog);
  // Límites de tamaño de cada escalón: esencial hasta 1 kW y casa normal
  // hasta 5 kW. El nivel de apagón puede crecer más si la demanda lo exige.
  // Son topes de clasificación, no sustituyen la comprobación eléctrica.
  const maxInverterW = tier === 'essential' ? 1000 : tier === 'normal' ? 5000 : Infinity;
  const tierCatalog = {
    ...eligible,
    inverters: eligible.inverters.filter((inverter) => inverter.ratedW <= maxInverterW),
  };
  if (!tierCatalog.panels.length || !tierCatalog.batteries.length || !tierCatalog.inverters.length) {
    if (tierCatalog.inverters.length === 0 && eligible.inverters.length > 0) {
      return none(tier === 'essential'
        ? 'No hay inversores de 1 kW o menos en el catálogo para cubrir lo imprescindible.'
        : tier === 'normal'
          ? 'No hay inversores de hasta 5 kW en el catálogo para cubrir la casa normal.'
          : 'Faltan inversores con datos completos en el catálogo.');
    }
    return none('Faltan equipos con datos completos en el catálogo.');
  }
  const currency = commonPriceCurrency(tierCatalog);
  const priority = createKitSelectionPriority(tierCatalog, params);
  const groups = new Map<string, BatterySpec[]>();
  for (const battery of eligible.batteries) {
    const key = batterySignature(battery, Boolean(currency));
    groups.set(key, [...(groups.get(key) ?? []), battery]);
  }
  const batteries = [...groups.values()].map((group) => group[0]);
  const candidates = generate(profile, { ...tierCatalog, batteries }, priority);
  if (!candidates.length) {
    return none('Ningún inversor del catálogo admite a la vez la potencia de tus equipos, la batería y los paneles.');
  }

  const { check, stats } = createRequirement(profile, params, tier === 'blackout');
  const balanceCache = new Map<string, BatteryBalanceAssessment>();
  const balanceOf = (kit: Kit) => {
    const key = [kit.panel.id, kit.panelCount, kit.battery.id, kit.batteryCount, kit.inverter.id].join('|');
    const cached = balanceCache.get(key);
    if (cached) return cached;
    const assessment = assessBatteryBalance(profile, params, kit);
    balanceCache.set(key, assessment);
    return assessment;
  };
  // Primera pasada: sólo candidatos equilibrados que además superan TODOS los
  // escenarios. Segunda pasada: si no existe ninguno, se permite un candidato
  // físicamente válido, que llevará una advertencia de equilibrio en la UI.
  const balancedCheck: typeof check = (kit) => balanceOf(kit).preferred ? check(kit) : 'fails';

  // La escalera sigue creciendo respecto al kit de referencia anterior.
  // Entre las configuraciones que cumplen, se conserva la frontera de Pareto.
  const previousKits = options.previous
    ? Array.isArray(options.previous) ? options.previous : [options.previous]
    : [];
  const previousSizes = previousKits.map(kitSize);
  // El siguiente nivel debe superar todas las alternativas del anterior,
  // no sólo la primera que se haya elegido para destacarla en la interfaz.
  const floorSize = previousSizes.length ? {
    inverterW: Math.max(...previousSizes.map((size) => size.inverterW)),
    batteryKwh: Math.max(...previousSizes.map((size) => size.batteryKwh)),
    pvW: Math.max(...previousSizes.map((size) => size.pvW)),
  } : null;
  const strictFloor: Floor | undefined = floorSize
    ? { size: floorSize, step: MIN_SIZE_STEP }
    : undefined;
  let best: ReturnType<typeof bestByCapacity> = [];

  // Primero se buscan opciones equilibradas. Sólo si no existe ninguna se
  // permite una configuración válida con advertencia de equilibrio.
  const searches: Array<{ check: typeof check; floor?: Floor }> = floorSize
    ? [
        { check: balancedCheck, floor: strictFloor },
        { check, floor: strictFloor },
      ]
    : [
        { check: balancedCheck },
        { check },
      ];
  for (const search of searches) {
    best = bestByCapacity(candidates, priority, search.check, search.floor);
    if (best.length) break;
  }

  if (!best.length) {
    return none(
      options.previous
        ? 'No hay una combinación compatible para este nivel que mantenga o aumente el tamaño del kit anterior.'
        : `Con este catálogo, hasta ${RECOMMENDER_LIMITS.maxPanels} paneles y ${RECOMMENDER_LIMITS.maxBatteries} baterías no alcanzan.`,
      stats.simulations,
    );
  }

  const { continuousW, peakW } = electricalDemand(profile, params);
  const compatibleKits: RecommendedKit[] = best.map(({ kit, powerStatus }) => {
    const batteryBalance = balanceOf(kit);
    // La prueba de 24 h sin red se calcula para cada opción que llega a la interfaz.
    // Sólo el nivel blackout la usa como condición obligatoria de selección.
    const blackoutAssessment = assessBlackout(profile, params, kit);
    const { status: technicalStatus } = checkInverterCompatibility({
      ...kit, continuousW, peakW, ...voltageRequirements, params,
    });
    // Cualquier ficha sintética se presenta como parcial aunque todos sus campos
    // estén completos: valores inventados para prueba nunca equivalen a una
    // verificación de fabricante.
    const hasSyntheticEquipment = Boolean(kit.panel.isDemo || kit.battery.isDemo || kit.inverter.isDemo);
    const status = hasSyntheticEquipment || powerStatus !== 'verified'
      ? 'partial'
      : technicalStatus;
    return {
      ...kit,
      status,
      price: kitPrice(kit),
      equivalentBatteries: (groups.get(batterySignature(kit.battery, Boolean(currency))) ?? []).slice(1),
      batteryBalance,
      blackoutAssessment,
    };
  });
  return {
    tier,
    kit: compatibleKits[0],
    compatibleKits,
    reason: null,
    excluded,
    simulations: stats.simulations,
  };
}

/** Todas las opciones del último nivel disponible, para mantener la escalera completa. */
export function lastKits(results: Recommendation[]): RecommendedKit[] {
  for (let index = results.length - 1; index >= 0; index -= 1) {
    const kits = recommendationKits(results[index]);
    if (kits.length) return kits;
  }
  return [];
}

/** Primera opción del último nivel; se conserva para consumidores que necesitan una sola. */
export function lastKit(results: Recommendation[]): RecommendedKit | undefined {
  return lastKits(results)[0];
}

/**
 * Secuencia incremental para calcular un nivel por turno del navegador sin
 * regenerar las combinaciones eléctricas en cada nivel. `next()` devuelve
 * undefined después del último nivel.
 */
export function createRecommendationSequence(
  household: HouseholdProfile,
  catalog: CatalogInput,
  params: DesignParams,
  initialPrevious?: Kit,
  tiers: readonly RecommendationTierId[] = TIER_IDS,
): { next: () => Recommendation | undefined } {
  const results: Recommendation[] = [];
  const generate = createCandidateGenerator(params);
  return {
    next: () => {
      const tier = tiers[results.length];
      if (!tier) return undefined;
      const result = recommendTier(
        household,
        catalog,
        params,
        tier,
        { previous: lastKits(results).length ? lastKits(results) : initialPrevious },
        generate,
      );
      results.push(result);
      return result;
    },
  };
}

/** Los tres niveles en orden, cada uno mayor que el anterior. */
export function recommendAll(household: HouseholdProfile, catalog: CatalogInput, params: DesignParams): Recommendation[] {
  const sequence = createRecommendationSequence(household, catalog, params);
  const results: Recommendation[] = [];
  let next = sequence.next();
  while (next) {
    results.push(next);
    next = sequence.next();
  }
  return results;
}
