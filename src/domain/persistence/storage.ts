import { limitName } from '../core/names';
import { estimatedApplianceVoltage } from '../core/applianceVoltage';
import { isTierId } from '../household/tiers';
import { isCubanProvince, type CubanProvince } from '../geography/provinces';
import type {
  Appliance,
  BatterySpec,
  DesignParams,
  InverterSpec,
  PanelSpec,
  PowerStationSpec,
} from '../core/types';
import type { Offer } from '../catalog/offers';
import type { GridInput } from '../simulator/grid';
import {
  DEFAULT_CUBA_RESIDENTIAL_GRID_LIMIT_W,
  DEFAULT_PARAMS,
  REFERENCE_BATTERIES,
  REFERENCE_INVERTERS,
  REFERENCE_PANELS,
} from '../core/defaults';
import type { HouseholdProfile } from '../household/types';
import { DEFAULT_COOKING, defaultCookingActivities } from '../household/types';
import type { SystemConfiguration } from '../system/types';
import { systemParams } from '../system/types';
import { POWER_STATIONS } from '../catalog/powerStations';

/**
 * Resultado guardado: una FOTO INMUTABLE del hogar y de la instalación en el
 * momento de simular. Editar el hogar o la instalación nunca reescribe estos
 * números: la historia no cambia en silencio.
 */
export interface SimulationSnapshot {
  id: string;
  createdAt: string;
  householdProfileId: string;
  systemConfigurationId: string;
  householdName: string;
  systemName: string;
  /** Energía diaria del hogar en el momento de simular (kWh). */
  householdKwhPerDay: number;
  assumptions: {
    hsp: number;
    dod: number;
    minSoc: number;
    inverterEfficiency: number;
    chargerEfficiency: number;
    gridImportLimitW: number;
    gridWindowHours?: number;
  };
  metrics: {
    coverageMedian: number;
    coverageWorst: number;
    coverageBest: number;
    unservedKwhWorst: number;
    gridKwhMedian: number;
    pvKwhMedian: number;
    blackoutCoverage: number;
    blackoutUnservedKwh: number;
    cookingMealsUnmetWorst: number;
    nightDeficitKwhWorst: number;
    minSocWorst: number;
  };
}

export interface AppState {
  /** Versión del esquema persistido (SCHEMA_VERSION al guardar). */
  version: number;
  /** Provincia de compra seleccionada: preferencia global, no asociada a un hogar. */
  province: CubanProvince | null;
  /** Hogares guardados: consumo y hábitos, sin nada de instalación. */
  households: HouseholdProfile[];
  /** Instalaciones propuestas, cada una ligada a un hogar. */
  installations: SystemConfiguration[];
  /** Resultados guardados (fotos, no cálculos en vivo). */
  simulations: SimulationSnapshot[];
  activeHouseholdId: string;
  activeInstallationId: string | null;
  panels: PanelSpec[];
  batteries: BatterySpec[];
  inverters: InverterSpec[];
  powerStations: PowerStationSpec[];
  /** Ofertas comerciales locales, separadas de las fichas técnicas. */
  offers: Offer[];
}

const KEY = 'calculadora-solar-cuba:v10';
/** Versión del esquema. Subir aquí obliga a una migración explícita. */
const SCHEMA_VERSION = 10;

/** Únicos pasos de simulación admitidos (M1). */
export const SUPPORTED_STEPS = [5, 10, 15, 30, 60] as const;
export function isSupportedStep(value: unknown): value is (typeof SUPPORTED_STEPS)[number] {
  return typeof value === 'number' && (SUPPORTED_STEPS as readonly number[]).includes(value);
}

