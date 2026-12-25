import type {
  Appliance,
  BatterySpec,
  DesignParams,
  Diagnostic,
  InverterSpec,
  PanelSpec,
} from '../core/types';
import { batteryDischargeLimits } from './battery';
import { checkBalancedArrayConfiguration } from './pv';
import type { StartSurgeProfile } from './loads';

export type TechnicalVerificationStatus = 'verified' | 'partial' | 'incompatible';

/**
 * HEURÍSTICA DE DISEÑO (no límite del fabricante): demanda sostenida ≤ 80 % de ratedW.
 * El 20 % restante es reserva frente a variaciones y temperatura; no representa
 * un límite universal ni garantiza una vida útil concreta.
 */
export const INVERTER_CONTINUOUS_LOAD_FACTOR = 0.8;

/** HEURÍSTICA: reserva estándar; no determina la compatibilidad física del inversor. */
export function meetsRecommendedContinuousReserve(
  inverter: Pick<InverterSpec, 'ratedW'>,
  continuousW: number,
): boolean {
  return continuousW <= inverter.ratedW * INVERTER_CONTINUOUS_LOAD_FACTOR + 1e-9;
}

export interface InverterCheck {
  /** Puede simularse energéticamente si no hay incompatibilidades conocidas. */
  compatible: boolean;
  /** Distingue compatibilidad verificada de una simulación basada en datos parciales. */
  status: TechnicalVerificationStatus;
  diagnostics: Diagnostic[];
}

/** Tensiones requeridas por las cargas y cantidad de equipos aún sin declarar. */
export function applianceVoltageRequirements(appliances: readonly Pick<Appliance, 'voltage'>[]): {
  requiredVoltages: Array<110 | 220>;
  unassignedVoltageCount: number;
} {
  const required = new Set<110 | 220>();
  let unassignedVoltageCount = 0;
  for (const appliance of appliances) {
    if (appliance.voltage === 110 || appliance.voltage === 220) required.add(appliance.voltage);
    else unassignedVoltageCount += 1;
  }
  return { requiredVoltages: [...required].sort((a, b) => a - b), unassignedVoltageCount };
}

function add(
  list: Diagnostic[],
  level: Diagnostic['level'],
  code: string,
  message: string,
): void {
  list.push({ level, code, message });
}

interface InverterBankOptions {
  inverter: InverterSpec;
  battery: BatterySpec;
  /** Número de baterías en paralelo; escala la potencia total admisible del BMS. */
  batteryCount?: number;
  continuousW: number;
  peakW: number;
  /** Perfiles orientativos de arranque simultáneo calculados desde los equipos del hogar. */
  surgeProfiles?: readonly StartSurgeProfile[];
  /** Tensiones AC que necesitan los electrodomésticos. */
  requiredVoltages?: readonly (110 | 220)[];
  /** Electrodomésticos antiguos o pendientes sin tensión individual confirmada. */
  unassignedVoltageCount?: number;
  params: DesignParams;
}

