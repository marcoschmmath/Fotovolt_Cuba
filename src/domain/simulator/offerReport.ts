/**
 * Informe de una oferta comercial introducida por el usuario.
 *
 * Una oferta se simula igual que una instalación diseñada en la
 * app: mismo motor, mismos 24 escenarios, mismos comportamientos de cocción.
 * Lo que cambia es que los datos vienen del vendedor y pueden faltar.
 *
 * Regla de honestidad (§10.2): lo que no se declara, no se inventa. La
 * compatibilidad eléctrica queda «sin verificar» cuando falta un dato
 * imprescindible, aunque la simulación energética se complete con las
 * hipótesis declaradas.
 */

import type { BatterySpec, DesignParams, Diagnostic, InverterSpec, MpptSpec, PanelSpec } from '../core/types';
import { applianceVoltageRequirements, checkInverterCompatibility, type TechnicalVerificationStatus } from '../calculator/inverter';
import { batteryModuleDischargeW } from '../calculator/battery';
import { checkBalancedArrayConfiguration } from '../calculator/pv';
import { electricalDemand } from '../calculator/loads';
import { systemParams, type SystemConfiguration } from '../system/types';
import { effectivePriority } from '../household/types';
import type { HouseholdProfile } from '../household/types';
import { COOKING_WINDOW_EXTENDED, evaluateSystem, GRID_ASSIST_UNVERIFIED, POWER_ESTIMATE_UNVERIFIED, SIMULATION_BALANCE_INVALID, type SystemEvaluation } from './scenarioGrid';

/** Equipo ofertado, tal y como lo introduce el usuario. */
export interface OfferEquipmentForm {
  /** Identidad y procedencia de la ficha elegida; opcionales para borradores antiguos. */
  panelBrand?: string;
  /** ID de una estación existente; en ese caso batería e inversor se consideran integrados. */
  powerStationId?: string;
  panelModel?: string;
  panelIsDemo?: boolean;
  panelNote?: string;
  panelSourceUrl?: string;
  batteryBrand?: string;
  batteryModel?: string;
  batteryChemistry?: string;
  batteryIsDemo?: boolean;
  batteryNote?: string;
  batterySourceUrl?: string;
  inverterBrand?: string;
  inverterModel?: string;
  inverterIsDemo?: boolean;
  inverterNote?: string;
  inverterSourceUrl?: string;
  panelCount: number;
  panelW: number;
  panelVocV: number;
  panelVmppV: number;
  panelIscA: number;
  panelImppA: number;
  panelTempCoeffVoc: number;
  panelTempCoeffPmpp: number;
  panelNoct: number;
  batteryCount: number;
  batteryKwhEach: number;
  batteryV: number;
  batteryCapacityAh: number;
  batteryMaxDischargeW: number;
  batteryMaxDischargeA?: number;
  batteryMaxChargeW: number;
  batteryDod: number;
  batteryChargeEff: number;
  batteryDischargeEff: number;
  inverterRatedW: number;
  inverterSurgeW: number;
  inverterSurgeSeconds?: number;
  inverterMaxPvInputW: number;
  /** Tensión PV absoluta máxima independiente de las entradas MPPT. */
  inverterMaxPvVoltageV?: number;
  /** Conserva todas las entradas MPPT de la ficha seleccionada. */
  inverterMppt?: MpptSpec[];
  inverterEfficiency: number;
  /** Máximo combinado de carga PV + AC (salida DC a batería). */
  inverterMaxChargeA: number;
  inverterMaxPvChargeA?: number;
  inverterGridChargerA?: number;
  inverterMaxDischargeA: number;
  inverterBatteryVoltageV: number;
  inverterAcVoltage?: 0 | 110 | 220 | 'both';
  /** Potencia de cargador AC declarada. 0 o vacío = no carga desde red. */
  inverterGridChargerW: number;
  mpptMaxV: number;
  mpptMinV: number;
  mpptMaxA: number;
  mpptMaxW: number;
}

