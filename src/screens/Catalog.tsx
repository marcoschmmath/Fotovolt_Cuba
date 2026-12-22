import { ScreenHeading } from '../ui/ScreenHeading';
import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { useState } from 'react';
import { useApp } from '../app/AppContext';
import type { BatterySpec, InverterSpec, PanelSpec, PowerStationSpec } from '../domain/core/types';
import { batteryModuleDischargeW } from '../domain/calculator/battery';
import { eligibleCatalog } from '../domain/recommender/recommend';
import { CATALOG_SOURCES } from '../domain/catalog/verifiedEquipment';
import { SPEC_PROMPT } from '../domain/config/prompt';
import { uid, type AppState } from '../domain/persistence/storage';
import { CUBAN_PROVINCES, isCubanProvince, provinceName, type CubanProvince } from '../domain/geography/provinces';
import { OFFERS, offersFor } from '../domain/catalog/showcase';
import { Badge, Button, Field, Note, NumberField, Panel, TextField, Toast, useClipboard, fmtKwh, fmtW } from '../ui/components';
import { Icon } from '../ui/icons';

type Kind = 'panels' | 'batteries' | 'inverters' | 'powerStations';
type Draft = Record<string, string | number | MpptRow[] | number[]>;

interface MpptRow { maxVoltageV: number; minVoltageV: number; maxCurrentA: number; maxPowerW: number }
interface OfferDraft { equipmentId: string; seller: string; price: string; currency: 'USD' | 'CUP'; province: string; date: string; details: string }

interface FieldDef {
  key: string;
  label: string;
  step?: number;
  unit?: string;
  hint?: string;
  /** Mínimo explícito: permite negativos (coeficientes térmicos, C8). */
  min?: number;
  max?: number;
  required?: boolean;
}

const FIELDS: Record<Kind, FieldDef[]> = {
  panels: [
    { key: 'powerW', label: 'Potencia nominal', unit: 'W', step: 10, min: 1, required: true, hint: 'Dato básico: normalmente aparece en grande en la etiqueta (p. ej. 550 W).'},
    { key: 'vmppV', label: 'Tensión Vmp', unit: 'V', step: 0.1, min: 0, hint: 'Opcional: ayuda a verificar la tensión de trabajo de cada string.' },
    { key: 'imppA', label: 'Corriente Imp', unit: 'A', step: 0.1, min: 0, hint: 'Opcional: corriente en el punto de máxima potencia.' },
    { key: 'vocV', label: 'Tensión Voc', unit: 'V', step: 0.1, min: 0, hint: 'Opcional, pero necesaria junto con Vmp para comprobar strings y tensión máxima en frío.' },
    { key: 'iscA', label: 'Corriente Isc', unit: 'A', step: 0.1, min: 0, hint: 'Opcional: se utiliza para verificar la corriente admisible del MPPT.' },
    { key: 'tempCoeffVoc', label: 'Coef. temperatura Voc', step: 0.0001, min: -0.01, max: 0, hint: 'Opcional: por °C, normalmente negativo (p. ej. −0,0028).' },
    { key: 'tempCoeffPmpp', label: 'Coef. temperatura potencia', step: 0.0001, min: -0.01, max: 0, hint: 'Opcional: por °C, normalmente negativo (p. ej. −0,0035).' },
    { key: 'noct', label: 'NOCT', unit: '°C', min: 20, max: 80, hint: 'Opcional: si falta, se usa la hipótesis térmica general de SolarAPP.' },
  ],
  batteries: [
    { key: 'nominalKwh', label: 'Capacidad nominal', unit: 'kWh', step: 0.1, min: 0.1, required: true, hint: 'Dato básico: energía nominal anunciada de la batería.' },
    { key: 'nominalV', label: 'Tensión nominal', unit: 'V', min: 1, required: true, hint: 'Dato básico: por ejemplo 12,8 V, 25,6 V o 51,2 V.' },
    { key: 'capacityAh', label: 'Capacidad', unit: 'Ah', min: 0, hint: 'Opcional: informativa; si ya conoces kWh no es necesaria para estimar energía.' },
    { key: 'maxChargeW', label: 'Potencia máxima de carga', unit: 'W', step: 100, min: 0, hint: 'Opcional: si no se conoce se estima un límite conservador de 0,2 C.' },
    { key: 'maxDischargeA', label: 'Corriente máxima de descarga continua por módulo', unit: 'A', min: 0, max: 10000, hint: 'Indica el límite continuo del BMS, no el pico. Los A se convierten sólo con la tensión nominal del módulo.' },
    { key: 'maxDischargeW', label: 'Potencia máxima de descarga continua por módulo', unit: 'W', step: 100, min: 0, hint: 'Alternativa si la ficha da W. Si declaras ambos y se pueden convertir los A, se usa el menor límite.' },
    { key: 'dod', label: 'Profundidad de descarga (DoD)', step: 0.05, min: 0.05, max: 1, hint: 'Opcional: si no se conoce se utiliza la hipótesis de DoD de la instalación.' },
    { key: 'chargeEff', label: 'Eficiencia de carga', step: 0.01, min: 0.5, max: 1, hint: 'Opcional: si falta se utiliza la hipótesis general del sistema.' },
    { key: 'dischargeEff', label: 'Eficiencia de descarga', step: 0.01, min: 0.5, max: 1, hint: 'Opcional: si falta se utiliza la hipótesis general del sistema.' },
  ],
  inverters: [
    { key: 'ratedW', label: 'Potencia continua', unit: 'W', step: 100, min: 1, required: true, hint: 'Dato básico: potencia nominal de salida del inversor.' },
    { key: 'maxPvInputW', label: 'Potencia fotovoltaica máxima admitida', unit: 'W', step: 100, min: 1, required: true, hint: 'Dato básico: cuántos W de paneles permite conectar el vendedor/fabricante.' },
    { key: 'batteryVoltageV', label: 'Tensión del banco de baterías', unit: 'V', min: 1, required: true, hint: 'Dato básico: clase de batería admitida (12, 24 o 48 V; 51,2 V corresponde normalmente a sistemas de 48 V).' },
    { key: 'surgeW', label: 'Potencia de arranque / pico', unit: 'W', step: 100, min: 0, hint: 'Opcional: si no se conoce, no se supone una capacidad de sobrecarga adicional.' },
    { key: 'surgeSeconds', label: 'Duración del pico', unit: 's', min: 0, hint: 'Opcional: duración admitida de la sobrecarga.' },
    { key: 'efficiency', label: 'Eficiencia máxima', step: 0.01, min: 0.5, max: 1, hint: 'Opcional: si falta se utiliza la hipótesis editable del sistema.' },
    { key: 'maxPvVoltageV', label: 'Tensión PV máxima absoluta', unit: 'V', min: 0, hint: 'Opcional para energía; necesaria para verificar que la serie no excede la tensión máxima.' },
    { key: 'maxChargeA', label: 'Corriente máxima combinada de carga (PV + red)', unit: 'A', step: 1, min: 0, hint: 'Límite total DC de carga cuando PV y red cargan simultáneamente.' },
    { key: 'maxPvChargeA', label: 'Corriente máxima de carga desde PV', unit: 'A', step: 1, min: 0, hint: 'Opcional: límite específico del MPPT hacia el banco.' },
    { key: 'gridChargerA', label: 'Corriente máxima de carga desde red', unit: 'A', step: 1, min: 0, hint: 'Opcional: salida DC del cargador AC hacia el banco.' },
    { key: 'maxDischargeA', label: 'Corriente máxima de descarga de batería', unit: 'A', step: 1, min: 0, hint: 'Si no se declara, la simulación no cuenta con descarga desde la batería.' },
    { key: 'gridChargerW', label: 'Potencia de entrada AC del cargador desde red', unit: 'W', step: 100, min: 0, hint: 'Límite de entrada AC opcional; se combina con la corriente DC si ambos datos están disponibles.' },
  ],
  powerStations: [
    { key: 'nominalKwh', label: 'Capacidad integrada', unit: 'kWh', step: 0.1, min: 0.1, required: true, hint: 'Capacidad nominal de la batería interna.' },
    { key: 'nominalV', label: 'Tensión nominal de batería interna', unit: 'V', min: 1, required: true },
    { key: 'capacityAh', label: 'Capacidad interna', unit: 'Ah', min: 1, required: true },
    { key: 'maxChargeW', label: 'Potencia máxima de carga de batería', unit: 'W', step: 10, min: 1, required: true },
    { key: 'maxDischargeW', label: 'Potencia máxima continua del BMS', unit: 'W', step: 10, min: 1, required: true },
    { key: 'maxDischargeA', label: 'Corriente máxima continua del BMS', unit: 'A', step: 1, min: 1, required: true },
    { key: 'dod', label: 'Profundidad de descarga (DoD)', step: 0.01, min: 0.05, max: 1, required: true },
    { key: 'chargeEff', label: 'Eficiencia de carga de batería', step: 0.01, min: 0.5, max: 1, required: true },
    { key: 'dischargeEff', label: 'Eficiencia de descarga de batería', step: 0.01, min: 0.5, max: 1, required: true },
    { key: 'ratedW', label: 'Potencia continua de salida AC', unit: 'W', step: 10, min: 1, required: true },
    { key: 'surgeW', label: 'Potencia pico de salida AC', unit: 'W', step: 10, min: 1, required: true },
    { key: 'surgeSeconds', label: 'Duración de la potencia pico', unit: 's', min: 0.1, required: true },
    { key: 'efficiency', label: 'Eficiencia del inversor', step: 0.01, min: 0.5, max: 1, required: true },
    { key: 'maxPvInputW', label: 'Potencia solar máxima de entrada', unit: 'W', step: 10, min: 1, required: true },
    { key: 'maxPvVoltageV', label: 'Tensión FV máxima absoluta', unit: 'V', min: 1, required: true },
    { key: 'batteryVoltageV', label: 'Tensión del bus interno', unit: 'V', min: 1, required: true },
    { key: 'maxChargeA', label: 'Corriente combinada máxima de carga', unit: 'A', step: 1, min: 1, required: true },
    { key: 'maxPvChargeA', label: 'Corriente máxima de carga desde paneles', unit: 'A', step: 1, min: 1, required: true },
    { key: 'maxDischargeA_inverter', label: 'Corriente máxima de descarga del inversor', unit: 'A', step: 1, min: 1, required: true },
    { key: 'gridChargerW', label: 'Potencia del cargador AC', unit: 'W', step: 10, min: 0, hint: 'Al menos un límite de carga desde red (W o A) debe estar declarado.' },
    { key: 'gridChargerA', label: 'Corriente del cargador AC', unit: 'A', step: 1, min: 0, hint: 'Al menos un límite de carga desde red (W o A) debe estar declarado.' },
  ],
};

