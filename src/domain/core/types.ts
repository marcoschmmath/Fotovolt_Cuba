/**
 * Tipos compartidos del dominio energético.
 * Esta capa no contiene ninguna referencia a React ni a la interfaz.
 */

export type Priority = 'critical' | 'important' | 'discretionary';
export type Schedule = 'day' | 'night' | 'both' | 'custom';
export type LoadProfileKind = 'constant' | 'cyclic' | 'modulated';

/** Periodo al que se refiere el consumo de una etiqueta. */
export type ConsumptionPeriod = 'day' | 'month' | 'year';

/** Consumo de UN equipo tal como lo dice su etiqueta (kWh por día, mes o año). */
export interface LabelConsumption {
  kwh: number;
  per: ConsumptionPeriod;
}

export type ApplianceUsage =
  | { kind: 'continuous'; dailyKwh: number }
  | { kind: 'time-window'; startHour: number; endHour: number }
  | { kind: 'per-use'; usesPerDay: number; energyPerUseKwh: number; durationMinutes: number; powerW: number }
  | { kind: 'weekly-cycle'; cyclesPerWeek: number; energyPerCycleKwh: number; durationMinutes: number; powerW: number };

export interface Appliance {
  id: string;
  name: string;
  category: string;
  icon: string;
  quantity: number;
  /** Tensión nominal de alimentación. null/undefined significa que falta confirmarla. */
  voltage?: 110 | 220 | null;
  /** Potencia eléctrica activa en W (no térmica). */
  powerW: number;
  /** Horas de uso al día. */
  hoursPerDay: number;
  /** Franja horaria de uso. */
  schedule: Schedule;
  /** Hora de inicio cuando schedule === 'custom'. */
  startHour: number;
  priority: Priority;
  /** Factor de arranque: 1 = sin pico, 3-6 típico en motores y compresores. */
  surgeFactor: number;
  /** Duración de arranque orientativa asignada por tipo de equipo; nunca se pide al usuario. */
  surgeDurationSeconds?: number;
  /** Fracción del tiempo activo en la que el equipo consume su potencia nominal. */
  dutyCycle: number;
  profile: LoadProfileKind;
  /** Modelo específico de utilización. Cuando existe, es la fuente autorizada del equipo. */
  usage?: ApplianceUsage;
  /** Indica si puede preparar una comida completa y asociarse a una actividad de cocina. */
  mealPrep?: boolean;
  /** Comidas de las que este equipo es responsable; evita contabilizarlo también como carga ordinaria. */
  cookingMealIds?: string[];
  /**
   * Consumo de la etiqueta, por equipo. Si existe, MANDA sobre `powerW`: la
   * potencia mientras funciona se deduce de él (ver `consumption.ts`) y la
   * energía diaria coincide con la de la etiqueta. `powerW` se conserva como
   * valor de reserva al volver a introducir la potencia.
   */
  consumption?: LabelConsumption;
  /** BTU/h conocidos (sólo climatización). Nunca se confunden con vatios. */
  btuPerHour?: number;
  /** true cuando powerW se estimó a partir de BTU/h y aún no se corrigió con la placa. */
  powerIsEstimate?: boolean;
  /** Origen de la potencia instantánea independiente de la energía de etiqueta. */
  instantaneousPowerSource?: 'known' | 'estimated' | 'unknown';
  /** Eficiencia energética usada para estimar W a partir de BTU/h. */
  eer?: number;
  note?: string;
  custom?: boolean;
}

export interface SolarInputs {
  /** Horas solares pico (energía incidente diaria en kWh/m²). Hipótesis configurable. */
  hsp: number;
  sunrise: number;
  sunset: number;
  ambientC: number;
  noct: number;
  /** Coeficiente térmico de potencia, por °C (normalmente negativo). */
  tempCoeffPmpp: number;
  /** Factor de orientación/inclinación respecto al óptimo (0.8 - 1.0). */
  tiltFactor: number;
  /** Pérdidas por sombras y suciedad (0 - 0.3). */
  shading: number;
}

export interface MpptSpec {
  maxVoltageV: number;
  minVoltageV: number;
  maxCurrentA: number;
  maxPowerW: number;
}