/** Comprobaciones AC y del banco, independientes del campo fotovoltaico. */
export function checkInverterBank(options: InverterBankOptions): Diagnostic[] {
  const { inverter, battery, continuousW, peakW, requiredVoltages = [], params } = options;
  const surgeProfiles = options.surgeProfiles ?? [];
  const batteryCount = Math.max(1, Math.floor(options.batteryCount ?? 1));
  const diagnostics: Diagnostic[] = [];
  const requiredContinuous = continuousW / INVERTER_CONTINUOUS_LOAD_FACTOR;

  if ((options.unassignedVoltageCount ?? 0) > 0) {
    add(diagnostics, 'info', 'APPLIANCE_VOLTAGE_UNKNOWN', `Falta seleccionar 110 V o 220 V en ${options.unassignedVoltageCount} equipo(s).`);
  }
  const outputDescription = inverter.acOutputDescription ?? '';
  if (/trif[aá]sica|230\\s*\\/\\s*400/i.test(outputDescription)) {
    add(diagnostics, 'error', 'AC_PHASE_UNSUPPORTED', `La ficha describe una salida ${outputDescription}; esta app sólo dimensiona salidas domésticas monofásicas o split-phase de 110/220 V.`);
  } else if (inverter.acVoltages.length === 0) {
    add(diagnostics, 'info', 'AC_VOLTAGE_UNKNOWN', 'El vendedor no indicó si la salida admite 110 V, 220 V o ambas. Compruébalo antes de instalar.');
  } else {
    for (const voltage of requiredVoltages) {
      if (inverter.acVoltages.includes(voltage)) continue;
      add(
        diagnostics,
        'error',
        `AC_OUTPUT_${voltage}_MISSING`,
        voltage === 220
          ? 'Los equipos que funcionan con 220 V no se pueden usar con este inversor porque no tiene salida de 220 V.'
          : 'Los equipos que funcionan con 110 V no se pueden usar con este inversor porque no tiene salida de 110 V.',
      );
    }
  }

  // RESTRICCIÓN FÍSICA: la demanda continua nunca puede superar la potencia
  // nominal AC declarada. El 80 % se evalúa aparte como heurística de recomendación.
  if (continuousW > inverter.ratedW) {
    add(
      diagnostics,
      'error',
      'INV_RATED',
      `Potencia continua insuficiente: se estiman ${Math.round(continuousW)} W y el inversor declara ${inverter.ratedW} W.`,
    );
  } else if (!meetsRecommendedContinuousReserve(inverter, continuousW)) {
    add(
      diagnostics,
      'warning',
      'INV_CONTINUOUS_RESERVE',
      `La demanda sostenida estimada (${Math.round(continuousW)} W) utiliza ${Math.round(continuousW / inverter.ratedW * 100)} % de la potencia nominal. No supera el límite continuo declarado, pero excede la reserva orientativa del ${Math.round(INVERTER_CONTINUOUS_LOAD_FACTOR * 100)} % usada para kits estándar; para cumplirla harían falta al menos ${Math.round(requiredContinuous)} W nominales.`,
    );
  }

  if (inverter.surgeW > 0) {
    const maximumOverloadSeconds = Math.max(0, ...surgeProfiles.map((profile) => {
      const ordered = [...profile.surges]
        .filter((item) => item.extraW > 0 && item.durationSeconds > 0)
        .sort((a, b) => a.durationSeconds - b.durationSeconds);
      let activeExtraW = ordered.reduce((sum, item) => sum + item.extraW, 0);
      if (profile.runningW + activeExtraW <= inverter.ratedW + 1e-6) return 0;
      let overloadSeconds = 0;
      for (let index = 0; index < ordered.length;) {
        const duration = ordered[index].durationSeconds;
        overloadSeconds = duration;
        while (index < ordered.length && Math.abs(ordered[index].durationSeconds - duration) <= 1e-9) {
          activeExtraW -= ordered[index].extraW;
          index += 1;
        }
        if (profile.runningW + activeExtraW <= inverter.ratedW + 1e-6) break;
      }
      return overloadSeconds;
    }));
    if (inverter.surgeW < peakW) {
      add(diagnostics, 'error', 'INV_SURGE', `Arranque insuficiente: se estiman ${Math.round(peakW)} W de pico y el inversor admite ${inverter.surgeW} W.`);
    } else if (maximumOverloadSeconds > 0 && !(inverter.surgeSeconds > 0)) {
      add(diagnostics, 'info', 'INV_SURGE_DURATION_UNKNOWN', 'La amplitud del pico cabe en la ficha, pero falta el tiempo de sobrecarga para comprobar la duración estimada del arranque.');
    } else if (maximumOverloadSeconds > inverter.surgeSeconds + 1e-6) {
      add(diagnostics, 'error', 'INV_SURGE_DURATION', `La potencia supera el límite continuo durante aproximadamente ${maximumOverloadSeconds.toFixed(1)} s; el inversor sólo admite la sobrecarga durante ${inverter.surgeSeconds} s.`);
    } else {
      add(diagnostics, 'info', 'INV_SURGE_OK', maximumOverloadSeconds > 0
        ? `Pico estimado de ${Math.round(peakW)} W; sobrecarga sobre la potencia continua durante hasta ${maximumOverloadSeconds.toFixed(1)} s (límite declarado: ${inverter.surgeSeconds} s).`
        : `Margen de arranque: ${Math.round(inverter.surgeW - peakW)} W sobre el pico estimado.`);
    }
  } else {
    add(diagnostics, 'info', 'INV_SURGE_UNKNOWN', 'No se conoce la potencia de sobrecarga. La simulación usa sólo la potencia continua y no acredita capacidad de arranque adicional.');
  }

  // Un banco LiFePO₄ de 51,2 V es equivalente a la clase de 48 V.
  if (battery.nominalV > 0 && inverter.batteryVoltageV > 0) {
    const voltageDifference = Math.abs(battery.nominalV - inverter.batteryVoltageV);
    const voltageCompatible =
      voltageDifference <= 5 || Math.abs(battery.nominalV - inverter.batteryVoltageV) / Math.max(1, inverter.batteryVoltageV) <= 0.12;
    if (!voltageCompatible) {
      add(diagnostics, 'error', 'BATT_VOLTAGE', `Tensión de batería incompatible: banco de ${battery.nominalV} V frente a ${inverter.batteryVoltageV} V del inversor.`);
    }
  } else {
    add(diagnostics, 'info', 'BATT_VOLTAGE_UNKNOWN', 'Falta la tensión nominal del banco o la tensión de batería admitida por el inversor. No se puede verificar esta conexión.');
  }

  const dischargeEfficiency = battery.dischargeEff > 0 ? battery.dischargeEff : params.batteryDischargeEff;
  const inverterEfficiency = inverter.efficiency > 0 ? inverter.efficiency : params.inverterEfficiency;
  // Con A continuos explícitos no se infiere la capacidad transitoria del BMS.
  // Las fichas antiguas en W conservan el chequeo conservador basado en el pico.
  const explicitCurrent = (battery.maxDischargeA ?? 0) > 0;
  const requiredAcW = explicitCurrent ? continuousW : peakW;
  const combinedEfficiency = dischargeEfficiency * inverterEfficiency;
  const batteryDcRequiredW = requiredAcW > 0 ? requiredAcW / combinedEfficiency : 0;
  const peakDcRequiredW = peakW > 0 ? peakW / combinedEfficiency : 0;
  const hasBankVoltage = battery.nominalV > 0;
  const dischargeA = hasBankVoltage ? batteryDcRequiredW / battery.nominalV : 0;
  const { bankW, inverterW, effectiveW } = batteryDischargeLimits(battery, batteryCount, inverter);
  if (inverterW > 0 && batteryDcRequiredW > inverterW) {
    add(diagnostics, 'error', 'INV_DISCHARGE_A', `Corriente de descarga estimada ${dischargeA.toFixed(0)} A supera el límite de ${inverter.maxDischargeA} A.`);
  } else if (!hasBankVoltage) {
    add(diagnostics, 'info', 'INV_DISCHARGE_UNVERIFIED', 'Falta la tensión nominal del banco. La simulación no cuenta con descarga de la batería.');
  } else if (!(inverterW > 0)) {
    add(diagnostics, 'info', 'INV_DISCHARGE_UNKNOWN', 'No se declara la corriente máxima de descarga del inversor. La simulación no cuenta con descarga de la batería.');
  }
  if (inverter.maxChargeA <= 0) {
    add(diagnostics, 'info', 'INV_CHARGE_UNKNOWN', 'No se declara el límite combinado de carga del inversor. Para no sobreestimar la recarga, la simulación no acredita carga hacia la batería.');
  }
  if (!(inverter.gridChargerW && inverter.gridChargerW > 0) && !(inverter.gridChargerA && inverter.gridChargerA > 0)) {
    add(diagnostics, 'info', 'GRID_CHARGER_UNKNOWN', 'No se conoce el límite del cargador AC (W de entrada o A de salida DC). No se cuenta con carga de batería desde la red.');
  }
  if (bankW > 0 && batteryDcRequiredW > bankW) {
    add(diagnostics, 'error', 'BATT_DISCHARGE_W', `La demanda ${explicitCurrent ? 'continua' : 'de pico'} exige aproximadamente ${Math.round(batteryDcRequiredW)} W desde el banco y supera la potencia máxima conjunta de descarga (${Math.round(bankW)} W para ${batteryCount} batería(s)).`);
  } else if (!(bankW > 0)) {
    add(diagnostics, 'info', 'BATT_DISCHARGE_UNKNOWN', 'No hay un límite continuo de descarga del BMS utilizable en W. La simulación no cuenta con descarga de la batería.');
  }

  if (explicitCurrent && effectiveW > 0 && peakDcRequiredW > effectiveW && batteryDcRequiredW <= effectiveW) {
    add(diagnostics, 'info', 'BATT_DISCHARGE_PEAK_UNVERIFIED', 'El pico de arranque supera el límite continuo de descarga. No se conoce la capacidad transitoria del banco y del inversor DC; la simulación no acredita potencia por encima de ese límite.');
  }

  return diagnostics;
}