function numIn(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function strOr(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

/** Valida un registro guardado campo a campo. Nunca propaga basura. */
function sanitizeCatalogItem<
  T extends { id: string; brand: string; model: string; note?: string; isReference?: boolean; isDemo?: boolean },
>(value: unknown, defaults: T): T {
  const source = isRecord(value) ? value : {};
  return {
    ...defaults,
    // Sólo se acepta el objeto guardado si trae un id textual utilizable.
    ...(typeof source.id === 'string' && source.id ? { id: source.id } : {}),
    brand: limitName(strOr(source.brand, defaults.brand)),
    model: limitName(strOr(source.model, defaults.model)),
    note: typeof source.note === 'string' ? source.note : defaults.note,
    sourceUrl: typeof source.sourceUrl === 'string' ? source.sourceUrl : undefined,
    // El prefijo ver- se reserva para fichas incluidas en el catálogo.
    isReference: typeof source.id === 'string' &&
      (source.id.startsWith('ver-') || source.id.startsWith('demo-') || source.id.startsWith('post-'))
      ? false
      : boolOr(source.isReference, typeof source.id === 'string' && source.id.startsWith('ref-')),
    isDemo: boolOr(source.isDemo, Boolean(defaults.isDemo)),
  } as T;
}

function sanitizePanel(value: unknown): PanelSpec {
  const d = sanitizeCatalogItem<PanelSpec>(value, { ...REFERENCE_PANELS[0] });
  const s = isRecord(value) ? value : {};
  return {
    ...d,
    powerW: Math.max(1, numIn(s.powerW, d.powerW, 1, 5000)),
    vmppV: Math.max(0, numIn(s.vmppV, d.vmppV, 0, 500)),
    imppA: Math.max(0, numIn(s.imppA, d.imppA, 0, 100)),
    vocV: Math.max(0, numIn(s.vocV, d.vocV, 0, 500)),
    iscA: Math.max(0, numIn(s.iscA, d.iscA, 0, 100)),
    tempCoeffVoc: numIn(s.tempCoeffVoc, d.tempCoeffVoc, -0.01, 0),
    tempCoeffPmpp: numIn(s.tempCoeffPmpp, d.tempCoeffPmpp, -0.01, 0),
    noct: Math.max(0, numIn(s.noct, d.noct, 20, 80)),
  };
}

function sanitizeBattery(value: unknown): BatterySpec {
  const d = sanitizeCatalogItem<BatterySpec>(value, { ...REFERENCE_BATTERIES[0] });
  const s = isRecord(value) ? value : {};
  const maxDischargeA = typeof s.maxDischargeA === 'number' ? numIn(s.maxDischargeA, 0, 0, 10000) || undefined : undefined;
  return {
    ...d,
    chemistry: strOr(s.chemistry, d.chemistry),
    nominalKwh: Math.max(0.1, numIn(s.nominalKwh, d.nominalKwh, 0.1, 500)),
    nominalV: numIn(s.nominalV, maxDischargeA ? 0 : d.nominalV, 0, 1000),
    capacityAh: Math.max(0, numIn(s.capacityAh, d.capacityAh, 0, 10000)),
    maxChargeW: Math.max(0, numIn(s.maxChargeW, d.maxChargeW, 0, 100000)),
    maxDischargeW: numIn(s.maxDischargeW, 0, 0, 100000),
    maxDischargeA,
    dod: numIn(s.dod, d.dod, 0.05, 1),
    chargeEff: numIn(s.chargeEff, d.chargeEff, 0.5, 1),
    dischargeEff: numIn(s.dischargeEff, d.dischargeEff, 0.5, 1),
  };
}

function sanitizeInverter(value: unknown): InverterSpec {
  const d = sanitizeCatalogItem<InverterSpec>(value, { ...REFERENCE_INVERTERS[0], mppt: REFERENCE_INVERTERS[0].mppt.map((m) => ({ ...m })), acVoltages: [...REFERENCE_INVERTERS[0].acVoltages] });
  const s = isRecord(value) ? value : {};
  // C7: se conservan TODOS los MPPT y TODAS las tensiones declaradas.
  const rawMppt = Array.isArray(s.mppt) ? s.mppt : [];
  const mppt = rawMppt
    .filter(isRecord)
    .map((m) => ({
      maxVoltageV: Math.max(0, numIn(m.maxVoltageV, d.mppt[0].maxVoltageV, 0, 2000)),
      minVoltageV: Math.max(0, numIn(m.minVoltageV, d.mppt[0].minVoltageV, 0, 2000)),
      maxCurrentA: Math.max(0, numIn(m.maxCurrentA, d.mppt[0].maxCurrentA, 0, 200)),
      maxPowerW: Math.max(0, numIn(m.maxPowerW, d.mppt[0].maxPowerW, 0, 100000)),
    }))
    .filter((m) => m.maxVoltageV > 0 && m.minVoltageV > 0);
  const rawVoltages = Array.isArray(s.acVoltages) ? s.acVoltages : [];
  const acVoltages = [...new Set(rawVoltages.filter((v) => v === 110 || v === 220))] as Array<110 | 220>;
  return {
    ...d,
    ratedW: Math.max(1, numIn(s.ratedW, d.ratedW, 1, 100000)),
    surgeW: Math.max(1, numIn(s.surgeW, d.surgeW, 1, 100000)),
    surgeSeconds: Math.max(0, numIn(s.surgeSeconds, d.surgeSeconds, 0, 600)),
    efficiency: numIn(s.efficiency, d.efficiency, 0.5, 1),
    maxPvInputW: Math.max(0, numIn(s.maxPvInputW, d.maxPvInputW, 0, 100000)),
    maxPvVoltageV: Math.max(0, numIn(s.maxPvVoltageV, d.maxPvVoltageV, 0, 2000)),
    // Potencia del cargador AC→DC declarada por el fabricante. 0 = el inversor
    // NO carga desde red: nunca se inventa la capacidad.
    ...(typeof s.gridChargerW === 'number' && Number.isFinite(s.gridChargerW)
      ? { gridChargerW: Math.max(0, s.gridChargerW) }
      : {}),
    ...(typeof s.maxPvChargeA === 'number' && Number.isFinite(s.maxPvChargeA)
      ? { maxPvChargeA: Math.max(0, numIn(s.maxPvChargeA, 0, 0, 10000)) }
      : {}),
    ...(typeof s.gridChargerA === 'number' && Number.isFinite(s.gridChargerA)
      ? { gridChargerA: Math.max(0, numIn(s.gridChargerA, 0, 0, 10000)) }
      : {}),
    batteryVoltageV: Math.max(1, numIn(s.batteryVoltageV, d.batteryVoltageV, 1, 1000)),
    maxChargeA: Math.max(0, numIn(s.maxChargeA, d.maxChargeA, 0, 500)),
    maxDischargeA: Math.max(0, numIn(s.maxDischargeA, d.maxDischargeA, 0, 500)),
    mppt: mppt.length ? mppt : d.mppt.map((m) => ({ ...m })),
    // Un array vacío explícito significa "salida AC desconocida"; sólo usamos
    // el valor por defecto si el dato no existía en el registro guardado.
    acVoltages: Array.isArray(s.acVoltages) ? acVoltages : [...d.acVoltages],
    ...(typeof s.acOutputDescription === 'string'
      ? { acOutputDescription: limitName(s.acOutputDescription) }
      : {}),
  };
}


/**
 * Estación portátil: se descarta si la ficha no declara todos los límites
 * eléctricos que necesita el recomendador. No se completan huecos con la
 * plantilla genérica de batería o inversor.
 */
function sanitizePowerStation(value: unknown): PowerStationSpec | null {
  if (!isRecord(value) || !isRecord(value.battery) || !isRecord(value.inverter)) return null;
  // isRecord comprueba ambos objetos anidados; explicitamos el tipo de
  // sus propiedades dinámicas para que el saneamiento siga siendo estricto.
  const station = value as Record<string, unknown>;
  const battery = station.battery as Record<string, unknown>;
  const inverter = station.inverter as Record<string, unknown>;
  const positiveFields = (source: Record<string, unknown>, fields: string[]) =>
    fields.every((field) => typeof source[field] === 'number' &&
      Number.isFinite(source[field]) && (source[field] as number) > 0);
  if (
    typeof station.id !== 'string' || !station.id.trim() ||
    typeof station.brand !== 'string' || !station.brand.trim() ||
    typeof station.model !== 'string' || !station.model.trim() ||
    typeof battery.chemistry !== 'string' || !battery.chemistry.trim() ||
    !positiveFields(battery, [
      'nominalKwh', 'nominalV', 'capacityAh', 'maxChargeW', 'maxDischargeW',
      'maxDischargeA', 'dod', 'chargeEff', 'dischargeEff',
    ]) ||
    (battery.dod as number) > 1 || (battery.chargeEff as number) > 1 || (battery.dischargeEff as number) > 1 ||
    !positiveFields(inverter, [
      'ratedW', 'surgeW', 'efficiency', 'maxPvInputW', 'maxPvVoltageV',
      'batteryVoltageV', 'maxChargeA', 'maxPvChargeA', 'maxDischargeA',
    ]) ||
    typeof inverter.surgeSeconds !== 'number' || !Number.isFinite(inverter.surgeSeconds) || (inverter.surgeSeconds as number) < 0 ||
    (inverter.efficiency as number) > 1 ||
    !(((inverter.gridChargerW as number | undefined) ?? 0) > 0 ||
      ((inverter.gridChargerA as number | undefined) ?? 0) > 0) ||
    !Array.isArray(inverter.mppt) || inverter.mppt.length === 0 ||
    !inverter.mppt.every((mppt) => isRecord(mppt) &&
      positiveFields(mppt, ['maxVoltageV', 'minVoltageV', 'maxCurrentA', 'maxPowerW']) &&
      (mppt.maxVoltageV as number) > (mppt.minVoltageV as number)) ||
    !Array.isArray(inverter.acVoltages) ||
    !inverter.acVoltages.every((voltage) => voltage === 110 || voltage === 220)
  ) return null;

  const cleanBattery = sanitizeBattery(battery);
  const cleanInverter = sanitizeInverter(inverter);
  // El coste se registra en la estación completa, no en sus piezas internas.
  return {
    id: station.id,
    brand: limitName(station.brand),
    model: limitName(station.model),
    battery: cleanBattery,
    inverter: cleanInverter,
    ...(typeof station.sourceUrl === 'string' ? { sourceUrl: station.sourceUrl } : {}),
    ...(typeof station.acOutputDescription === 'string' ? { acOutputDescription: limitName(station.acOutputDescription) } : {}),
    isReference: station.id.startsWith('ref-'),
    isDemo: station.isDemo === true,
    provisionalSpecs: station.provisionalSpecs === true,
    ...(typeof station.acOutputDescription === 'string' ? { acOutputDescription: limitName(station.acOutputDescription) } : {}),
    ...(typeof station.note === 'string' ? { note: station.note } : {}),
  };
}


/** Sanea una oferta comercial sin contaminar el registro técnico del equipo. */
function sanitizeOffer(value: unknown, knownEquipmentIds: ReadonlySet<string>, index = 0): Offer | null {
  if (!isRecord(value) || typeof value.equipmentId !== 'string' || !knownEquipmentIds.has(value.equipmentId)) return null;
  const seller = typeof value.seller === 'string' ? value.seller.trim() : '';
  if (!seller) return null;
  const rawPrice = value.price;
  const price = typeof rawPrice === 'number' && Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : undefined;
  const provinces = Array.isArray(value.provinces) ? [...new Set(value.provinces.filter(isCubanProvince))] : [];
  return {
    id: typeof value.id === 'string' && value.id.trim() ? value.id.slice(0, 180) : `offer-${index}-${uid('id')}`,
    equipmentId: value.equipmentId,
    seller: limitName(seller),
    ...(price !== undefined ? { price } : {}),
    currency: value.currency === 'CUP' ? 'CUP' : 'USD',
    ...(typeof value.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.date) ? { date: value.date } : {}),
    provinces,
    ...(typeof value.phone === 'string' && value.phone.trim() ? { phone: value.phone.trim().slice(0, 80) } : {}),
    ...(typeof value.details === 'string' && value.details.trim() ? { details: value.details.slice(0, 1000) } : {}),
    isTestData: value.isTestData === true,
  };
}

/** Migra precios v9 desde fichas técnicas a ofertas sin asumir vendedor ni provincia. */
function legacyOffersFromCatalog(parsed: Record<string, unknown>): Offer[] {
  const legacy: Offer[] = [];
  for (const kind of ['panels', 'batteries', 'inverters', 'powerStations']) {
    const entries = Array.isArray(parsed[kind]) ? parsed[kind] as unknown[] : [];
    for (const entry of entries) {
      if (!isRecord(entry) || typeof entry.id !== 'string' || typeof entry.price !== 'number' ||
          !Number.isFinite(entry.price) || entry.price <= 0) continue;
      legacy.push({
        id: `legacy-price-${kind}-${entry.id}`,
        equipmentId: entry.id,
        seller: 'Vendedor por confirmar',
        price: entry.price,
        currency: entry.currency === 'CUP' ? 'CUP' : 'USD',
        provinces: [],
        details: 'Precio migrado desde la ficha anterior; no se conoce la fecha de la cotización. Confirma vendedor, vigencia y provincia.',
      });
    }
  }
  return legacy;
}

/** Modelo nuevo de utilización. Se valida campo a campo y nunca modifica datos antiguos. */
function sanitizeUsage(value: unknown): Appliance['usage'] {
  if (!isRecord(value)) return undefined;
  if (value.kind === 'continuous') {
    const dailyKwh = typeof value.dailyKwh === 'number' && Number.isFinite(value.dailyKwh) ? Math.max(0, value.dailyKwh) : 0;
    return dailyKwh > 0 ? { kind: 'continuous', dailyKwh } : undefined;
  }
  if (value.kind === 'time-window') {
    const startHour = typeof value.startHour === 'number' ? numIn(value.startHour, 8, 0, 24) : 8;
    const endHour = typeof value.endHour === 'number' ? numIn(value.endHour, 22, 0, 24) : 22;
    return { kind: 'time-window', startHour, endHour };
  }
  if (value.kind === 'per-use') {
    const usesPerDay = typeof value.usesPerDay === 'number' ? numIn(value.usesPerDay, 1, 1, 100) : 1;
    const energyPerUseKwh = typeof value.energyPerUseKwh === 'number' ? numIn(value.energyPerUseKwh, 0, 0, 100) : 0;
    const durationMinutes = typeof value.durationMinutes === 'number' ? numIn(value.durationMinutes, 5, 1, 1440) : 5;
    const powerW = typeof value.powerW === 'number' ? numIn(value.powerW, 0, 0, 20000) : 0;
    return { kind: 'per-use', usesPerDay, energyPerUseKwh, durationMinutes, powerW };
  }
  if (value.kind === 'weekly-cycle') {
    const cyclesPerWeek = typeof value.cyclesPerWeek === 'number' ? numIn(value.cyclesPerWeek, 1, 0.25, 100) : 1;
    const energyPerCycleKwh = typeof value.energyPerCycleKwh === 'number' ? numIn(value.energyPerCycleKwh, 0, 0, 100) : 0;
    const durationMinutes = typeof value.durationMinutes === 'number' ? numIn(value.durationMinutes, 5, 1, 1440) : 5;
    const powerW = typeof value.powerW === 'number' ? numIn(value.powerW, 0, 0, 20000) : 0;
    return { kind: 'weekly-cycle', cyclesPerWeek, energyPerCycleKwh, durationMinutes, powerW };
  }
  return undefined;
}

/** Consumo de etiqueta válido (kWh positivos y periodo conocido) o nada. */
function sanitizeConsumption(value: unknown): Appliance['consumption'] {
  if (!isRecord(value)) return undefined;
  const per = value.per;
  if (per !== 'day' && per !== 'month' && per !== 'year') return undefined;
  if (typeof value.kwh !== 'number' || !Number.isFinite(value.kwh) || value.kwh <= 0) return undefined;
  return { kwh: Math.min(value.kwh, 1e5), per };
}

function sanitizeAppliance(value: unknown): Appliance | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || !value.id) return null;
  const quantity = Math.max(0, Math.round(numIn(value.quantity, 0, 0, 100)));
  if (quantity === 0) return null;
  const powerW = Math.max(0, numIn(value.powerW, 0, 0, 20000));
  const consumption = sanitizeConsumption(value.consumption);
  const usage = sanitizeUsage(value.usage);
  // Un equipo con consumo de etiqueta es válido aunque su potencia de reserva sea 0.
  if (powerW === 0 && !consumption) return null;
  const schedule = ['day', 'night', 'both', 'custom'].includes(String(value.schedule))
    ? (value.schedule as Appliance['schedule'])
    : 'day';
  const priority = ['critical', 'important', 'discretionary'].includes(String(value.priority))
    ? (value.priority as Appliance['priority'])
    : 'important';
  const profile = ['constant', 'cyclic', 'modulated'].includes(String(value.profile))
    ? (value.profile as Appliance['profile'])
    : 'constant';
  return {
    id: value.id,
    name: limitName(strOr(value.name, 'Equipo')),
    voltage: value.voltage === 110 || value.voltage === 220
      ? value.voltage
      : estimatedApplianceVoltage({
          name: strOr(value.name, 'Equipo'),
          category: strOr(value.category, 'Otros'),
          btuPerHour: typeof value.btuPerHour === 'number' ? value.btuPerHour : undefined,
        }),
    category: strOr(value.category, 'Otros'),
    icon: strOr(value.icon, 'plug'),
    quantity,
    powerW,
    hoursPerDay: numIn(value.hoursPerDay, 0, 0, 24),
    schedule,
    startHour: numIn(value.startHour, 8, 0, 23),
    priority,
    surgeFactor: numIn(value.surgeFactor, 1, 1, 20),
    dutyCycle: numIn(value.dutyCycle, 1, 0, 1),
    profile,
    ...(consumption ? { consumption } : {}),
    ...(usage ? { usage } : {}),
    ...(typeof value.mealPrep === 'boolean' ? { mealPrep: value.mealPrep } : {}),
    cookingMealIds: Array.isArray(value.cookingMealIds)
      ? [...new Set(value.cookingMealIds.filter((id): id is string => typeof id === 'string'))]
      : undefined,
    ...(typeof value.btuPerHour === 'number' && value.btuPerHour > 0 ? { btuPerHour: value.btuPerHour } : {}),
    ...(typeof value.eer === 'number' && value.eer > 0 ? { eer: value.eer } : {}),
    powerIsEstimate: value.powerIsEstimate === true,
    instantaneousPowerSource:
      value.instantaneousPowerSource === 'known' || value.instantaneousPowerSource === 'estimated' || value.instantaneousPowerSource === 'unknown'
        ? value.instantaneousPowerSource
        : (consumption ? 'unknown' as const : (value.powerIsEstimate === true || powerW > 0 ? 'estimated' as const : 'unknown' as const)),
    ...(typeof value.note === 'string' ? { note: value.note } : {}),
    custom: value.custom === true,
  };
}