function scalarFieldValue(value: unknown): string | number {
  return typeof value === 'string' || typeof value === 'number' ? value : '';
}

function CatalogNumberField({
  field,
  value,
  onChange,
}: {
  field: FieldDef;
  value: string | number;
  onChange: (value: string) => void;
}) {
  return (
    <Field
      label={`${field.label} · ${field.required ? 'Necesario para simular' : 'Opcional'}`}
      hint={field.hint}
    >
      <div className="number-field">
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={String(value ?? '')}
          placeholder={field.required ? 'Introduce el valor' : 'No disponible'}
          aria-label={field.label}
          onChange={(event) => onChange(event.target.value)}
        />
        {field.unit && <span className="number-field__unit">{field.unit}</span>}
      </div>
    </Field>
  );
}

function newDraft(kind: Kind): Draft {
  const blankFields = Object.fromEntries(FIELDS[kind].map((field) => [field.key, '']));
  const common: Draft = { brand: '', model: '', ...blankFields };
  if (kind === 'batteries') common.chemistry = '';
  if (kind === 'inverters' || kind === 'powerStations') {
    common.mppt = [];
    common.acVoltages = [];
  }
  if (kind === 'powerStations') {
    common.chemistry = '';
    common.sourceUrl = '';
  }
  return common;
}