export interface OfferCompatibilityReport {
  status: TechnicalVerificationStatus;
  /** true sólo si TODO lo imprescindible está declarado y verificado. */
  verified: boolean;
  diagnostics: Diagnostic[];
  /** Datos que faltan para poder verificar la instalación. */
  missing: string[];
}

/** Especificaciones construidas desde el formulario, con lo declarado. */
export function buildOfferSpecs(form: OfferEquipmentForm): {
  panel: PanelSpec;
  battery: BatterySpec;
  inverter: InverterSpec;
} {
  const note = 'Equipo introducido desde una oferta. Sin ficha técnica verificada.';
  const declared = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0);
  return {
    panel: {
      id: 'oferta-panel',
      brand: form.panelBrand?.trim() ?? '',
      model: form.panelModel?.trim() || 'Panel ofertado',
      powerW: Math.max(0, form.panelW),
      vmppV: declared(form.panelVmppV),
      imppA: declared(form.panelImppA),
      vocV: declared(form.panelVocV),
      iscA: declared(form.panelIscA),
      tempCoeffVoc: form.panelTempCoeffVoc,
      tempCoeffPmpp: form.panelTempCoeffPmpp,
      noct: declared(form.panelNoct) || 45, // 45 = plantilla; si no declaró, queda en `missing`
      isReference: false,
      ...(form.panelIsDemo ? { isDemo: true } : {}),
      sourceUrl: form.panelSourceUrl,
      note: form.panelNote || note,
    },
    battery: {
      id: 'oferta-bateria',
      brand: form.batteryBrand?.trim() ?? '',
      model: form.batteryModel?.trim() || 'Batería ofertada',
      nominalKwh: Math.max(0.01, form.batteryKwhEach),
      nominalV: declared(form.batteryV),
      capacityAh: Math.max(0, form.batteryCapacityAh),
      maxChargeW: Math.max(0, form.batteryMaxChargeW),
      maxDischargeW: declared(form.batteryMaxDischargeW),
      maxDischargeA: declared(form.batteryMaxDischargeA ?? 0) || undefined,
      dod: Math.min(1, Math.max(0.05, form.batteryDod)),
      chargeEff: Math.min(1, Math.max(0.5, form.batteryChargeEff)),
      dischargeEff: Math.min(1, Math.max(0.5, form.batteryDischargeEff)),
      chemistry: form.batteryChemistry?.trim() ?? '',
      isReference: false,
      ...(form.batteryIsDemo ? { isDemo: true } : {}),
      sourceUrl: form.batterySourceUrl,
      note: form.batteryNote || note,
    },
    inverter: {
      id: 'oferta-inversor',
      brand: form.inverterBrand?.trim() ?? '',
      model: form.inverterModel?.trim() || 'Inversor ofertado',
      ratedW: Math.max(1, form.inverterRatedW),
      surgeW: declared(form.inverterSurgeW),
      surgeSeconds: Math.max(0, form.inverterSurgeSeconds ?? 0),
      efficiency: Math.min(1, Math.max(0.5, form.inverterEfficiency)),
      maxPvInputW: Math.max(0, form.inverterMaxPvInputW),
      maxPvVoltageV: declared(form.inverterMaxPvVoltageV === undefined ? form.mpptMaxV : form.inverterMaxPvVoltageV),
      mppt: form.inverterMppt?.length
        ? form.inverterMppt.map((row) => ({
            maxVoltageV: declared(row.maxVoltageV),
            minVoltageV: declared(row.minVoltageV),
            maxCurrentA: declared(row.maxCurrentA),
            maxPowerW: declared(row.maxPowerW),
          }))
        : [{
            maxVoltageV: declared(form.mpptMaxV),
            minVoltageV: declared(form.mpptMinV),
            maxCurrentA: declared(form.mpptMaxA),
            maxPowerW: declared(form.mpptMaxW),
          }],
      batteryVoltageV: declared(form.inverterBatteryVoltageV),
      maxChargeA: Math.max(0, form.inverterMaxChargeA),
      maxPvChargeA: declared(form.inverterMaxPvChargeA ?? 0) || undefined,
      gridChargerA: declared(form.inverterGridChargerA ?? 0) || undefined,
      maxDischargeA: Math.max(0, form.inverterMaxDischargeA),
      gridChargerW: declared(form.inverterGridChargerW) || undefined,
      acVoltages: form.inverterAcVoltage === 'both' ? [110, 220] : form.inverterAcVoltage ? [form.inverterAcVoltage] : [],
      isReference: false,
      ...(form.inverterIsDemo ? { isDemo: true } : {}),
      sourceUrl: form.inverterSourceUrl,
      note: form.inverterNote || note,
    },
  };
}