/** Migraciones explícitas por versión de esquema. */
function migrate(state: Record<string, unknown>): Record<string, unknown> {
  let version = typeof state.version === 'number' ? state.version : 1;
  // v1 → v2: los parámetros pasan a validarse por rango y `stepMinutes` a
  // restringirse a los pasos admitidos. Los datos de equipo no cambian.
  if (version < 2) {
    version = 2;
  } else if (version === 4) {
    version = 5;
  } else if (version === 5) {
    // v5 → v6: se añade el modelo opcional de utilización. No se reemplazan
    // potencia, horas ni hábitos; el adaptador del motor sigue leyendo datos
    // históricos hasta que el usuario crea o edita el equipo.
    version = 6;
  } else if (version === 6) {
    // v6 → v7: tensión AC individual por electrodoméstico y existencia binaria
    // de alternativa de cocción. Los equipos antiguos quedan pendientes.
    version = 7;
  }
  if (version >= 3 && version < 7) version = 7;
  if (version === 7) version = 8;
  if (version === 8) version = 9;
  if (version === 9) version = 10;
  return { ...state, version };
}

/** Parámetros saneados: nunca un paso no soportado (M1). */
function sanitizeParams(value: unknown): DesignParams {
  const raw = isRecord(value) ? value : {};
  const d = DEFAULT_PARAMS;
  const step = isSupportedStep(raw.stepMinutes) ? raw.stepMinutes : d.stepMinutes;
  return {
    stepMinutes: step,
    nightStart: numIn(raw.nightStart, d.nightStart, 0, 23),
    nightEnd: numIn(raw.nightEnd, d.nightEnd, 0, 23),
    dayStart: numIn(raw.dayStart, d.dayStart, 0, 23),
    dayEnd: numIn(raw.dayEnd, d.dayEnd, 0, 23),
    hsp: numIn(raw.hsp, d.hsp, 0.5, 10),
    systemEfficiency: numIn(raw.systemEfficiency, d.systemEfficiency, 0.4, 1),
    inverterEfficiency: numIn(raw.inverterEfficiency, d.inverterEfficiency, 0.4, 1),
    safetyFactor: numIn(raw.safetyFactor, d.safetyFactor, 1, 3),
    autonomyDays: numIn(raw.autonomyDays, d.autonomyDays, 0, 30),
    dod: numIn(raw.dod, d.dod, 0.05, 1),
    batteryChargeEff: numIn(raw.batteryChargeEff, d.batteryChargeEff, 0.5, 1),
    batteryDischargeEff: numIn(raw.batteryDischargeEff, d.batteryDischargeEff, 0.5, 1),
    chargerEfficiency: numIn(raw.chargerEfficiency, d.chargerEfficiency, 0.5, 1),
    minSoc: numIn(raw.minSoc, d.minSoc, 0, 0.5),
    minAmbientC: numIn(raw.minAmbientC, d.minAmbientC, -20, 45),
    ambientC: numIn(raw.ambientC, d.ambientC, -20, 60),
    noct: numIn(raw.noct, d.noct, 20, 80),
    tempCoeffVoc: numIn(raw.tempCoeffVoc, d.tempCoeffVoc, -0.01, 0),
    tempCoeffPmpp: numIn(raw.tempCoeffPmpp, d.tempCoeffPmpp, -0.01, 0),
    tiltFactor: numIn(raw.tiltFactor, d.tiltFactor, 0.4, 1),
    shading: numIn(raw.shading, d.shading, 0, 0.5),
    acEer: numIn(raw.acEer, d.acEer, 5, 25),
    cyclicCycleMinutes: numIn(raw.cyclicCycleMinutes, d.cyclicCycleMinutes, 5, 240),
    gridMaxPowerW: Math.max(0, numIn(raw.gridMaxPowerW, d.gridMaxPowerW, 0, 100000)),
  };
}

