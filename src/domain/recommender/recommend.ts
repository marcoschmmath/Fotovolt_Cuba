/**
 * Recomendador de kits como búsqueda con restricciones:
 *  1. se descartan sin simular las combinaciones eléctricamente inválidas;
 *  2. cada combinación busca por bisección su menor número de paneles que cumple;
 *  3. se conserva la frontera no dominada por potencia FV, batería AC útil,
 *     potencia nominal del inversor y coste cuando es comparable.
 *
 * La optimalidad supone que añadir paneles nunca empeora el cumplimiento (lo
 * vigila una prueba contra fuerza bruta). El kit devuelto siempre se ha
 * simulado y cumple, se cumpla o no esa suposición.
 *
 * Los niveles representan coberturas de cargas distintas. Cada uno se calcula
 * de forma independiente: un mismo kit puede cubrir varios niveles si supera
 * sus simulaciones. La autonomía sin red es una condición adicional opcional,
 * no una propiedad del nivel de cobertura.
 */

import type { BatterySpec, DesignParams, PanelSpec } from '../core/types';
import type { HouseholdProfile } from '../household/types';
import type { CubanProvince } from '../geography/provinces';
import { TIER_IDS, householdForTier, type RecommendationTierId } from '../household/tiers';
import { applianceVoltageRequirements, checkInverterCompatibility, type TechnicalVerificationStatus } from '../calculator/inverter';
import { electricalDemand, householdEnergySummary } from '../calculator/loads';
import { batteryPack } from '../calculator/battery';
import { COMMERCIAL_KITS, type CommercialKit } from '../catalog/commercialKits';
import { checkBalancedArrayConfiguration, createPvDailyYieldEstimator } from '../calculator/pv';
import { effectiveInverterEfficiency } from '../simulator/bridge';
import { GRID_RETURN_WINDOW_HOURS } from '../simulator/gridScenarios';
import { createCandidateGenerator, RECOMMENDER_LIMITS, type Candidate, type CatalogInput } from './candidateGeneration';
import { pvEnergySizing } from './pvSizing';
import { assessBlackout, createRequirement, type BlackoutAssessment, type Kit } from './meets';
import { kitPrices, type KitPriceOption } from './kitPrice';

export { electricalCandidates, RECOMMENDER_LIMITS, type Candidate, type CatalogInput } from './candidateGeneration';

export interface RecommendedKit extends Kit {
  status: TechnicalVerificationStatus;
  /** Precio único usado para Pareto sólo cuando hay una moneda comparable. */
  price?: { amount: number; currency: 'USD' | 'CUP' };
  /** Totales independientes por moneda, derivados de ofertas comerciales. */
  prices?: KitPriceOption[];
  /** Baterías con los mismos datos eléctricos, intercambiables en este kit. */
  equivalentBatteries: BatterySpec[];
  /** Diagnóstico orientativo de equilibrio; nunca sustituye la simulación obligatoria. */
  batteryBalance?: BatteryBalanceAssessment;
  /** Prueba independiente de 24 h continuas sin red, siempre calculada. */
  blackoutAssessment?: BlackoutAssessment;
}

/** HEURÍSTICA COMERCIAL: capacidad AC útil estándar máxima equivalente a un día de consumo. */
export const BATTERY_STORAGE_REFERENCE = { minimum: 0, maximum: 1 } as const;