function toDraft(kind: Kind, item: PanelSpec | BatterySpec | InverterSpec | PowerStationSpec): Draft {
  const editable = (value: number) => value === 0 ? '' : String(value);
  const base: Draft = {
    brand: item.brand,
    model: item.model,
  };
  if (kind === 'panels') {
    const p = item as PanelSpec;
    Object.assign(base, {
      powerW: editable(p.powerW), vmppV: editable(p.vmppV), imppA: editable(p.imppA),
      vocV: editable(p.vocV), iscA: editable(p.iscA), tempCoeffVoc: editable(p.tempCoeffVoc),
      tempCoeffPmpp: editable(p.tempCoeffPmpp), noct: editable(p.noct),
    });
  } else if (kind === 'batteries') {
    const b = item as BatterySpec;
    Object.assign(base, {
      nominalKwh: editable(b.nominalKwh), nominalV: editable(b.nominalV), capacityAh: editable(b.capacityAh),
      maxChargeW: editable(b.maxChargeW), maxDischargeA: editable(b.maxDischargeA ?? 0),
      maxDischargeW: editable(b.maxDischargeW), dod: editable(b.dod),
      chargeEff: editable(b.chargeEff), dischargeEff: editable(b.dischargeEff), chemistry: b.chemistry,
    });
  } else if (kind === 'inverters') {
    const i = item as InverterSpec;
    const mppt: MpptRow[] = i.mppt.map((m) => ({
      maxVoltageV: m.maxVoltageV, minVoltageV: m.minVoltageV, maxCurrentA: m.maxCurrentA, maxPowerW: m.maxPowerW,
    }));
    Object.assign(base, {
      ratedW: editable(i.ratedW), surgeW: editable(i.surgeW), surgeSeconds: editable(i.surgeSeconds),
      efficiency: editable(i.efficiency), maxPvInputW: editable(i.maxPvInputW),
      maxPvVoltageV: editable(i.maxPvVoltageV), batteryVoltageV: editable(i.batteryVoltageV),
      maxChargeA: editable(i.maxChargeA), maxPvChargeA: editable(i.maxPvChargeA ?? 0),
      gridChargerA: editable(i.gridChargerA ?? 0), maxDischargeA: editable(i.maxDischargeA),
      gridChargerW: editable(i.gridChargerW ?? 0),
      mppt, acVoltages: [...i.acVoltages],
    });
  } else {
    const station = item as PowerStationSpec;
    const battery = station.battery;
    const inverter = station.inverter;
    const mppt: MpptRow[] = inverter.mppt.map((m) => ({
      maxVoltageV: m.maxVoltageV, minVoltageV: m.minVoltageV, maxCurrentA: m.maxCurrentA, maxPowerW: m.maxPowerW,
    }));
    Object.assign(base, {
      nominalKwh: editable(battery.nominalKwh), nominalV: editable(battery.nominalV),
      capacityAh: editable(battery.capacityAh), maxChargeW: editable(battery.maxChargeW),
      maxDischargeW: editable(battery.maxDischargeW), maxDischargeA: editable(battery.maxDischargeA ?? 0),
      dod: editable(battery.dod), chargeEff: editable(battery.chargeEff), dischargeEff: editable(battery.dischargeEff),
      chemistry: battery.chemistry,
      ratedW: editable(inverter.ratedW), surgeW: editable(inverter.surgeW),
      surgeSeconds: editable(inverter.surgeSeconds), efficiency: editable(inverter.efficiency),
      maxPvInputW: editable(inverter.maxPvInputW), maxPvVoltageV: editable(inverter.maxPvVoltageV),
      batteryVoltageV: editable(inverter.batteryVoltageV), maxChargeA: editable(inverter.maxChargeA),
      maxPvChargeA: editable(inverter.maxPvChargeA ?? 0), maxDischargeA_inverter: editable(inverter.maxDischargeA),
      gridChargerW: editable(inverter.gridChargerW ?? 0), gridChargerA: editable(inverter.gridChargerA ?? 0),
      mppt, acVoltages: [...inverter.acVoltages],
      sourceUrl: station.sourceUrl ?? '',
    });
  }
  return base;
}