function sanitizeGridInput(value: unknown): GridInput {
  const raw = isRecord(value) ? value : {};
  const d = DEFAULT_GRID_INPUT;
  const pattern = ['morning', 'evening', 'split', 'custom'].includes(String(raw.pattern))
    ? (raw.pattern as GridInput['pattern'])
    : d.pattern;
  const voltage = raw.voltage === 110 || raw.voltage === 220 || raw.voltage === 'both'
    ? raw.voltage
    : d.voltage;
  return {
    hoursPerDay: numIn(raw.hoursPerDay, d.hoursPerDay, 0, 24),
    pattern,
    startHour: numIn(raw.startHour, d.startHour, 0, 23),
    maxPowerW: Math.max(0, numIn(raw.maxPowerW, d.maxPowerW, 0, 100000)),
    voltage,
  };
}

/** Hogar saneado: electrodomésticos válidos, cocción y preferencias coherentes. */
function sanitizeHousehold(value: unknown, index = 0): HouseholdProfile | null {
  if (!isRecord(value)) return null;
  // Sin identificador no es un hogar recuperable: se descarta en lugar de
  // inventar uno que nadie pidió.
  if (typeof value.id !== 'string' || !value.id) return null;
  const rawAppliances = Array.isArray(value.appliances) ? (value.appliances as unknown[]) : [];
  const appliances = rawAppliances.map(sanitizeAppliance).filter((a): a is Appliance => a !== null);
  const cooking = isRecord(value.cooking) ? value.cooking : {};
  const hasAlternativeFuel = typeof cooking.hasAlternativeFuel === 'boolean'
    ? cooking.hasAlternativeFuel
    : cooking.fuelConfirmed === true && (cooking.fuelKind === 'charcoal' || cooking.fuelKind === 'gas' || cooking.fuelKind === 'other');
  const substitution = cooking.substitution;
  const activitiesRaw = Array.isArray(value.activities) ? (value.activities as unknown[]) : [];
  const activities = defaultCookingActivities().map((base) => {
    const stored = activitiesRaw.find((item) => isRecord(item) && item.id === base.id);
    if (!isRecord(stored)) return base;
    const windowStart = numIn(stored.windowStartHour, base.windowStartHour, 0, 23.75);
    const windowEnd = Math.max(windowStart + 0.5, numIn(stored.windowEndHour, base.windowEndHour, 0.25, 24));
    return {
      ...base,
      mealHour: numIn(stored.mealHour, base.mealHour, 0, 23.75),
      windowStartHour: windowStart,
      windowEndHour: windowEnd,
      applianceIds: Array.isArray(stored.applianceIds)
        ? (stored.applianceIds as unknown[]).filter((id): id is string => typeof id === 'string').slice(0, 8)
        : [],
      powerW: Math.max(0, numIn(stored.powerW, base.powerW, 0, 20000)),
      durationMinutes: Math.max(5, Math.round(numIn(stored.durationMinutes, base.durationMinutes, 5, 480))),
      essential: stored.essential === true,
      enabled: stored.enabled !== false,
    };
  });
  // La asociación comida ↔ equipo puede venir de las dos partes (perfiles
  // antiguos la guardaban en el equipo). Se unen ambas, sin perder las de una
  // parte por haber otras en la otra, y se descartan los equipos que ya no existen.
  const knownApplianceIds = new Set(appliances.map((appliance) => appliance.id));
  const compatibleActivities = activities.map((activity) => {
    const fromAppliances = appliances
      .filter((appliance) => appliance.cookingMealIds?.includes(activity.id))
      .map((appliance) => appliance.id);
    const applianceIds = [...new Set([...activity.applianceIds, ...fromAppliances])]
      .filter((id) => knownApplianceIds.has(id))
      .slice(0, 8);
    return { ...activity, applianceIds };
  });
  const appliancesWithCooking = appliances.map((appliance) => {
    const fromActivities = compatibleActivities.filter((activity) => activity.applianceIds.includes(appliance.id)).map((activity) => activity.id);
    return { ...appliance, cookingMealIds: [...new Set(fromActivities)] };
  });
  const known = new Set(appliancesWithCooking.map((a) => a.id));
  const nightRaw = isRecord(value.night) ? value.night : {};
  return {
    id: strOr(value.id, uid('hogar')),
    name: limitName(strOr(value.name, index === 0 ? 'Mi vivienda' : `Vivienda ${index + 1}`)),
    appliances: appliancesWithCooking,
    cooking: {
      enabled: cooking.enabled !== false,
      hasAlternativeFuel,
      substitution:
        substitution === 'fuel-first' || substitution === 'never' || substitution === 'electric-first'
          ? substitution
          : DEFAULT_COOKING.substitution,
      allowFlexibleTiming: cooking.allowFlexibleTiming !== false,
    },
    activities: compatibleActivities,
    night: {
      essentialIds: Array.isArray(nightRaw.essentialIds)
        ? (nightRaw.essentialIds as unknown[]).filter((id): id is string => typeof id === 'string' && known.has(id))
        : [],
    },
    createdAt: strOr(value.createdAt, new Date().toISOString()),
    updatedAt: strOr(value.updatedAt, strOr(value.createdAt, new Date().toISOString())),
  };
}