export interface PanelSpec {
  id: string;
  brand: string;
  model: string;
  powerW: number;
  vmppV: number;
  imppA: number;
  vocV: number;
  iscA: number;
  tempCoeffVoc: number;
  tempCoeffPmpp: number;
  noct: number;
  /** Precio opcional. Undefined = no configurado, nunca se inventa. */
  price?: number;
  currency?: 'USD' | 'CUP';
  /** Enlace a la ficha o fuente del fabricante, cuando existe. */
  sourceUrl?: string;
  /** Elemento inventado sólo para validar flujos de prueba; no es producto comercial. */
  isDemo?: boolean;
  isReference?: boolean;
  note?: string;
}

export interface InverterSpec {
  id: string;
  brand: string;
  model: string;
  /** Potencia continua en W (AC). */
  ratedW: number;
  /** Potencia de arranque/sobrecarga admitida en W. */
  surgeW: number;
  /** Segundos que admite la sobrecarga. */
  surgeSeconds: number;
  efficiency: number;
  /** Potencia PV máxima admitida en entrada (W). */
  maxPvInputW: number;
  /** Máxima tensión absoluta de entrada PV (V). */
  maxPvVoltageV: number;
  mppt: MpptSpec[];
  /** Tensión nominal del banco de baterías (V). */
  batteryVoltageV: number;
  /** Máxima corriente DC COMBINADA hacia batería (PV + cargador AC), en A. */
  maxChargeA: number;
  /** Límite específico de corriente DC de carga desde PV hacia la batería, en A. */
  maxPvChargeA?: number;
  /** Límite específico de corriente DC de carga desde red/AC hacia la batería, en A. */
  gridChargerA?: number;
  maxDischargeA: number;
  /**
   * Potencia del cargador AC→DC interno (red → batería) en W, declarada por el
   * fabricante. Ausente o 0 = el inversor NO puede cargar la batería desde la
   * red: la simulación nunca lo dará por hecho.
   */
  gridChargerW?: number;
  acVoltages: Array<110 | 220>;
  price?: number;
  currency?: 'USD' | 'CUP';
  /** Enlace a la ficha o fuente del fabricante, cuando existe. */
  sourceUrl?: string;
  /** Elemento inventado sólo para validar flujos de prueba; no es producto comercial. */
  isDemo?: boolean;
  isReference?: boolean;
  note?: string;
}

export interface BatterySpec {
  id: string;
  brand: string;
  model: string;
  nominalKwh: number;
  nominalV: number;
  capacityAh: number;
  maxChargeW: number;
  maxDischargeW: number;
  /** Corriente DC continua por módulo; ausente si no está declarada. */
  maxDischargeA?: number;
  dod: number;
  chargeEff: number;
  dischargeEff: number;
  chemistry: string;
  price?: number;
  currency?: 'USD' | 'CUP';
  /** Enlace a la ficha o fuente del fabricante, cuando existe. */
  sourceUrl?: string;
  /** Elemento inventado sólo para validar flujos de prueba; no es producto comercial. */
  isDemo?: boolean;
  isReference?: boolean;
  note?: string;
}


/**
 * Estación de energía portátil (equipo todo-en-uno).
 *
 * La batería y el inversor/MPPT internos se conservan como una pareja cerrada:
 * el recomendador puede añadir paneles compatibles, pero nunca combinar estos
 * componentes internos con baterías o inversores externos.
 */
export interface PowerStationSpec {
  id: string;
  brand: string;
  model: string;
  battery: BatterySpec;
  inverter: InverterSpec;
  /** Precio de la estación completa; nunca se suma el precio de sus partes internas. */
  price?: number;
  currency?: 'USD' | 'CUP';
  sourceUrl?: string;
  /** La ficha mezcla datos publicados con parámetros provisionales de integración. */
  provisionalSpecs?: boolean;
  /** Descripción exacta de salida AC cuando no coincide con 110/220 V nominales. */
  acOutputDescription?: string;
  isDemo?: boolean;
  isReference?: boolean;
  note?: string;
}

/**
 * Parámetros de diseño, todos configurables. Ningún valor se presenta como
 * dato universal exacto: la interfaz los muestra como hipótesis.
 */