/** Número del borrador; `''` = no introducido (no se convierte en 0). */
function draftNum(draft: Draft, key: string, fallback: number): number {
  const raw = draft[key];
  if (raw === '' || raw === undefined || raw === null) return fallback;
  const parsed = Number(String(raw).replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Igual que `draftNum`, para una fila del editor de MPPT. */
function rowNum(row: MpptRow, key: keyof MpptRow, fallback = 0): number {
  const parsed = Number(String(row[key] ?? '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function fromDraft(kind: Kind, draft: Draft, id: string): PanelSpec | BatterySpec | InverterSpec | PowerStationSpec {
  const num = (key: string) => draftNum(draft, key, 0);
  const common = {
    id,
    brand: String(draft.brand ?? '').trim(),
    model: String(draft.model ?? 'Equipo sin nombre').trim(),
    isReference: false,
    note: 'Datos introducidos por el usuario. Los campos opcionales vacíos permanecen como desconocidos; SolarAPP aplica hipótesis sólo a los parámetros energéticos que lo permiten.',
  };
  if (kind === 'panels') {
    return {
      ...common,
      powerW: num('powerW'), vmppV: num('vmppV'), imppA: num('imppA'), vocV: num('vocV'), iscA: num('iscA'),
      tempCoeffVoc: num('tempCoeffVoc'), tempCoeffPmpp: num('tempCoeffPmpp'), noct: num('noct'),
    } as PanelSpec;
  }
  if (kind === 'batteries') {
    return {
      ...common,
      nominalKwh: num('nominalKwh'), nominalV: num('nominalV'), capacityAh: num('capacityAh'),
      maxChargeW: num('maxChargeW'), maxDischargeA: num('maxDischargeA') || undefined,
      maxDischargeW: num('maxDischargeW'), dod: num('dod'),
      chargeEff: num('chargeEff'), dischargeEff: num('dischargeEff'),
      chemistry: String(draft.chemistry ?? '').trim(),
    } as BatterySpec;
  }
  const mppt = (Array.isArray(draft.mppt) ? (draft.mppt as MpptRow[]) : [])
    .map((m) => ({
      maxVoltageV: Math.max(0, rowNum(m, 'maxVoltageV')),
      minVoltageV: Math.max(0, rowNum(m, 'minVoltageV')),
      maxCurrentA: Math.max(0, rowNum(m, 'maxCurrentA')),
      maxPowerW: Math.max(0, rowNum(m, 'maxPowerW')),
    }))
    .filter((m) => m.maxVoltageV > 0 || m.minVoltageV > 0 || m.maxCurrentA > 0 || m.maxPowerW > 0);
  const voltages = Array.isArray(draft.acVoltages) ? (draft.acVoltages as number[]) : [];
  const acVoltages = [...new Set(voltages.filter((v) => v === 110 || v === 220))].sort() as Array<110 | 220>;
  if (kind === 'inverters') {
    return {
      ...common,
      ratedW: num('ratedW'), surgeW: num('surgeW'), surgeSeconds: num('surgeSeconds'), efficiency: num('efficiency'),
      maxPvInputW: num('maxPvInputW'), maxPvVoltageV: num('maxPvVoltageV'), batteryVoltageV: num('batteryVoltageV'),
      maxChargeA: num('maxChargeA'), maxPvChargeA: num('maxPvChargeA') || undefined,
      gridChargerA: num('gridChargerA') || undefined, maxDischargeA: num('maxDischargeA'),
      gridChargerW: num('gridChargerW'),
      mppt,
      acVoltages,
    } as InverterSpec;
  }
  const internalBattery: BatterySpec = {
    id: `${id}-battery`,
    brand: common.brand,
    model: `${common.model} · batería integrada`,
    nominalKwh: num('nominalKwh'),
    nominalV: num('nominalV'),
    capacityAh: num('capacityAh'),
    maxChargeW: num('maxChargeW'),
    maxDischargeW: num('maxDischargeW'),
    maxDischargeA: num('maxDischargeA'),
    dod: num('dod'),
    chargeEff: num('chargeEff'),
    dischargeEff: num('dischargeEff'),
    chemistry: String(draft.chemistry ?? '').trim(),
    isReference: false,
    note: common.note,
  };
  const internalInverter: InverterSpec = {
    id: `${id}-inverter`,
    brand: common.brand,
    model: `${common.model} · salida AC y MPPT integrados`,
    ratedW: num('ratedW'),
    surgeW: num('surgeW'),
    surgeSeconds: num('surgeSeconds'),
    efficiency: num('efficiency'),
    maxPvInputW: num('maxPvInputW'),
    maxPvVoltageV: num('maxPvVoltageV'),
    mppt,
    batteryVoltageV: num('batteryVoltageV'),
    maxChargeA: num('maxChargeA'),
    maxPvChargeA: num('maxPvChargeA'),
    gridChargerA: num('gridChargerA') || undefined,
    maxDischargeA: num('maxDischargeA_inverter'),
    gridChargerW: num('gridChargerW') || undefined,
    acVoltages,
    isReference: false,
    note: common.note,
  };
  return {
    ...common,
    battery: internalBattery,
    inverter: internalInverter,
    sourceUrl: String(draft.sourceUrl ?? '').trim() || undefined,
  } as PowerStationSpec;
}

/**
 * Validación de catálogo (M8): un producto inválido no se puede guardar ni
 * seleccionar. Antes un panel con `powerW = 0` se guardaba y el dimensionado
 * proponía miles de placas.
 */
function validateDraft(kind: Kind, draft: Draft): string[] {
  const errors: string[] = [];
  const value = (key: string) => draftNum(draft, key, Number.NaN);
  for (const field of FIELDS[kind].filter((item) => !item.required)) {
    const raw = String(draft[field.key] ?? '').trim();
    if (raw === '') continue;
    const parsed = Number(raw.replace(',', '.'));
    if (!Number.isFinite(parsed)) {
      errors.push(`${field.label}: introduce un número válido.`);
      continue;
    }
    if (field.min !== undefined && parsed < field.min) errors.push(`${field.label}: el mínimo es ${field.min}.`);
    if (field.max !== undefined && parsed > field.max) errors.push(`${field.label}: el máximo es ${field.max}.`);
  }
  if (!String(draft.model ?? '').trim()) errors.push('Escribe el modelo del equipo.');
  if (kind === 'panels') {
    if (!(value('powerW') > 0)) errors.push('La potencia nominal del panel es necesaria y debe ser mayor que 0 W.');
  }
  if (kind === 'batteries') {
    if (!(value('nominalKwh') > 0)) errors.push('La capacidad nominal es necesaria y debe ser mayor que 0 kWh.');
    if (!(value('nominalV') > 0)) errors.push('La tensión nominal es necesaria y debe ser mayor que 0 V.');
  }
  if (kind === 'inverters') {
    if (!(value('ratedW') > 0)) errors.push('La potencia continua es necesaria y debe ser mayor que 0 W.');
    if (!(value('maxPvInputW') > 0)) errors.push('La potencia fotovoltaica máxima admitida es necesaria para dimensionar el campo solar.');
    if (!(value('batteryVoltageV') > 0)) errors.push('La tensión nominal del banco de baterías es necesaria.');
    const mppt = Array.isArray(draft.mppt) ? (draft.mppt as MpptRow[]) : [];
    if (mppt.some((m) => Number(m.minVoltageV) > 0 && Number(m.maxVoltageV) > 0 && Number(m.minVoltageV) > Number(m.maxVoltageV))) {
      errors.push('En un MPPT la tensión mínima no puede superar la máxima.');
    }
    // La tensión AC puede quedar desconocida: en ese caso la simulación
    // energética continúa, pero la compatibilidad de salida no se verifica.
  }
  if (kind === 'powerStations') {
    const required = [
      'nominalKwh', 'nominalV', 'capacityAh', 'maxChargeW', 'maxDischargeW', 'maxDischargeA',
      'dod', 'chargeEff', 'dischargeEff', 'ratedW', 'surgeW', 'surgeSeconds', 'efficiency',
      'maxPvInputW', 'maxPvVoltageV', 'batteryVoltageV', 'maxChargeA', 'maxPvChargeA',
      'maxDischargeA_inverter',
    ];
    if (required.some((key) => !(value(key) > 0))) errors.push('Completa todos los límites necesarios de batería, inversor y entrada solar.');
    if (!(value('dod') <= 1) || !(value('chargeEff') <= 1) ||
        !(value('dischargeEff') <= 1) || !(value('efficiency') <= 1)) {
      errors.push('DoD y eficiencias deben estar entre 0 y 1.');
    }
    if (!String(draft.chemistry ?? '').trim()) errors.push('Indica la química de la batería integrada.');
    const mppt = Array.isArray(draft.mppt) ? (draft.mppt as MpptRow[]) : [];
    if (!mppt.length || mppt.some((m) =>
      !(rowNum(m, 'maxVoltageV') > rowNum(m, 'minVoltageV')) ||
      !(rowNum(m, 'minVoltageV') > 0) || !(rowNum(m, 'maxCurrentA') > 0) || !(rowNum(m, 'maxPowerW') > 0),
    )) {
      errors.push('Declara al menos un MPPT completo con tensión, corriente y potencia admisibles.');
    }
    const voltages = Array.isArray(draft.acVoltages) ? (draft.acVoltages as number[]) : [];
    if (!voltages.some((voltage) => voltage === 110 || voltage === 220)) {
      errors.push('Indica si la salida AC admite 110 V o 220 V. No se equiparan automáticamente 120 V o 230 V.');
    }
    if (!(value('gridChargerW') > 0) && !(value('gridChargerA') > 0)) {
      errors.push('Declara al menos un límite del cargador AC (W o A).');
    }
  }
  return errors;
}

function catalogDataQuality(kind: Kind, item: PanelSpec | BatterySpec | InverterSpec | PowerStationSpec): { label: string; tone: 'solar' | 'warning' } {
  if (kind === 'panels') {
    const panel = item as PanelSpec;
    if (!(panel.powerW > 0)) return { label: 'Faltan datos básicos', tone: 'warning' };
    const electrical = panel.vocV > 0 && panel.vmppV > 0 && (panel.iscA > 0 || panel.imppA > 0);
    return electrical
      ? { label: 'Simulable · conexión comprobable', tone: 'solar' }
      : { label: 'Simulable · conexión pendiente', tone: 'warning' };
  }

  if (kind === 'batteries') {
    const battery = item as BatterySpec;
    if (!(battery.nominalKwh > 0) || !(battery.nominalV > 0)) return { label: 'Faltan datos básicos', tone: 'warning' };
    const hasDeclaredDischarge = (batteryModuleDischargeW(battery) ?? 0) > 0;
    const declaredLimits = battery.maxChargeW > 0 && hasDeclaredDischarge && battery.dod > 0 && battery.chargeEff > 0 && battery.dischargeEff > 0;
    return declaredLimits
      ? { label: 'Simulable · límites declarados', tone: 'solar' }
      : { label: 'Simulable · datos técnicos parciales', tone: 'warning' };
  }

  if (kind === 'powerStations') {
    const station = item as PowerStationSpec;
    const complete = eligibleCatalog({
      panels: [], batteries: [], inverters: [], powerStations: [station],
    }).powerStations?.length === 1;
    return complete
      ? { label: 'Ficha completa · verificable', tone: 'solar' }
      : { label: 'Faltan límites para verificar', tone: 'warning' };
  }

  const inverter = item as InverterSpec;
  if (!(inverter.ratedW > 0) || !(inverter.maxPvInputW > 0) || !(inverter.batteryVoltageV > 0)) {
    return { label: 'Faltan datos básicos', tone: 'warning' };
  }
  const completeMppt = inverter.mppt.some((mppt) =>
    mppt.maxVoltageV > 0 && mppt.minVoltageV > 0 && mppt.maxCurrentA > 0 && mppt.maxPowerW > 0,
  );
  const electrical = inverter.maxPvVoltageV > 0 && completeMppt && inverter.acVoltages.length > 0;
  return electrical
    ? { label: 'Simulable · datos eléctricos ampliados', tone: 'solar' }
    : { label: 'Simulable · verificación parcial', tone: 'warning' };
}

function PromptCard() {
  const clipboard = useClipboard();
  return (
    <Panel tone="green">
      <div className="row">
        <span className="list-row__icon"><Icon name="spark" size={20} /></span>
        <div>
          <strong>¿No sabes qué valor poner?</strong>
          <p style={{ margin: '.25rem 0 0', fontSize: '.82rem' }}>
            Busca el modelo en Google o copia este prompt en una IA. Sustituye lo que está entre corchetes por los datos del equipo que piensas comprar.
          </p>
        </div>
      </div>
      <pre className="prompt-box">{SPEC_PROMPT}</pre>
      <Button variant="outline" icon="share" onClick={() => clipboard.copy(SPEC_PROMPT)}>Copiar prompt</Button>
      <Toast message={clipboard.message} tone={clipboard.error ? 'error' : 'info'} />
    </Panel>
  );
}

function CatalogScreen() {
  const { state, patch } = useApp();
  const [kind, setKind] = useState<Kind>('panels');
  const [editing, setEditing] = useState<Draft | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [offerDraft, setOfferDraft] = useState<OfferDraft | null>(null);
  const clipboard = useClipboard();

  const items = state[kind] as Array<PanelSpec | BatterySpec | InverterSpec | PowerStationSpec>;
  // La selección pertenece a la instalación activa: el catálogo sólo la
  // muestra, no la modifica. Sin instalación activa no hay «en uso».
  const activeSystem = state.installations.find((i) => i.id === state.activeInstallationId) ?? null;
  const selectedId = activeSystem
    ? kind === 'panels'
      ? activeSystem.panelId
      : kind === 'batteries'
        ? activeSystem.batteryId
        : kind === 'inverters'
          ? activeSystem.inverterId
          : activeSystem.powerStationId ?? ''
    : '';
  const isNew = editing !== null && editingId === null;
  const errors = editing ? validateDraft(kind, editing) : [];
  const offerEquipment = [
    ...state.panels.map((item) => ({ id: item.id, label: `Panel · ${item.brand} ${item.model}` })),
    ...state.batteries.map((item) => ({ id: item.id, label: `Batería · ${item.brand} ${item.model}` })),
    ...state.inverters.map((item) => ({ id: item.id, label: `Inversor · ${item.brand} ${item.model}` })),
    ...state.powerStations.map((item) => ({ id: item.id, label: `Estación · ${item.brand} ${item.model}` })),
  ];
  const rawOfferPrice = offerDraft?.price.trim() ?? '';
  const parsedOfferPrice = rawOfferPrice === '' ? undefined : Number(rawOfferPrice.replace(',', '.'));
  const validOfferDraft = Boolean(offerDraft &&
    offerEquipment.some((item) => item.id === offerDraft.equipmentId) &&
    offerDraft.seller.trim() && isCubanProvince(offerDraft.province) && offerDraft.date &&
    (rawOfferPrice === '' || (Number.isFinite(parsedOfferPrice) && parsedOfferPrice! > 0)));

  function beginOffer() {
    setOfferDraft({
      equipmentId: offerEquipment[0]?.id ?? '', seller: '', price: '', currency: 'USD',
      province: state.province ?? '', date: new Date().toISOString().slice(0, 10), details: '',
    });
  }

  function saveOffer() {
    if (!offerDraft || !validOfferDraft || !isCubanProvince(offerDraft.province)) return;
    patch({ offers: [...state.offers, {
      id: uid('offer'),
      equipmentId: offerDraft.equipmentId,
      seller: offerDraft.seller.trim(),
      ...(parsedOfferPrice !== undefined ? { price: parsedOfferPrice } : {}),
      currency: offerDraft.currency,
      date: offerDraft.date,
      provinces: [offerDraft.province as CubanProvince],
      ...(offerDraft.details.trim() ? { details: offerDraft.details.trim() } : {}),
    }] });
    setOfferDraft(null);
  }

  function removeOffer(id?: string) {
    if (!id) return;
    patch({ offers: state.offers.filter((offer) => offer.id !== id) });
  }

  function save() {
    if (!editing || errors.length > 0) return;
    const item = fromDraft(kind, editing, editingId ?? uid(kind));
    const list = state[kind] as Array<PanelSpec | BatterySpec | InverterSpec | PowerStationSpec>;
    const next = editingId ? list.map((x) => (x.id === editingId ? item : x)) : [...list, item];
    const payload = kind === 'panels'
      ? { panels: next as PanelSpec[] }
      : kind === 'batteries'
        ? { batteries: next as BatterySpec[] }
        : kind === 'inverters'
          ? { inverters: next as InverterSpec[] }
          : { powerStations: next as PowerStationSpec[] };

    // Al crear o editar la selección activa, actualiza la instalación, no
    // propiedades sueltas del estado global. Una estación sustituye ambas
    // piezas internas y fija la cantidad en una sola unidad.
    const affectsSelection = Boolean(activeSystem && (isNew || editingId === selectedId));
    const installationPatch = affectsSelection
      ? kind === 'panels'
        ? { panelId: item.id }
        : kind === 'batteries'
          ? { batteryId: item.id, batteryCount: 1, powerStationId: undefined }
          : kind === 'inverters'
            ? { inverterId: item.id, powerStationId: undefined }
            : {
                powerStationId: item.id,
                batteryId: (item as PowerStationSpec).battery.id,
                batteryCount: 1,
                inverterId: (item as PowerStationSpec).inverter.id,
              }
      : null;
    patch({
      ...payload,
      ...(installationPatch && activeSystem
        ? { installations: state.installations.map((installation) =>
            installation.id === activeSystem.id
              ? { ...installation, ...installationPatch, updatedAt: new Date().toISOString() }
              : installation,
          ) }
        : {}),
    } as Partial<AppState>);
    setEditing(null);
    setEditingId(null);
  }

  function remove(id: string) {
    if (kind !== 'powerStations' && items.length <= 1) return;
    if (kind === 'powerStations' && state.installations.some((installation) => installation.powerStationId === id)) return;
    const next = items.filter((x) => x.id !== id);
    const payload = kind === 'panels'
      ? { panels: next as PanelSpec[] }
      : kind === 'batteries'
        ? { batteries: next as BatterySpec[] }
        : kind === 'inverters'
          ? { inverters: next as InverterSpec[] }
          : { powerStations: next as PowerStationSpec[] };
    const selectionPatch = id === selectedId
      ? kind === 'panels'
        ? { panelId: next[0]?.id ?? '' }
        : kind === 'batteries'
          ? { batteryId: next[0]?.id ?? '' }
          : kind === 'inverters'
            ? { inverterId: next[0]?.id ?? '' }
            : { powerStationId: undefined }
      : null;
    patch({
      ...payload,
      offers: state.offers.filter((offer) => offer.equipmentId !== id),
      ...(selectionPatch && activeSystem
        ? { installations: state.installations.map((installation) =>
            installation.id === activeSystem.id
              ? { ...installation, ...selectionPatch, updatedAt: new Date().toISOString() }
              : installation,
          ) }
        : {}),
    } as Partial<AppState>);
  }

  return (
    <>
      <ScreenHeading label="Biblioteca técnica · Mis equipos" icon="catalog" title="Equipos que piensas comprar">
        El instalador no vende equipos. Añade los modelos que te interesan: se guardan sólo en este teléfono.
      </ScreenHeading>
      <Toast message={clipboard.message} tone={clipboard.error ? 'error' : 'info'} />

      <div className="segmented" role="group" aria-label="Tipo de equipo">
        {([['panels', 'Paneles'], ['batteries', 'Baterías'], ['inverters', 'Inversores'], ['powerStations', 'Estaciones']] as Array<[Kind, string]>).map(([value, label]) => (
          <button key={value} type="button" className={kind === value ? 'is-active' : ''} aria-pressed={kind === value} onClick={() => { setKind(value); setEditing(null); }}>{label}</button>
        ))}
      </div>

      {editing && (
        <Panel tone="paper">
          <h3>{editingId ? 'Editar equipo' : 'Nuevo equipo'}</h3>
          <div className="field-grid">
            <TextField label="Marca" value={String(editing.brand ?? '')} onChange={(v) => setEditing({ ...editing, brand: v })} placeholder="Ej.: MUST" />
            <TextField label="Modelo" value={String(editing.model ?? '')} onChange={(v) => setEditing({ ...editing, model: v })} />
          </div>
          <div style={{ marginTop: '.65rem' }}>
            <h4 style={{ marginBottom: '.35rem' }}>Datos básicos necesarios para simular</h4>
            <p className="field__hint">Con estos datos SolarAPP puede estimar producción, almacenamiento y potencia disponible. El resto puede añadirse más adelante.</p>
            <div className="field-grid">
              {FIELDS[kind].filter((field) => field.required).map((field) => (
                <CatalogNumberField
                  key={field.key}
                  field={field}
                  value={scalarFieldValue(editing[field.key])}
                  onChange={(v) => setEditing({ ...editing, [field.key]: v })}
                />
              ))}
            </div>
          </div>
          <details className="catalog-optional-details" style={{ marginTop: '.9rem' }}>
            <summary><strong>{kind === 'powerStations' ? 'Límites internos de la estación' : 'Datos técnicos opcionales'}</strong><span className="field__hint"> {kind === 'powerStations' ? 'Necesarios para comprobar los paneles y la salida AC.' : 'Puedes dejarlos vacíos si el vendedor no los facilita.'}</span></summary>
            <div className="field-grid" style={{ marginTop: '.65rem' }}>
              {FIELDS[kind].filter((field) => !field.required).map((field) => (
                <CatalogNumberField
                  key={field.key}
                  field={field}
                  value={scalarFieldValue(editing[field.key])}
                  onChange={(v) => setEditing({ ...editing, [field.key]: v })}
                />
              ))}
            </div>
            {(kind === 'inverters' || kind === 'powerStations') && (
              <div style={{ marginTop: '.7rem' }}>
                <span className="field__label">Datos de las entradas MPPT {kind === 'powerStations' ? '(obligatorios)' : '(opcionales)'}</span>
                <p className="field__hint">{kind === 'powerStations'
                  ? 'Registra cada entrada MPPT con sus límites exactos de tensión, corriente y potencia. Si falta algún límite, la estación no será candidata.'
                  : 'No configures aquí los strings. Puedes guardar sólo los límites que conozcas; SolarAPP comprobará una distribución automática usando las entradas MPPT que tengan todos sus límites declarados.'}</p>
                {(() => {
                  const rows = Array.isArray(editing.mppt) ? (editing.mppt as MpptRow[]) : [];
                  return (
                    <>
                      {rows.map((row, index) => (
                        <div key={index} className="field-grid" style={{ marginTop: '.4rem' }}>
                          <NumberField label={`MPPT ${index + 1}: tensión máx.`} value={row.maxVoltageV} min={0} unit="V" onChange={(v) => setEditing({ ...editing, mppt: rows.map((m, i) => (i === index ? { ...m, maxVoltageV: v } : m)) })} />
                          <NumberField label={`MPPT ${index + 1}: tensión mín.`} value={row.minVoltageV} min={0} unit="V" onChange={(v) => setEditing({ ...editing, mppt: rows.map((m, i) => (i === index ? { ...m, minVoltageV: v } : m)) })} />
                          <NumberField label={`MPPT ${index + 1}: corriente máx.`} value={row.maxCurrentA} min={0} unit="A" onChange={(v) => setEditing({ ...editing, mppt: rows.map((m, i) => (i === index ? { ...m, maxCurrentA: v } : m)) })} />
                          <NumberField label={`MPPT ${index + 1}: potencia máx.`} value={row.maxPowerW} min={0} unit="W" onChange={(v) => setEditing({ ...editing, mppt: rows.map((m, i) => (i === index ? { ...m, maxPowerW: v } : m)) })} />
                        </div>
                      ))}
                      <div className="row" style={{ marginTop: '.5rem' }}>
                        <Button variant="quiet" icon="plus" onClick={() => setEditing({ ...editing, mppt: [...rows, { maxVoltageV: 0, minVoltageV: 0, maxCurrentA: 0, maxPowerW: 0 }] })}>Añadir datos de un MPPT</Button>
                        {rows.length > 0 && <Button variant="danger" icon="trash" onClick={() => setEditing({ ...editing, mppt: [] })}>Borrar datos MPPT</Button>}
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </details>
          <div style={{ marginTop: '.6rem' }}>
            {(kind === 'batteries' || kind === 'powerStations') && <TextField label="Química" value={String(editing.chemistry ?? '')} onChange={(v) => setEditing({ ...editing, chemistry: v })} />}
            {kind === 'powerStations' && <TextField label="Enlace a la ficha técnica del fabricante" value={String(editing.sourceUrl ?? '')} onChange={(v) => setEditing({ ...editing, sourceUrl: v })} placeholder="https://..." />}
            {(kind === 'inverters' || kind === 'powerStations') && (
              <fieldset style={{ border: 0, padding: 0, margin: '.4rem 0 0' }}>
                <legend className="field__label">Tensiones de salida AC que admite {kind === 'powerStations' ? '(necesario para recomendar)' : '(opcional)'}</legend>
                <p className="field__hint">{kind === 'powerStations'
                  ? 'Selecciona sólo los valores declarados para la estación. No se equiparan 120 V con 110 V ni 230 V con 220 V.'
                  : 'Déjalo sin marcar si no conoces este dato. La simulación energética podrá continuar, pero no se verificará la salida AC.'}</p>
                <div className="row row--wrap" style={{ gap: '1rem' }}>
                  {([110, 220] as const).map((voltage) => {
                    const selected = Array.isArray(editing.acVoltages) && (editing.acVoltages as number[]).includes(voltage);
                    return (
                      <label key={voltage} className="row" style={{ fontSize: '.86rem' }}>
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={(event) => {
                            const current = Array.isArray(editing.acVoltages) ? ([...editing.acVoltages] as number[]) : [];
                            const nextValues = event.target.checked
                              ? [...new Set([...current, voltage])]
                              : current.filter((v) => v !== voltage);
                            setEditing({ ...editing, acVoltages: nextValues });
                          }}
                        />
                        <span>{voltage} V</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
          </div>
          {errors.length > 0 && (
            <Note level="error" title="Corrige estos datos antes de guardar">
              <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                {errors.map((error) => <li key={error}>{error}</li>)}
              </ul>
            </Note>
          )}
          <Note level="info" title="Verifica la ficha técnica">
            {kind === 'powerStations'
              ? 'Una estación se registra como un solo equipo con su batería, inversor y MPPT internos. Para recomendarla, los límites eléctricos deben proceder de su ficha; no se usarán valores supuestos.'
              : 'Introduce primero los datos básicos que conozcas. Los campos opcionales pueden quedar vacíos: SolarAPP usará hipótesis explícitas para la simulación energética y dejará sin verificar las comprobaciones eléctricas que necesiten esos datos.'}
          </Note>
          <div className="wizard-actions">
            <Button variant="quiet" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button icon="check" onClick={save} disabled={errors.length > 0}>Guardar equipo</Button>
          </div>
        </Panel>
      )}

      {!editing && (
        <Button full icon="plus" onClick={() => setEditing(newDraft(kind))}>Añadir modelo manualmente</Button>
      )}

      <details className="more-info">
        <summary>¿No sabes qué valor poner?</summary>
        <PromptCard />
      </details>

      <Note level="info" title="Dónde buscar modelos">
        Algunos modelos de ejemplo ya están cargados con datos de fichas técnicas y su enlace de procedencia. La disponibilidad en Cuba cambia: confírmala antes de comprar. También puedes buscar tú mismo en Google con el prompt de arriba.
        <div className="row row--wrap" style={{ marginTop: '.5rem', gap: '.5rem' }}>
          {CATALOG_SOURCES.map((url) => (
            <a key={url} href={url} target="_blank" rel="noreferrer" className="source-link">Ver tienda ↗</a>
          ))}
        </div>
      </Note>

      <div className="catalog-list" style={{ marginTop: '1rem' }}>
        {items.map((item) => {
          const selected = selectedId === item.id;
          const description = kind === 'panels'
            ? `${(item as PanelSpec).powerW} W · Voc ${(item as PanelSpec).vocV > 0 ? `${(item as PanelSpec).vocV} V` : 'no declarada'} · Isc ${(item as PanelSpec).iscA > 0 ? `${(item as PanelSpec).iscA} A` : 'no declarada'}`
            : kind === 'batteries'
              ? `${(item as BatterySpec).nominalKwh} kWh · ${(item as BatterySpec).nominalV} V · ${(item as BatterySpec).chemistry || 'química no declarada'}`
              : kind === 'inverters'
                ? `${fmtW((item as InverterSpec).ratedW)} · pico ${(item as InverterSpec).surgeW > 0 ? fmtW((item as InverterSpec).surgeW) : 'no declarado'} · ${(item as InverterSpec).mppt.length > 0 ? `${(item as InverterSpec).mppt.length} MPPT con datos` : 'MPPT sin verificar'}`
                : `${fmtKwh((item as PowerStationSpec).battery.nominalKwh)} integrados · ${fmtW((item as PowerStationSpec).inverter.ratedW)} AC · ${fmtW((item as PowerStationSpec).inverter.maxPvInputW)} FV`;
          const quality = catalogDataQuality(kind, item);
          return (
            <Panel key={item.id} tone="paper">
              <div className="row">
                <div className="list-row__icon"><Icon name={kind === 'panels' ? 'sun' : kind === 'batteries' ? 'battery' : kind === 'powerStations' ? 'layers' : 'inverter'} size={20} /></div>
                <div className="list-row__main">
                  <strong>{[item.brand, item.model].filter(Boolean).join(' · ')}</strong>
                  <span>{description}</span>
                  <div className="row row--wrap" style={{ marginTop: '.35rem', gap: '.3rem' }}>
                    <Badge tone={quality.tone}>{quality.label}</Badge>
                    {selected && <Badge tone="solar">En uso</Badge>}
                    {item.isReference && <Badge tone="warning">Plantilla genérica</Badge>}
                    {item.sourceUrl && <a className="source-link" href={item.sourceUrl} target="_blank" rel="noreferrer">Ficha técnica ↗</a>}
                    {(() => {
                      const itemOffers = offersFor(item.id, [...OFFERS, ...state.offers]);
                      return itemOffers.length > 0 ? <Badge>{itemOffers.length} ofertas</Badge> : null;
                    })()}
                  </div>
                </div>
              </div>
              <div className="row" style={{ marginTop: '.7rem' }}>
                <Button variant="quiet" icon="settings" onClick={() => { setEditingId(item.id); setEditing(toDraft(kind, item)); }}>Editar</Button>
                <Button variant="danger" icon="trash" onClick={() => remove(item.id)}
                  disabled={kind === 'powerStations'
                    ? state.installations.some((installation) => installation.powerStationId === item.id)
                    : items.length <= 1}>Eliminar</Button>
              </div>
              {item.note && <p style={{ fontSize: '.72rem', color: 'var(--muted)', margin: '.6rem 0 0' }}>{item.note}</p>}
            </Panel>
          );
        })}
      </div>
      <section className="block" aria-labelledby="catalog-offers-title">
        <h3 id="catalog-offers-title">Precios y vendedores</h3>
        <p className="field__hint">Los precios se registran por separado de las características técnicas. Un mismo equipo puede tener varias ofertas, vendedores, monedas y precios por provincia.</p>
        {!offerDraft ? (
          <Button full icon="plus" onClick={beginOffer}>Registrar precio de un equipo</Button>
        ) : (
          <Panel tone="paper">
            <div className="field-grid">
              <Field label="Equipo">
                <select value={offerDraft.equipmentId} onChange={(event) => setOfferDraft({ ...offerDraft, equipmentId: event.target.value })}>
                  <option value="">Selecciona un equipo</option>
                  {offerEquipment.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </Field>
              <TextField label="Vendedor" value={offerDraft.seller} onChange={(value) => setOfferDraft({ ...offerDraft, seller: value })} placeholder="Nombre del vendedor" />
              <TextField label="Precio (vacío = consultar)" value={offerDraft.price} onChange={(value) => setOfferDraft({ ...offerDraft, price: value })} placeholder="Ej.: 180" />
              <Field label="Moneda">
                <select value={offerDraft.currency} onChange={(event) => setOfferDraft({ ...offerDraft, currency: event.target.value as 'USD' | 'CUP' })}>
                  <option value="USD">USD</option><option value="CUP">CUP</option>
                </select>
              </Field>
              <Field label="Provincia">
                <select value={offerDraft.province} onChange={(event) => setOfferDraft({ ...offerDraft, province: event.target.value })}>
                  <option value="">Selecciona una provincia</option>
                  {CUBAN_PROVINCES.map((province) => <option key={province.id} value={province.id}>{province.name}</option>)}
                </select>
              </Field>
              <Field label="Fecha del precio">
                <input type="date" value={offerDraft.date} onChange={(event) => setOfferDraft({ ...offerDraft, date: event.target.value })} />
              </Field>
            </div>
            <TextField label="Detalles (opcional)" value={offerDraft.details} onChange={(value) => setOfferDraft({ ...offerDraft, details: value })} placeholder="Existencias, transporte, condiciones..." />
            <div className="wizard-actions">
              <Button variant="quiet" onClick={() => setOfferDraft(null)}>Cancelar</Button>
              <Button icon="check" onClick={saveOffer} disabled={!validOfferDraft}>Guardar oferta</Button>
            </div>
          </Panel>
        )}
        {state.offers.length > 0 && (
          <div className="catalog-list">
            {state.offers.map((offer) => {
              const item = offerEquipment.find((candidate) => candidate.id === offer.equipmentId);
              return (
                <Panel key={offer.id ?? offer.equipmentId} tone="paper">
                  <strong>{item?.label ?? offer.equipmentId}</strong>
                  <span>{offer.seller} · {offer.price === undefined ? 'Precio a consultar' : `${offer.currency} ${offer.price.toLocaleString('es-CU')}`}</span>
                  <small>{offer.provinces.map(provinceName).join(', ')} · {offer.date ?? 'Fecha no indicada'}</small>
                  <div className="row"><Button variant="danger" icon="trash" onClick={() => removeOffer(offer.id)}>Eliminar oferta</Button></div>
                </Panel>
              );
            })}
          </div>
        )}
      </section>
      {kind === 'batteries' && <Note level="info">Capacidad nominal de la plantilla de referencia: {fmtKwh(state.batteries[0].nominalKwh)}. Sustitúyela por tu modelo real.</Note>}
    </>
  );
}

export function Catalog() {
  return <EquipmentBoundary><CatalogScreen /></EquipmentBoundary>;
}