/** Instalación saneada: ligada a un hogar existente y con equipo válido. */
function sanitizeSystem(value: unknown, households: HouseholdProfile[], catalogs: {
  panels: PanelSpec[];
  batteries: BatterySpec[];
  inverters: InverterSpec[];
  powerStations: PowerStationSpec[];
}, index = 0): SystemConfiguration | null {
  if (!isRecord(value)) return null;
  const householdId = strOr(value.householdProfileId, households[0]?.id ?? '');
  if (!households.some((h) => h.id === householdId)) return null;
  const pick = <T extends { id: string }>(list: T[], value: unknown, fallback: T): T =>
    list.find((item) => item.id === value) ?? fallback;
  const params = isRecord(value.params) ? sanitizeParams(value.params) : systemParams();
  const powerStation = catalogs.powerStations.find((item) => item.id === value.powerStationId) ?? null;
  return {
    id: strOr(value.id, uid('inst')),
    householdProfileId: householdId,
    name: limitName(strOr(value.name, index === 0 ? 'Instalación principal' : `Instalación ${index + 1}`)),
    panelId: pick(catalogs.panels, value.panelId, catalogs.panels[0]).id,
    panelCount: Math.round(numIn(value.panelCount, 0, 0, 200)),
    batteryId: powerStation?.battery.id ?? pick(catalogs.batteries, value.batteryId, catalogs.batteries[0]).id,
    batteryCount: powerStation ? 1 : Math.round(numIn(value.batteryCount, 1, 0, 100)),
    inverterId: powerStation?.inverter.id ?? pick(catalogs.inverters, value.inverterId, catalogs.inverters[0]).id,
    ...(powerStation ? { powerStationId: powerStation.id } : {}),
    ...(typeof value.commercialKitOfferId === 'string' && value.commercialKitOfferId.trim()
      ? { commercialKitOfferId: value.commercialKitOfferId.slice(0, 128) }
      : {}),
    installationType: value.installationType === 'offgrid' ? 'offgrid' : 'hybrid',
    params,
    origin: value.origin === 'offer' ? 'offer' : 'user',
    ...(isTierId(value.recommendationTier) ? { recommendationTier: value.recommendationTier } : {}),
    createdAt: strOr(value.createdAt, new Date().toISOString()),
    updatedAt: strOr(value.updatedAt, strOr(value.createdAt, new Date().toISOString())),
  };
}