export interface BatteryBalanceAssessment {
  /** Energía AC aproximada entregable dentro del SOC utilizable (kWh). */
  usableAcStorageKwh: number;
  /** Demanda nocturna de referencia multiplicada por la autonomía solicitada (kWh). */
  targetNightKwh: number;
  /** `usableAcStorageKwh / targetNightKwh`; diagnóstico específico de autonomía nocturna. */
  nightStorageRatio: number | null;
  /** Consumo energético total de una jornada, sin multiplicarlo por la autonomía (kWh). */
  targetDailyKwh: number;
  /** `usableAcStorageKwh / targetDailyKwh`; número de jornadas de consumo que almacena el banco. */
  dailyStorageRatio: number | null;
  /** Producción diaria DC estimada con el mismo modelo conservador que el simulador. */
  estimatedPvDailyDcKwh: number;
  /** Aporte AC→DC máximo estimado durante la ventana diaria de red (kWh). */
  estimatedGridChargeDailyKwh: number;
  /** Requisito DC para cubrir la energía diaria por la ruta directa (kWh en entrada FV). */
  dailyLoadPvRequirementKwh: number;
  /** Requisito DC para cargas diurnas y reposición nocturna (kWh en entrada FV). */
  batteryRecoveryPvRequirementKwh: number;
  /** Máximo de los dos requisitos DC; no descuenta aporte de red. */
  requiredPvDailyKwh: number;
  /** Mínimo energético de paneles antes de comprobar strings. */
  minimumPvPanelCount: number;
  /** `estimatedPvDailyDcKwh / requiredPvDailyKwh`; null si no hay demanda. */
  dailyPvRatio: number | null;
  withinStorageReference: boolean;
  enoughEstimatedDailyPv: boolean;
  preferred: boolean;
}

export interface Recommendation {
  tier: RecommendationTierId;
  /** Primera opción compatible, conservada por compatibilidad con consumidores existentes. */
  kit: RecommendedKit | null;
  /** Frontera no dominada por arquitectura: conserva opciones modulares y estaciones compatibles. */
  compatibleKits?: RecommendedKit[];
  /** Motivo cuando no hay kit. */
  reason: string | null;
  /** Equipos de la casa que este nivel no incluye. */
  excluded: string[];
  simulations: number;
  /** Ofertas comerciales completas que superaron simulación y frontera de Pareto para este nivel. */
  commercialKits?: CommercialKitRecommendation[];
}

export interface CommercialKitRecommendation {
  offer: CommercialKit;
  kit: RecommendedKit;
  tier: RecommendationTierId;
}

export interface CommercialKitEvaluation {
  recommendations: CommercialKitRecommendation[];
  simulations: number;
}

// Las plantillas genéricas y los equipos copiados de una oferta no se recomiendan.
const usable = (item: { id: string; isReference?: boolean }) => !item.isReference && !item.id.startsWith('oferta-');