/** Configuración de instalación a partir de la oferta (guarda como instalación). */
export function offerToSystem(form: OfferEquipmentForm, householdProfileId: string, name: string, params: DesignParams): SystemConfiguration {
  return {
    id: '',
    householdProfileId,
    name,
    panelId: 'oferta-panel',
    panelCount: Math.max(0, Math.round(form.panelCount)),
    batteryId: 'oferta-bateria',
    batteryCount: form.powerStationId ? 1 : Math.max(0, Math.round(form.batteryCount)),
    inverterId: 'oferta-inversor',
    ...(form.powerStationId ? { powerStationId: form.powerStationId } : {}),
    installationType: 'hybrid',
    params,
    origin: 'offer',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Revisión eléctrica previa de los tres equipos ofertados.
 * Sólo comprueba la interconexión inversor-batería-campo FV; no necesita
 * conocer aún los electrodomésticos de la vivienda.
 */
export function checkOfferEquipmentCompatibility(input: {
  form: OfferEquipmentForm;
  panel: PanelSpec;
  battery: BatterySpec;
  inverter: InverterSpec;
}): OfferCompatibilityReport {
  const { form, panel, battery, inverter } = input;
  const check = checkInverterCompatibility({
    inverter,
    battery,
    panel,
    panelCount: Math.max(0, Math.round(form.panelCount)),
    batteryCount: Math.max(1, Math.round(form.batteryCount)),
    continuousW: 0,
    peakW: 0,
    params: systemParams(),
  });
  return {
    status: check.status,
    verified: check.status === 'verified',
    diagnostics: check.diagnostics,
    missing: check.diagnostics.filter((item) => item.level !== 'error').map((item) => item.message),
  };
}

/**
 * Comprobaciones técnicas de la oferta. Lo que no está declarado se lista como
 * «missing» y la verificación global queda en falso.
 */
export function checkOfferCompatibility(input: {
  household: HouseholdProfile;
  form: OfferEquipmentForm;
  panel: PanelSpec;
  battery: BatterySpec;
  inverter: InverterSpec;
  evaluation?: SystemEvaluation | null;
}): OfferCompatibilityReport {
  const { household, form, panel, battery, inverter } = input;
  const missing: string[] = [];
  if (!(form.panelVocV > 0)) missing.push('Tensión Voc del panel');
  if (!(form.panelVmppV > 0)) missing.push('Tensión Vmp del panel');
  if (!(form.panelIscA > 0)) missing.push('Corriente Isc del panel');
  if (!inverter.mppt.some((mppt) => mppt.maxVoltageV > 0 && mppt.minVoltageV > 0)) missing.push('Límites de tensión del MPPT');
  if (!(batteryModuleDischargeW(battery) > 0)) missing.push('Límite continuo de descarga de la batería (W o A con tensión nominal)');
  if (!(form.batteryMaxChargeW > 0)) missing.push('Potencia máxima de carga de la batería');
  if (!(form.panelNoct > 0)) missing.push('NOCT del panel');
  if (!(form.panelTempCoeffVoc < 0)) missing.push('Coeficiente térmico Voc del panel');
  if (!(form.panelTempCoeffPmpp < 0)) missing.push('Coeficiente térmico de potencia del panel');
  if (!(form.batteryV > 0)) missing.push('Tensión nominal del banco');
  if (!form.inverterAcVoltage) missing.push('Tensión de salida AC del inversor');
  if (!(form.inverterBatteryVoltageV > 0)) missing.push('Tensión de batería admitida por el inversor');
  if (!(form.inverterMaxChargeA > 0)) missing.push('Corriente máxima de carga del inversor');
  if (!(form.inverterMaxDischargeA > 0)) missing.push('Corriente máxima de descarga del inversor');
  if (!(form.inverterSurgeW > 0)) missing.push('Potencia de arranque del inversor');

  const appliances = household.appliances.map((a) => ({ ...a, priority: effectivePriority(a, household.night) }));
  // Misma potencia continua y de pico que el resto de la app (cocina incluida).
  const { continuousW, peakW } = electricalDemand({ ...household, appliances }, systemParams());

  const diagnostics: Diagnostic[] = [];
  const array = checkBalancedArrayConfiguration(panel, inverter, Math.max(0, Math.round(form.panelCount)), systemParams());
  if (array.status === 'insufficient') {
    diagnostics.push({
      level: 'warning',
      code: 'STRING_INSUFFICIENT',
      message: array.violations[0] ?? 'Faltan datos eléctricos del panel o del MPPT para verificar la conexión de los paneles.',
    });
  } else if (array.status === 'incompatible') {
    for (const violation of array.violations) {
      diagnostics.push({ level: 'error', code: 'STRING_INFEASIBLE', message: violation });
    }
  } else {
    diagnostics.push({
      level: 'info',
      code: 'STRING_OK',
      message: `SolarAPP encuentra ${array.totalStrings} strings de ${array.panelsPerString} panel(es), distribuidos de forma equilibrada: ${array.stringsPerMppt.join(' / ')} por MPPT.`,
    });
  }

  const inverterCheck = checkInverterCompatibility({
    inverter,
    battery,
    panel,
    panelCount: Math.max(0, Math.round(form.panelCount)),
    batteryCount: Math.max(1, Math.round(form.batteryCount)),
    continuousW,
    peakW,
    ...applianceVoltageRequirements(household.appliances),
    params: systemParams(),
  });
  diagnostics.push(...inverterCheck.diagnostics);

  if (missing.length) {
    diagnostics.push({
      level: 'warning',
      code: 'OFFER_MISSING_DATA',
      message: `La oferta no declara: ${missing.join(', ')}. La simulación usa hipótesis declaradas y esas comprobaciones quedan SIN VERIFICAR.`,
    });
  }

  const evaluation = input.evaluation === undefined
    ? evaluateSystem({ household, system: offerToSystem(form, household.id, 'Oferta', systemParams()), panel, battery, inverter })
    : input.evaluation;
  const simulationDiagnostics = Object.values(evaluation?.behaviors ?? {}).flatMap((outcome) =>
    [...outcome.diagnostics, ...outcome.blackout.diagnostics].filter(({ code }) =>
      [POWER_ESTIMATE_UNVERIFIED, GRID_ASSIST_UNVERIFIED, COOKING_WINDOW_EXTENDED, SIMULATION_BALANCE_INVALID].includes(code),
    ),
  );
  // Sólo los errores de las comprobaciones físicas son incompatibilidades.
  // Un fallo del balance impide verificar el resultado pero no prueba un problema eléctrico.
  const status = diagnostics.some(({ level }) => level === 'error') ? 'incompatible'
    : inverterCheck.status !== 'verified' || array.status !== 'verified' || missing.length > 0 || simulationDiagnostics.length > 0 || !evaluation
      ? 'partial' : 'verified';
  diagnostics.push(...new Map(simulationDiagnostics.map((diagnostic) => [diagnostic.message, diagnostic])).values());
  return { status, verified: status === 'verified', diagnostics, missing };
}