function sanitizeSnapshot(value: unknown): SimulationSnapshot | null {
  if (!isRecord(value)) return null;
  const metrics = isRecord(value.metrics) ? value.metrics : {};
  const num = (key: string) => numIn(metrics[key], 0, -1e9, 1e9);
  return {
    id: strOr(value.id, uid('sim')),
    createdAt: strOr(value.createdAt, new Date().toISOString()),
    householdProfileId: strOr(value.householdProfileId, ''),
    systemConfigurationId: strOr(value.systemConfigurationId, ''),
    householdName: limitName(strOr(value.householdName, 'Vivienda')),
    systemName: limitName(strOr(value.systemName, 'Instalación')),
    householdKwhPerDay: numIn(value.householdKwhPerDay, 0, 0, 1e6),
    assumptions: isRecord(value.assumptions)
      ? (value.assumptions as unknown as SimulationSnapshot['assumptions'])
      : {
          hsp: DEFAULT_PARAMS.hsp,
          dod: DEFAULT_PARAMS.dod,
          minSoc: DEFAULT_PARAMS.minSoc,
          inverterEfficiency: DEFAULT_PARAMS.inverterEfficiency,
          chargerEfficiency: DEFAULT_PARAMS.chargerEfficiency,
          gridImportLimitW: DEFAULT_CUBA_RESIDENTIAL_GRID_LIMIT_W,
        },
    metrics: {
      coverageMedian: num('coverageMedian'),
      coverageWorst: num('coverageWorst'),
      coverageBest: num('coverageBest'),
      unservedKwhWorst: num('unservedKwhWorst'),
      gridKwhMedian: num('gridKwhMedian'),
      pvKwhMedian: num('pvKwhMedian'),
      blackoutCoverage: num('blackoutCoverage'),
      blackoutUnservedKwh: num('blackoutUnservedKwh'),
      cookingMealsUnmetWorst: num('cookingMealsUnmetWorst'),
      nightDeficitKwhWorst: num('nightDeficitKwhWorst'),
      minSocWorst: num('minSocWorst'),
    },
  };
}