/**
 * FILTRO DE CALIDAD DE DATOS DEL CATÁLOGO: sólo permite dimensionar modelos con
 * especificaciones mínimas conocidas. Que un modelo quede fuera por esta función
 * no demuestra incompatibilidad física; significa que la app no tiene datos
 * suficientes para verificarlo bajo la política actual.
 */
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

  const completeInverter = (inverter: CatalogInput['inverters'][number], allowUnknownSurgeDuration = false) =>
    usable(inverter) &&
    [inverter.ratedW, inverter.surgeW, ...(allowUnknownSurgeDuration ? [] : [inverter.surgeSeconds]), inverter.efficiency,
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

  const completePowerStation = (station: NonNullable<CatalogInput['powerStations']>[number]) =>
    usable(station) &&
    Boolean(station.brand?.trim() && station.model?.trim()) &&
    completeBattery(station.battery) &&
    completeInverter(station.inverter, station.provisionalSpecs === true) &&
    mpptComplete(station.inverter) &&
    Array.isArray(station.inverter.acVoltages) && station.inverter.acVoltages.length > 0;

  return {
    panels: catalog.panels.filter(completePanel),
    batteries: catalog.batteries.filter(completeBattery),
    inverters: catalog.inverters.filter((inverter) =>
      completeInverter(inverter) && mpptComplete(inverter) &&
      Array.isArray(inverter.acVoltages) && inverter.acVoltages.length > 0,
    ),
    powerStations: (catalog.powerStations ?? []).filter(completePowerStation),
  };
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
  const targetDailyKwh = energy.dailyKwh;
  const dailyStorageRatio = targetDailyKwh > 0 ? usableAcStorageKwh / targetDailyKwh : null;
  const withinStorageReference = dailyStorageRatio === null ||
    dailyStorageRatio <= BATTERY_STORAGE_REFERENCE.maximum + 1e-9;

  // La aportación del cargador de red se mantiene como dato informativo,
  // pero no rebaja el suelo energético que debe poder aportar el campo FV.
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

  const pvYield = createPvDailyYieldEstimator(kit.panel, kit.inverter, params);
  const pvSizing = pvEnergySizing(energy, kit.panel, kit.battery, kit.inverter, params, pvYield);
  const {
    dailyLoadPvRequirementKwh,
    batteryRecoveryPvRequirementKwh,
    requiredPvDailyKwh,
    minimumPanelCount: minimumPvPanelCount,
  } = pvSizing;
  const estimatedPvDailyDcKwh = pvYield.dailyDcKwh(kit.panelCount);
  const dailyPvRatio = requiredPvDailyKwh > 0 ? estimatedPvDailyDcKwh / requiredPvDailyKwh : null;
  const enoughEstimatedDailyPv = dailyPvRatio === null || dailyPvRatio >= 1 - 1e-9;

  return {
    usableAcStorageKwh,
    targetNightKwh,
    nightStorageRatio,
    targetDailyKwh,
    dailyStorageRatio,
    estimatedPvDailyDcKwh,
    estimatedGridChargeDailyKwh,
    dailyLoadPvRequirementKwh,
    batteryRecoveryPvRequirementKwh,
    requiredPvDailyKwh,
    minimumPvPanelCount,
    dailyPvRatio,
    withinStorageReference,
    enoughEstimatedDailyPv,
    preferred: withinStorageReference && enoughEstimatedDailyPv,
  };
}

/**
 * HEURÍSTICA DE ORDENACIÓN: prioriza en este orden menos almacenamiento AC útil,
 * menos potencia FV, menos paneles, menor potencia nominal de inversor y, al final,
 * menos baterías. Sólo ordena y deshace empates; la frontera independiente conserva
 * las opciones no dominadas. No representa un óptimo económico.
 */