export interface DesignParams {
  stepMinutes: number;
  nightStart: number;
  nightEnd: number;
  dayStart: number;
  dayEnd: number;
  hsp: number;
  /** @deprecated Conservado para leer instalaciones antiguas; el dimensionamiento FV usa pérdidas explícitas del simulador. */
  systemEfficiency: number;
  inverterEfficiency: number;
  safetyFactor: number;
  autonomyDays: number;
  dod: number;
  batteryChargeEff: number;
  batteryDischargeEff: number;
  /**
   * Eficiencia AC→DC del cargador (red → batería). Hipótesis: los equipos no
   * suelen declararla en ficha. Nunca es la eficiencia DC→AC del inversor.
   */
  chargerEfficiency: number;
  minSoc: number;
  /** Temperatura mínima estimada para calcular Voc en el peor caso. */
  minAmbientC: number;
  ambientC: number;
  noct: number;
  tempCoeffVoc: number;
  tempCoeffPmpp: number;
  tiltFactor: number;
  shading: number;
  /** EER orientativo para estimar vatios eléctricos a partir de BTU/h. */
  acEer: number;
  cyclicCycleMinutes: number;
  /**
   * Límite provisional de importación de la vivienda (W). Valor centralizado
   * `DEFAULT_CUBA_RESIDENTIAL_GRID_LIMIT_W = 3000`: no es una norma oficial,
   * sólo una hipótesis revisable por el instalador.
   */
  gridMaxPowerW: number;
}

export interface GridModel {
  /** Disponibilidad de red por intervalo; longitud = intervalos del día. */
  available: boolean[];
  /** Potencia máxima de importación de la vivienda (W). */
  maxPowerW: number;
  voltage: 110 | 220 | 'both';
}

export interface EnergySystemConfig {
  panel: PanelSpec;
  panelCount: number;
  battery: BatterySpec;
  batteryCount: number;
  inverter: InverterSpec;
  appliances: Appliance[];
  grid: GridModel;
  solar: SolarInputs;
  params: DesignParams;
}

export interface IntervalResult {
  /** Índice cronológico dentro del período reproducido (0 = primer intervalo). */
  index: number;
  /** Índice del reloj civil 00:00–24:00, independiente de la hora de inicio. */
  clockIndex: number;
  hour: number;
  /** Cargas que el perfil considera activas/programadas durante este intervalo. */
  activeLoads: Array<{
    id: string;
    name: string;
    powerW: number;
    kind: 'appliance' | 'cooking';
  }>;
  /** Máxima potencia solicitada por cargas que coinciden dentro de este intervalo (W, no promedio). */
  peakDemandW?: number;
  /** Hora civil exacta del pico instantáneo, en [0, 24). */
  peakDemandAtHour?: number;
  /** Equipos y potencias que componen el máximo simultáneo del intervalo. */
  peakDemandLoads?: Array<{
    id: string;
    name: string;
    powerW: number;
    kind: 'appliance' | 'cooking';
  }>;
  pvDcW: number;
  pvAcW: number;
  pvClippedW: number;
  demandW: number;
  demandByPriorityW: Record<Priority, number>;
  servedW: number;
  unservedW: number;
  /** Energía servida por prioridad en kWh (no en W). */
  servedByPriorityKwh: Record<Priority, number>;
  /** Energía no servida por prioridad en kWh (no en W). */
  unservedByPriorityKwh: Record<Priority, number>;
  /**
   * Potencia media (W) de la demanda que no se atendió porque la potencia
   * simultánea superaba la que el sistema podía entregar en ese momento.
   * Es parte de `unservedW`; 0 si la potencia nunca fue el límite.
   */
  shedW?: number;
  /** Importación total de red del intervalo: carga + recarga de batería. */
  gridW: number;
  /** De la red, la parte que alimenta directamente la carga AC. */
  gridToLoadW: number;
  /** De la red, la parte que recarga la batería (medida en el lado AC). */
  gridChargeW: number;
  /** Energía almacenada en la batería en el intervalo (lado batería). */
  batteryChargeW: number;
  /** De esa recarga, la aportada por el array (lado batería). */
  batteryChargePvW: number;
  /** De esa recarga, la aportada por la red (lado batería). */
  batteryChargeGridW: number;
  batteryDischargeAcW: number;
  batteryDrawnDcW: number;
  /** Energía DC del array desaprovechada: nunca se exporta a la red. */
  curtailedW: number;
  soc: number;
  /** Pérdidas de conversión AC↔DC en el intervalo. */
  inverterLossW: number;
  /** Pérdidas internas de la batería (carga y descarga) en el intervalo. */
  batteryLossW: number;
}