/** A diferencia del buscador de strings, esta comprobación no aplica tolerancia. */
export function exceedsPvInputPower(inverter: InverterSpec, pvDcW: number): boolean {
  return inverter.maxPvInputW > 0 && pvDcW > inverter.maxPvInputW;
}

export function checkInverterCompatibility(options: InverterBankOptions & {
  panel: PanelSpec;
  panelCount: number;
}): InverterCheck {
  const { inverter, battery, panel, panelCount, params } = options;
  const diagnostics = checkInverterBank(options);
  const pvDcW = panelCount * panel.powerW;
  if (exceedsPvInputPower(inverter, pvDcW)) {
    add(diagnostics, 'error', 'PV_INPUT', `Array de ${pvDcW} W por encima de la entrada PV máxima (${inverter.maxPvInputW} W).`);
  } else if (inverter.maxPvInputW <= 0) {
    add(diagnostics, 'info', 'PV_INPUT_UNKNOWN', 'No se declara la potencia fotovoltaica máxima admitida. No se puede comprobar el tamaño total del campo solar.');
  }

  const arrayCheck = checkBalancedArrayConfiguration(panel, inverter, panelCount, params);
  if (arrayCheck.status === 'insufficient') {
    add(
      diagnostics,
      'info',
      'PV_STRINGS_UNVERIFIED',
      arrayCheck.violations[0] ?? 'Faltan datos eléctricos para comprobar la conexión de los paneles. La simulación energética puede continuar.',
    );
  } else if (arrayCheck.status === 'incompatible') {
    diagnostics.push(...arrayCheck.violations.map((message) => ({ level: 'error' as const, code: 'MPPT', message })));
  } else {
    add(diagnostics, 'info', 'MPPT_OK', arrayCheck.notes[0]);
    if (arrayCheck.notes.some((note) => note.includes('hipótesis'))) {
      add(diagnostics, 'info', 'PV_THERMAL_ESTIMATE', arrayCheck.notes[arrayCheck.notes.length - 1]);
    }
  }

  if (inverter.efficiency <= 0) {
    add(diagnostics, 'info', 'INV_EFFICIENCY_ESTIMATED', `No se conoce la eficiencia del inversor. Se utiliza la hipótesis configurable del ${Math.round(params.inverterEfficiency * 100)} %.`);
  }
  if (battery.dod <= 0 || battery.chargeEff <= 0 || battery.dischargeEff <= 0 || battery.maxChargeW <= 0) {
    add(diagnostics, 'info', 'BATTERY_PARAMETERS_ESTIMATED', 'Faltan parámetros de batería (DoD, eficiencias o límite de carga). La simulación utiliza hipótesis internas explícitas.');
  }

  const incompatible = diagnostics.some((diagnostic) => diagnostic.level === 'error');
  const partialCodes = new Set([
    'AC_VOLTAGE_UNKNOWN', 'APPLIANCE_VOLTAGE_UNKNOWN', 'BATT_VOLTAGE_UNKNOWN', 'INV_SURGE_UNKNOWN', 'INV_SURGE_DURATION_UNKNOWN',
    'INV_DISCHARGE_UNKNOWN', 'INV_DISCHARGE_UNVERIFIED', 'INV_CHARGE_UNKNOWN', 'BATT_DISCHARGE_UNKNOWN',
    'BATT_DISCHARGE_PEAK_UNVERIFIED', 'PV_INPUT_UNKNOWN', 'PV_STRINGS_UNVERIFIED', 'PV_THERMAL_ESTIMATE',
    'INV_EFFICIENCY_ESTIMATED', 'BATTERY_PARAMETERS_ESTIMATED',
  ]);
  const partial = diagnostics.some((diagnostic) => partialCodes.has(diagnostic.code));
  return {
    compatible: !incompatible,
    status: incompatible ? 'incompatible' : partial ? 'partial' : 'verified',
    diagnostics,
  };
}

/** Selecciona el inversor compatible más pequeño que cubre la demanda. */
export function selectInverter(options: {
  inverters: InverterSpec[];
  battery: BatterySpec;
  panel: PanelSpec;
  panelCount: number;
  /** Número de baterías en paralelo; escala la potencia total admisible del BMS. */
  batteryCount?: number;
  continuousW: number;
  peakW: number;
  requiredVoltages?: readonly (110 | 220)[];
  unassignedVoltageCount?: number;
  params: DesignParams;
}): { inverter: InverterSpec | null; rejected: Array<{ inverter: InverterSpec; check: InverterCheck }> } {
  const rejected: Array<{ inverter: InverterSpec; check: InverterCheck }> = [];
  const valid = options.inverters
    .map((inverter) => ({
      inverter,
      check: checkInverterCompatibility({ ...options, inverter }),
    }))
    .filter((entry) => {
      if (!entry.check.compatible) rejected.push(entry);
      return entry.check.compatible;
    })
    .sort((a, b) => a.inverter.ratedW - b.inverter.ratedW);
  return { inverter: valid[0]?.inverter ?? null, rejected };
}