export function createKitSelectionPriority(catalog: CatalogInput, params: DesignParams): (kit: Kit) => number {
  const maxPvW = Math.max(...catalog.panels.map((panel) => panel.powerW), 0) * RECOMMENDER_LIMITS.maxPanels;
  const maxInverterW = Math.max(
    ...catalog.inverters.map((inverter) => inverter.ratedW),
    ...(catalog.powerStations ?? []).map((station) => station.inverter.ratedW),
    0,
  );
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

/** Cantidades de módulos para información logística; no definen la dominancia. */
export interface KitModuleCounts {
  panels: number;
  batteries: number;
  inverters: number;
  powerStations: number;
}

export function kitModuleCounts(kit: Kit): KitModuleCounts {
  return {
    panels: kit.panelCount,
    // Los componentes internos no se contabilizan como productos separados.
    batteries: kit.powerStation ? 0 : kit.batteryCount,
    inverters: kit.powerStation ? 0 : 1,
    powerStations: kit.powerStation ? 1 : 0,
  };
}

/** Magnitudes comparables de la frontera, todas con sentido de minimización. */
export interface KitParetoMetrics {
  /** Potencia pico total instalada de los módulos FV (Wp). */
  pvWp: number;
  /** Energía AC útil entregable por el banco tras SOC mínimo y eficiencias (kWh). */
  usableBatteryAcKwh: number;
  /** Potencia AC continua nominal del inversor (W). */
  inverterContinuousW: number;
  /** Coste completo de paneles, baterías e inversor; ausente si no es comparable. */
  price?: { amount: number; currency: 'USD' | 'CUP' };
}

export function kitParetoMetrics(
  kit: Kit,
  params: DesignParams,
  price?: { amount: number; currency: 'USD' | 'CUP' },
): KitParetoMetrics {
  const pack = batteryPack(kit.battery, kit.batteryCount, params);
  return {
    pvWp: kit.panelCount * kit.panel.powerW,
    usableBatteryAcKwh: pack.usableKwh * pack.dischargeEff *
      effectiveInverterEfficiency(kit.inverter, params),
    inverterContinuousW: kit.inverter.ratedW,
    ...(price ? { price } : {}),
  };
}

function comparableOfferPrice(kit: Kit, offers: CatalogInput['offers'] = []) {
  const options = kitPrices(kit, offers ?? []);
  // Más de una moneda está disponible, pero ninguna tasa permite elegir
  // una como equivalente: se muestran ambas y no se comparan entre sí.
  return options.length === 1
    ? { amount: options[0].amount, currency: options[0].currency }
    : undefined;
}

const PARETO_EPSILON = 1e-8;
function metricTolerance(a: number, b: number): number {
  return PARETO_EPSILON * Math.max(1, Math.abs(a), Math.abs(b));
}
function noGreater(a: number, b: number): boolean {
  return a <= b + metricTolerance(a, b);
}
function strictlyLess(a: number, b: number): boolean {
  return a < b - metricTolerance(a, b);
}
function sameMetric(a: number, b: number): boolean {
  return Math.abs(a - b) <= metricTolerance(a, b);
}

function samePriceBasis(a: KitParetoMetrics, b: KitParetoMetrics): boolean {
  if (!a.price && !b.price) return true;
  return Boolean(a.price && b.price && a.price.currency === b.price.currency);
}

/**
 * A domina B si no necesita más capacidad FV, batería útil ni potencia nominal,
 * y tampoco cuesta más cuando ambos precios son comparables. Precio ausente o
 * moneda distinta impiden afirmar dominancia económica entre esos dos kits.
 */
export function dominatesKitParetoMetrics(a: KitParetoMetrics, b: KitParetoMetrics): boolean {
  if (!samePriceBasis(a, b)) return false;
  const dimensions: Array<[number, number]> = [
    [a.pvWp, b.pvWp],
    [a.usableBatteryAcKwh, b.usableBatteryAcKwh],
    [a.inverterContinuousW, b.inverterContinuousW],
  ];
  if (a.price && b.price) dimensions.push([a.price.amount, b.price.amount]);
  return dimensions.every(([left, right]) => noGreater(left, right)) &&
    dimensions.some(([left, right]) => strictlyLess(left, right));
}

function sameParetoPoint(a: KitParetoMetrics, b: KitParetoMetrics): boolean {
  if (!samePriceBasis(a, b)) return false;
  return sameMetric(a.pvWp, b.pvWp) &&
    sameMetric(a.usableBatteryAcKwh, b.usableBatteryAcKwh) &&
    sameMetric(a.inverterContinuousW, b.inverterContinuousW) &&
    (!a.price || !b.price || sameMetric(a.price.amount, b.price.amount));
}

export function dominatesKit(a: Kit, b: Kit, params: DesignParams): boolean {
  return dominatesKitParetoMetrics(kitParetoMetrics(a, params), kitParetoMetrics(b, params));
}

/** Conserva opciones no dominadas en dimensiones físicas y en coste comparable. */
export function paretoKitFrontier<T extends Kit>(
  kits: T[],
  params: DesignParams,
  offers: CatalogInput['offers'] = [],
): T[] {
  const values: Array<{ kit: T; metrics: KitParetoMetrics }> = [];
  for (const kit of kits) {
    const metrics = kitParetoMetrics(kit, params, comparableOfferPrice(kit, offers));
    if (values.some((entry) => sameParetoPoint(entry.metrics, metrics))) continue;
    values.push({ kit, metrics });
  }
  return values
    .filter((candidate, index) => !values.some((other, otherIndex) =>
      otherIndex !== index && dominatesKitParetoMetrics(other.metrics, candidate.metrics),
    ))
    .map(({ kit }) => kit);
}

/**
 * Evalúa ofertas cerradas una por una. No genera bancos, strings ni
 * combinaciones entre tipos de equipos: cada oferta ya contiene un Kit completo.
 * Sólo pasan las ofertas con compatibilidad eléctrica y simulación válida.
 */
export function evaluateCommercialKitOffers(
  household: HouseholdProfile,
  params: DesignParams,
  tier: RecommendationTierId,
  offers: readonly CommercialKit[] = COMMERCIAL_KITS,
  includeAllSelectedAppliances = false,
  province?: CubanProvince,
): CommercialKitEvaluation {
  const profile = includeAllSelectedAppliances ? household : householdForTier(household, tier);
  const empty: CommercialKitEvaluation = { recommendations: [], simulations: 0 };
  if (applianceVoltageRequirements(profile.appliances).unassignedVoltageCount > 0 ||
      !(householdEnergySummary(profile, params).dailyKwh > 0)) return empty;

  const voltageRequirements = applianceVoltageRequirements(profile.appliances);
  const demand = electricalDemand(profile, params);
  const requirement = createRequirement(profile, params, recommendationRequiresBlackout(tier));
  const accepted: Array<{ recommendation: CommercialKitRecommendation; metrics: KitParetoMetrics }> = [];
  let simulations = 0;

  for (const offer of offers) {
    if (!province || !offer.provinces.includes(province)) continue;
    const kit = offer.kit;
    const eligible = eligibleCatalog({
      panels: [kit.panel], batteries: [kit.battery], inverters: [kit.inverter],
      powerStations: kit.powerStation ? [kit.powerStation] : [],
    });
    if (!eligible.panels.length ||
        (kit.powerStation
          ? !eligible.powerStations?.some((station) => station.id === kit.powerStation?.id)
          : !eligible.batteries.length || !eligible.inverters.length)) continue;

    const electrical = checkInverterCompatibility({
      ...kit, ...demand, ...voltageRequirements, params,
    });
    if (!electrical.compatible) continue;

    // Una oferta comercial también debe tener strings verificables: no basta
    // con que la potencia FV total quepa en el límite declarado.
    if (checkBalancedArrayConfiguration(kit.panel, kit.inverter, kit.panelCount, params).status !== 'verified') continue;

    const before = requirement.stats.simulations;
    const powerStatus = requirement.check(kit);
    simulations += requirement.stats.simulations - before;
    if (powerStatus === 'fails') continue;

    const hasSyntheticEquipment = Boolean(
      kit.panel.isDemo || kit.battery.isDemo || kit.inverter.isDemo || kit.powerStation?.isDemo || kit.powerStation?.provisionalSpecs,
    );
    const status: TechnicalVerificationStatus = hasSyntheticEquipment || powerStatus === 'partial'
      ? 'partial'
      : electrical.status;
    const recommended: RecommendedKit = {
      ...kit,
      status,
      // En un kit comercial el precio de la oferta sustituye al coste calculado
      // sumando piezas. Si el vendedor no lo declara, no se inventa ni se infiere.
      price: offer.price,
      prices: offer.price ? [{ ...offer.price, components: [], sellers: [offer.seller] }] : [],
      equivalentBatteries: [],
      batteryBalance: assessBatteryBalance(profile, params, kit),
      blackoutAssessment: assessBlackout(profile, params, kit),
    };
    const recommendation = { offer, kit: recommended, tier };
    const metrics = { ...kitParetoMetrics(kit, params), price: offer.price };
    accepted.push({ recommendation, metrics });
  }

  // Pareto O(n²) sobre el pequeño conjunto de ofertas completas ya evaluadas;
  // no hay búsqueda de cantidades ni producto cartesiano de componentes.
  const unique: typeof accepted = [];
  for (const candidate of accepted) {
    if (unique.some((item) =>
      item.recommendation.offer.seller === candidate.recommendation.offer.seller &&
      sameParetoPoint(item.metrics, candidate.metrics),
    )) continue;
    unique.push(candidate);
  }
  const frontier = unique.filter((candidate, index) => !unique.some((other, otherIndex) =>
    index !== otherIndex && dominatesKitParetoMetrics(other.metrics, candidate.metrics),
  ));
  return { recommendations: frontier.map(({ recommendation }) => recommendation), simulations };
}

export function recommendationKits(recommendation: Recommendation): RecommendedKit[] {
  if (!recommendation.kit) return [];
  return recommendation.compatibleKits?.length
    ? recommendation.compatibleKits
    : [recommendation.kit];
}

const batterySignature = (b: BatterySpec, offers: CatalogInput['offers'] = []) => {
  const bestPrices = (['USD', 'CUP'] as const).map((currency) => {
    const values = (offers ?? [])
      .filter((offer) => offer.equipmentId === b.id && offer.currency === currency &&
        typeof offer.price === 'number' && Number.isFinite(offer.price) && offer.price > 0)
      .map((offer) => offer.price!);
    return values.length ? Math.min(...values) : '';
  });
  return [
    b.chemistry, b.capacityAh, b.nominalKwh, b.nominalV, b.maxChargeW, b.maxDischargeW,
    b.maxDischargeA, b.dod, b.chargeEff, b.dischargeEff, ...bestPrices,
  ].join('|');
};

/**
 * Helpers de compatibilidad para comparar tamaños físicos fuera del recomendador.
 * No se utilizan para filtrar kits ni para imponer crecimiento entre coberturas.
 */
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
export const MIN_SIZE_STEP = 0.1;
const notSmaller = (size: { inverterW: number; batteryKwh: number }, floor: KitSize): boolean =>
  size.inverterW >= floor.inverterW - EPS && size.batteryKwh >= floor.batteryKwh - EPS;
const grewBy = (size: KitSize, floor: KitSize, step: number): boolean =>
  size.inverterW >= floor.inverterW * (1 + step) - EPS ||
  size.batteryKwh >= floor.batteryKwh * (1 + step) - EPS ||
  size.pvW >= floor.pvW * (1 + step) - EPS;
export function isLargerKit(kit: KitSize, floor: KitSize, step: number = MIN_SIZE_STEP): boolean {
  return notSmaller(kit, floor) && kit.pvW >= floor.pvW - EPS && grewBy(kit, floor, step);
}


/**
 * Encuentra la frontera de Pareto por arquitectura entre las configuraciones que cumplen.
 * Las estaciones y los kits modulares se conservan como alternativas distintas:
 * una topología no desaparece sólo porque la otra sea menor en una magnitud.
 * Dentro de cada arquitectura sí se aplica la dominancia habitual.
 *
 * Para cada combinación de modelos se busca por bisección su menor número
 * de paneles válido. Cualquier cantidad mayor del mismo conjunto de equipos
 * queda dominada. Se conservan ambos kits cuando uno ahorra paneles y el otro
 * baterías (o cuando las cantidades empatan pero los modelos son distintos).
 */
function sameRecommendationArchitecture(a: Kit, b: Kit): boolean {
  return Boolean(a.powerStation) === Boolean(b.powerStation);
}

function bestByCapacity(
  candidates: Candidate[],
  priority: (kit: Kit) => number,
  check: ReturnType<typeof createRequirement>['check'],
  params: DesignParams,
  offers: CatalogInput['offers'] = [],
): Array<{ kit: Kit; powerStatus: 'verified' | 'partial' }> {
  const frontier: Array<{ kit: Kit; powerStatus: 'verified' | 'partial'; metrics: KitParetoMetrics }> = [];
  const metricsFor = (kit: Kit) => kitParetoMetrics(kit, params, comparableOfferPrice(kit, offers));
  const ordered = [...candidates].sort((a, b) =>
    a.panelCounts[0] - b.panelCounts[0] ||
    a.base.batteryCount - b.base.batteryCount ||
    a.lowerBound - b.lowerBound,
  );

  for (const candidate of ordered) {
    const { base, panelCounts } = candidate;
    const counts = panelCounts;
    const lowerBoundKit = { ...base, panelCount: counts[0] };
    const lowerBoundMetrics = metricsFor(lowerBoundKit);

    // Poda segura: en esta familia sólo crecen Wp y coste FV al añadir paneles;
    // batería e inversor permanecen iguales. Si ya está dominado el menor panel
    // posible, ningún panel-count mayor puede volver a la frontera.
    if (frontier.some(({ kit: existingKit, metrics }) =>
      sameRecommendationArchitecture(existingKit, lowerBoundKit) &&
      dominatesKitParetoMetrics(metrics, lowerBoundMetrics),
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
    const metrics = metricsFor(kit);

    // Un punto idéntico en capacidad y precio no aporta una alternativa nueva.
    const equivalentIndex = frontier.findIndex(({ kit: existingKit, metrics: existing }) =>
      sameRecommendationArchitecture(existingKit, kit) &&
      sameParetoPoint(existing, metrics),
    );
    if (equivalentIndex >= 0) {
      // Desempate heurístico sólo entre kits físicamente/económicamente iguales:
      // se prefiere la configuración con menos módulos según la prioridad estable.
      if (priority(kit) >= priority(frontier[equivalentIndex].kit)) continue;
      frontier.splice(equivalentIndex, 1);
    }

    if (frontier.some(({ kit: existingKit, metrics: existing }) =>
      sameRecommendationArchitecture(existingKit, kit) &&
      dominatesKitParetoMetrics(existing, metrics),
    )) continue;

    for (let index = frontier.length - 1; index >= 0; index -= 1) {
      if (
        sameRecommendationArchitecture(frontier[index].kit, kit) &&
        dominatesKitParetoMetrics(metrics, frontier[index].metrics)
      ) {
        frontier.splice(index, 1);
      }
    }
    frontier.push({ kit, powerStatus, metrics });
  }

  // La prioridad sólo ordena la presentación; nunca elimina opciones no dominadas.
  return frontier
    .sort((a, b) =>
      priority(a.kit) - priority(b.kit) ||
      a.kit.panelCount - b.kit.panelCount ||
      a.kit.batteryCount - b.kit.batteryCount,
    )
    .map(({ kit, powerStatus }) => ({ kit, powerStatus }));
}

export interface RecommendOptions {
  /** Añade la prueba de 24 h a niveles distintos de `blackout`. */
  requireBlackout?: boolean;
  /**
   * Mantiene todos los equipos que la persona dejó seleccionados al comprobar
   * un kit. La búsqueda de ajustes no debe volver a filtrar cargas por prioridad.
   */
  includeAllSelectedAppliances?: boolean;
}

/** El nivel `blackout` siempre exige 24 h sin red; la opción sólo puede añadirla. */
export function recommendationRequiresBlackout(tier: RecommendationTierId, requested = false): boolean {
  return tier === 'blackout' || requested;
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
  const profile = options.includeAllSelectedAppliances
    ? household
    : householdForTier(household, tier);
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
  // Los niveles describen cobertura, nunca bandas de potencia.
  const tierCatalog = eligible;
  const hasConventionalPair = tierCatalog.batteries.length > 0 && tierCatalog.inverters.length > 0;
  const hasPowerStations = Boolean(tierCatalog.powerStations?.length);
  if (!tierCatalog.panels.length || (!hasConventionalPair && !hasPowerStations)) {
    return none('Faltan equipos con datos completos en el catálogo.');
  }
  const priority = createKitSelectionPriority(tierCatalog, params);
  const groups = new Map<string, BatterySpec[]>();
  for (const battery of eligible.batteries) {
    const key = batterySignature(battery, catalog.offers ?? []);
    groups.set(key, [...(groups.get(key) ?? []), battery]);
  }
  const batteries = [...groups.values()].map((group) => group[0]);
  const candidates = generate(profile, { ...tierCatalog, batteries }, priority);
  if (!candidates.length) {
    return none(
      'Con los equipos registrados en esta provincia no se ha encontrado una combinación que supere todas las comprobaciones. Puede faltar reserva de batería para las horas sin sol, potencia AC o un campo de paneles compatible y suficiente para recuperar la batería.',
    );
  }

  const { check, stats } = createRequirement(profile, params, recommendationRequiresBlackout(tier, options.requireBlackout));
  const balanceCache = new Map<string, BatteryBalanceAssessment>();
  const balanceOf = (kit: Kit) => {
    const key = [kit.panel.id, kit.panelCount, kit.battery.id, kit.batteryCount, kit.inverter.id, kit.powerStation?.id ?? ''].join('|');
    const cached = balanceCache.get(key);
    if (cached) return cached;
    const assessment = assessBatteryBalance(profile, params, kit);
    balanceCache.set(key, assessment);
    return assessment;
  };
  // El banco y el suelo energético FV ya se filtran antes de simular.
  // Este balance aporta trazabilidad; la simulación temporal decide la
  // factibilidad final de cada escenario.
  const best = bestByCapacity(candidates, priority, check, params, catalog.offers ?? []);

  if (!best.length) {
    return none(
      'Las combinaciones candidatas no superaron las simulaciones con los horarios de consumo y la disponibilidad de red configurados. Revisa las cargas, la autonomía y los equipos disponibles en la provincia.',
      stats.simulations,
    );
  }

  const demand = electricalDemand(profile, params);
  const compatibleKits: RecommendedKit[] = best.map(({ kit, powerStatus }) => {
    const batteryBalance = balanceOf(kit);
    // La prueba de 24 h sin red se calcula para cada opción que llega a la interfaz.
    // Sólo el nivel blackout la usa como condición obligatoria de selección.
    const blackoutAssessment = assessBlackout(profile, params, kit);
    const { status: technicalStatus } = checkInverterCompatibility({
      ...kit, ...demand, ...voltageRequirements, params,
    });
    // Cualquier ficha sintética se presenta como parcial aunque todos sus campos
    // estén completos: valores inventados para prueba nunca equivalen a una
    // verificación de fabricante.
    const hasSyntheticEquipment = Boolean(kit.panel.isDemo || kit.battery.isDemo || kit.inverter.isDemo || kit.powerStation?.isDemo || kit.powerStation?.provisionalSpecs);
    const status = hasSyntheticEquipment || powerStatus !== 'verified'
      ? 'partial'
      : technicalStatus;
    const prices = kitPrices(kit, catalog.offers ?? []);
    return {
      ...kit,
      status,
      price: prices.length === 1 ? { amount: prices[0].amount, currency: prices[0].currency } : undefined,
      prices,
      equivalentBatteries: (groups.get(batterySignature(kit.battery, catalog.offers ?? [])) ?? []).slice(1),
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

/** Todas las opciones del último nivel disponible. */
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
  tiers: readonly RecommendationTierId[] = TIER_IDS,
  requireBlackout = false,
  options: Pick<RecommendOptions, 'includeAllSelectedAppliances'> = {},
  province?: CubanProvince,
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
        { requireBlackout, ...options },
        generate,
      );
      const commercial = evaluateCommercialKitOffers(
        household, params, tier, COMMERCIAL_KITS, Boolean(options.includeAllSelectedAppliances), province,
      );
      const enriched: Recommendation = {
        ...result,
        commercialKits: commercial.recommendations,
        simulations: result.simulations + commercial.simulations,
      };
      results.push(enriched);
      return enriched;
    },
  };
}

/** Calcula los tres niveles de cobertura sin imponer diferencias de tamaño entre kits. */
export function recommendAll(
  household: HouseholdProfile,
  catalog: CatalogInput,
  params: DesignParams,
  requireBlackout = false,
): Recommendation[] {
  const sequence = createRecommendationSequence(household, catalog, params, TIER_IDS, requireBlackout);
  const results: Recommendation[] = [];
  let next = sequence.next();
  while (next) {
    results.push(next);
    next = sequence.next();
  }
  return results;
}