export interface SimulationTotals {
  demandKwh: number;
  servedKwh: number;
  unservedKwh: number;
  pvProducedKwh: number;
  /** Energía DC del array aprovechada: carga directa + recarga. */
  pvUsedKwh: number;
  /** Energía servida directamente a la carga por los paneles (kWh). */
  pvToLoadKwh: number;
  /** Energía DC del array descartada por el límite de entrada del inversor. */
  pvClippedKwh: number;
  /** Importación total de red (a carga y a batería), medida en AC. */
  gridKwh: number;
  /** Energía realmente almacenada en la batería (lado batería). */
  batteryChargeKwh: number;
  /** Energía retirada del almacén (lado batería). */
  batteryDischargeKwh: number;
  /** Energía DC del array desaprovechada: nunca se exporta a la red. */
  curtailedKwh: number;
  unservedByPriorityKwh: Record<Priority, number>;
  /** Comidas modeladas por el perfil del hogar. */
  cookingMealsTotal: number;
  /** Comidas cubiertas con carbón/gas en lugar de electricidad. */
  cookingMealsSubstituted: number;
  /** Comidas programadas eléctricamente que el sistema no pudo servir. */
  cookingMealsUnmet: number;
  /** Energía eléctrica evitada por el combustible alternativo (kWh). */
  cookingEnergyAvoidedKwh: number;
  /** Cobertura de la demanda (energía servida / demanda). */
  coverage: number;
  /** Fracción solar: energía de origen PV (directa + almacenada) / demanda. */
  solarFraction: number;
  maxDemandW: number;
  finalSoc: number;
  minSoc: number;
  /** Envolvente máxima de funcionamiento + márgenes de arranque coincidentes (W). */
  peakSurgeW: number;
  /** Hora civil en que se alcanza la envolvente de diseño, si hay cargas. */
  peakSurgeAtHour?: number;
  /** Equipos y contribución al pico de diseño; no equivale a una medición de arranque real. */
  peakSurgeLoads?: Array<{
    id: string;
    name: string;
    kind: 'appliance' | 'cooking';
    runningW: number;
    surgeExtraW: number;
    surgeW: number;
  }>;
}

export interface Diagnostic {
  level: 'info' | 'warning' | 'error';
  code: string;
  message: string;
}

/**
 * Resultado de la planificación de cocción que usó la simulación.
 * Se guarda en el resultado para que la interfaz pueda explicar qué pasó con
 * cada comida sin volver a calcularlo.
 */
export interface CookingPlacement {
  activityId: string;
  label: string;
  startIndex: number;
  /** Intervalos que toca el proceso: la duración real redondeada hacia arriba. */
  intervals: number;
  /** Potencia máxima de diseño de la comida (W), incluido margen si es estimada. */
  powerW: number;
  /** false si la potencia procede de una estimación y no de placa verificada. */
  powerKnown?: boolean;
  /** Energía de la comida (kWh): la declarada por los equipos asociados, sin redondeos temporales. */
  energyKwh: number;
  /** Duración real del proceso (h). Puede ser menor que `intervals × paso`. */
  durationHours: number;
  windowStartIndex: number;
  windowEndIndex: number;
  /** true si la preparación tuvo que extenderse fuera de una ventana demasiado corta. */
  windowExceeded?: boolean;
  /** Cubierta con carbón/gas: no hubo demanda eléctrica. */
  coveredByFuel: boolean;
  /** Energía eléctrica evitada por usar el combustible alternativo (kWh). */
  avoidedDemandKwh: number;
  /** Fracción de la energía servida eléctricamente (la completa el motor). */
  electricalCoverage: number;
}

export interface CookingPlanSummary {
  placements: CookingPlacement[];
  avoidedDemandKwh: number;
  mealsCoveredByFuel: number;
}

export interface SimulationResult {
  intervals: IntervalResult[];
  totals: SimulationTotals;
  diagnostics: Diagnostic[];
  /** Cocción planificada durante la simulación, cuando el perfil la declara. */
  cooking?: CookingPlanSummary;
  /** Diferencia AC entre entradas y salidas por intervalo (debe ser ~0). */
  maxBalanceErrorKwh: number;
  valid: boolean;
}