export const DEFAULT_GRID_INPUT: GridInput = {
  hoursPerDay: 3,
  pattern: 'evening',
  startHour: 18,
  maxPowerW: DEFAULT_CUBA_RESIDENTIAL_GRID_LIMIT_W,
  voltage: 'both',
};

function baseCatalogs(): { panels: PanelSpec[]; batteries: BatterySpec[]; inverters: InverterSpec[]; powerStations: PowerStationSpec[] } {
  return {
    panels: [...REFERENCE_PANELS].map((p) => ({ ...p })),
    batteries: [...REFERENCE_BATTERIES].map((b) => ({ ...b })),
    inverters: [...REFERENCE_INVERTERS].map((i) => ({
      ...i,
      mppt: i.mppt.map((m) => ({ ...m })),
    })),
    powerStations: POWER_STATIONS.map((station) => ({
      ...station,
      battery: { ...station.battery },
      inverter: { ...station.inverter, mppt: station.inverter.mppt.map((mppt) => ({ ...mppt })) },
    })),
  };
}

export function createInitialState(): AppState {
  const catalogs = baseCatalogs();
  return {
    version: SCHEMA_VERSION,
    province: null,
    households: [],
    installations: [],
    simulations: [],
    activeHouseholdId: '',
    activeInstallationId: null,
    offers: [],
    ...catalogs,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Carga tolerante y validada (M1).
 *
 * Reglas:
 *  - Cada perfil y cada registro de catálogo se valida por separado: un
 *    elemento corrupto se descarta, los válidos se conservan.
 *  - Los parámetros se sanean por rango y el paso se restringe a
 *    `[5, 10, 15, 30, 60]` (antes `stepMinutes = 0` multiplicaba por infinito).
 *  - JSON inválido, almacenamiento inexistente o cuota agotada devuelven el
 *    estado inicial sin romper la aplicación.
 */
export function loadState(): AppState {
  const base = createInitialState();
  let parsed: unknown = null;
  try {
    // La clave v4 elimina la configuración comercial heredada. Se siguen leyendo
    // v3 y anteriores para conservar viviendas, instalaciones y simulaciones.
    const raw =
      localStorage.getItem(KEY) ??
      localStorage.getItem('calculadora-solar-cuba:v9') ??
      localStorage.getItem('calculadora-solar-cuba:v8') ??
      localStorage.getItem('calculadora-solar-cuba:v7') ??
      localStorage.getItem('calculadora-solar-cuba:v6') ??
      localStorage.getItem('calculadora-solar-cuba:v5') ??
      localStorage.getItem('calculadora-solar-cuba:v4') ??
      localStorage.getItem('calculadora-solar-cuba:v3') ??
      localStorage.getItem('calculadora-solar-cuba:v1') ??
      localStorage.getItem('calculadora-solar-cuba:v2');
    if (raw) parsed = migrate(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return createInitialState();
  }
  if (!isRecord(parsed)) return createInitialState();

  const catalogs = base;
  // Catálogo: los elementos guardados se sanean uno a uno y se completan con
  // las plantillas que falten (por id). Un panel con potencia inválida se
  // corrige, no se propaga como «miles de paneles».
  const mergeSanitized = <T extends { id: string }>(stored: unknown, sanitize: (v: unknown) => T | null, defaults: T[]): T[] => {
    const own: T[] = [];
    const seen = new Set<string>();
    for (const raw of Array.isArray(stored) ? (stored as unknown[]) : []) {
      const item = sanitize(raw);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      own.push(item);
    }
    const missing = defaults.filter((item) => !seen.has(item.id)).map((item) => ({ ...item }));
    return [...own, ...missing];
  };
  const panels = mergeSanitized<PanelSpec>(parsed.panels, sanitizePanel, catalogs.panels);
  const batteries = mergeSanitized<BatterySpec>(parsed.batteries, sanitizeBattery, catalogs.batteries);
  const inverters = mergeSanitized<InverterSpec>(parsed.inverters, sanitizeInverter, catalogs.inverters);
  const powerStations = mergeSanitized<PowerStationSpec>(parsed.powerStations, sanitizePowerStation, catalogs.powerStations);
  const knownEquipmentIds = new Set([
    ...panels.map(({ id }) => id),
    ...batteries.map(({ id }) => id),
    ...inverters.map(({ id }) => id),
    ...powerStations.map(({ id }) => id),
  ]);
  const rawOffers = Array.isArray(parsed.offers) ? parsed.offers : legacyOffersFromCatalog(parsed);
  const offers = rawOffers
    .map((entry, index) => sanitizeOffer(entry, knownEquipmentIds, index))
    .filter((entry): entry is Offer => entry !== null);

  const storedVersion = typeof parsed.version === 'number' ? parsed.version : 1;

  // ── Migración v1/v2 → v3/v4; v3 ya contiene hogares e instalaciones. ──
  //  · Los perfiles de equipo (o los electrodomésticos sueltos) se convierten
  //    en hogares completos, con sus electrodomésticos intactos.
  //  · Se crea UNA instalación por hogar con el equipo que tenía seleccionado
  //    el usuario; las cantidades quedan a 0 y el asistente las pide. Ningún
  //    dato de consumo se pierde.
  const households: HouseholdProfile[] = [];
  if (storedVersion < 3) {
    const rawProfiles = Array.isArray(parsed.profiles) ? (parsed.profiles as unknown[]) : [];
    const seen = new Set<string>();
    rawProfiles.forEach((raw, index) => {
      const household = sanitizeHousehold(raw, index);
      if (household && !seen.has(household.id)) {
        seen.add(household.id);
        households.push(household);
      }
    });
    if (!households.length) {
      const legacyAppliances = Array.isArray(parsed.appliances)
        ? (parsed.appliances as unknown[]).map(sanitizeAppliance).filter((a): a is Appliance => a !== null)
        : [];
      households.push(
        sanitizeHousehold(
          { id: 'hogar-principal', name: 'Mi vivienda', appliances: legacyAppliances },
          0,
        ) as HouseholdProfile,
      );
    }
  } else {
    const rawHouseholds = Array.isArray(parsed.households) ? (parsed.households as unknown[]) : [];
    const seen = new Set<string>();
    rawHouseholds.forEach((raw, index) => {
      const household = sanitizeHousehold(raw, index);
      if (household && !seen.has(household.id)) {
        seen.add(household.id);
        households.push(household);
      }
    });
  }

  const installations: SystemConfiguration[] = [];
  if (storedVersion < 3 && households.length) {
    const first = households[0];
    const params = sanitizeParams(parsed.params);
    // El límite de importación antiguo vivía en `gridInput.maxPowerW`.
    params.gridMaxPowerW = sanitizeGridInput(parsed.gridInput).maxPowerW;
    installations.push(
      sanitizeSystem(
        {
          id: uid('inst'),
          householdProfileId: first.id,
          name: 'Instalación migrada',
          panelId: parsed.panelId,
          panelCount: 0,
          batteryId: parsed.batteryId,
          batteryCount: 1,
          inverterId: parsed.inverterId,
          installationType: parsed.installationType,
          params,
          origin: 'user',
          createdAt: new Date().toISOString(),
        },
        households,
        { panels, batteries, inverters, powerStations },
        0,
      ) as SystemConfiguration,
    );
  } else {
    const rawSystems = Array.isArray(parsed.installations) ? (parsed.installations as unknown[]) : [];
    const seen = new Set<string>();
    rawSystems.forEach((raw, index) => {
      const system = sanitizeSystem(raw, households, { panels, batteries, inverters, powerStations }, index);
      if (system && !seen.has(system.id)) {
        seen.add(system.id);
        installations.push(system);
      }
    });
  }

  const simulations = (Array.isArray(parsed.simulations) ? (parsed.simulations as unknown[]) : [])
    .map(sanitizeSnapshot)
    .filter((s): s is SimulationSnapshot => s !== null)
    .slice(0, 50);

  const requestedActive = storedVersion < 3 ? parsed.activeProfileId : parsed.activeHouseholdId;
  const activeHouseholdId =
    typeof requestedActive === 'string' && households.some((h) => h.id === requestedActive)
      ? requestedActive
      : (households[0]?.id ?? '');
  const forActive = installations.filter((s) => s.householdProfileId === activeHouseholdId);
  const activeInstallationId =
    typeof parsed.activeInstallationId === 'string' &&
    forActive.some((s) => s.id === parsed.activeInstallationId)
      ? parsed.activeInstallationId
      : (forActive[0]?.id ?? null);

  return {
    ...base,
    province: isCubanProvince(parsed.province) ? parsed.province : null,
    households,
    installations,
    simulations,
    activeHouseholdId,
    activeInstallationId,
    panels,
    batteries,
    inverters,
    powerStations,
    offers,
    version: SCHEMA_VERSION,
  };
}

export function saveState(state: AppState): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...state, version: SCHEMA_VERSION }));
    // Una vez guardada correctamente la nueva estructura, se retiran las
    // claves antiguas que aún podían contener la configuración editable anterior.
    for (const legacyKey of [
      'calculadora-solar-cuba:v1',
      'calculadora-solar-cuba:v2',
      'calculadora-solar-cuba:v3',
      'calculadora-solar-cuba:v4',
      'calculadora-solar-cuba:v5',
      'calculadora-solar-cuba:v6',
      'calculadora-solar-cuba:v7',
      'calculadora-solar-cuba:v8',
      'calculadora-solar-cuba:v9',
    ]) {
      try {
        localStorage.removeItem(legacyKey);
      } catch {
        // Una clave antigua que no pueda borrarse no invalida el nuevo guardado.
      }
    }
    return true;
  } catch {
    // Modo privado o cuota agotada: la aplicación sigue funcionando en memoria.
    return false;
  }
}

export function clearState(): void {
  try {
    // La clave cambia de versión: se limpian también las antiguas para no
    // dejar datos obsoletos que puedan confundir.
    for (const key of ['calculadora-solar-cuba:v1', 'calculadora-solar-cuba:v2', 'calculadora-solar-cuba:v3', 'calculadora-solar-cuba:v4', 'calculadora-solar-cuba:v5', 'calculadora-solar-cuba:v6', 'calculadora-solar-cuba:v7', 'calculadora-solar-cuba:v8']) {
      try {
        localStorage.removeItem(key);
      } catch {
        // Sin almacenamiento disponible.
      }
    }
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Sin almacenamiento disponible.
    }
  } catch {
    // Sin almacenamiento disponible.
  }
}

export function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
