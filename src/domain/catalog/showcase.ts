/**
 * Catálogo público de equipos. LO EDITAS TÚ y se publica con cada despliegue.
 * No usa cuentas ni servidor, y nada de aquí entra en los cálculos.
 *
 * - Los equipos verificados de verifiedEquipment.ts aparecen solos.
 * - Equipos nuevos: añádelos a EXTRA_EQUIPMENT. Basta con id, kind, brand y model;
 *   lo que falte se muestra como «Ficha incompleta».
 * - Precios de vendedores: añádelos a OFFERS usando el id del equipo.
 */
import type { BatterySpec, InverterSpec, PanelSpec } from '../core/types';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from './verifiedEquipment';

export type ShowcaseKind = 'panel' | 'battery' | 'inverter';

export type ShowcaseItem =
  | ({ kind: 'panel' } & Pick<PanelSpec, 'id' | 'brand' | 'model'> & Partial<PanelSpec>)
  | ({ kind: 'battery' } & Pick<BatterySpec, 'id' | 'brand' | 'model'> & Partial<BatterySpec>)
  | ({ kind: 'inverter' } & Pick<InverterSpec, 'id' | 'brand' | 'model'> & Partial<InverterSpec>);

export interface Offer {
  /** id del equipo al que corresponde el precio. */
  equipmentId: string;
  seller: string;
  price: number;
  currency: 'USD' | 'CUP';
  /** Fecha en que te dieron el precio, en formato AAAA-MM-DD. */
  date: string;
  /** Teléfono con WhatsApp del vendedor. Publícalo solo con su permiso. */
  phone?: string;
  /** Ejemplo: «Playa, La Habana. Con transporte». */
  details?: string;
}

/*
 * Ejemplo:
 * { id: 'cat-inv-marca-3k', kind: 'inverter', brand: 'Marca', model: 'Modelo 3 kW', ratedW: 3000 },
 */
export const EXTRA_EQUIPMENT: ShowcaseItem[] = [];

/*
 * Ejemplo:
 * { equipmentId: 'ver-panel-ja-550', seller: 'Nombre del vendedor', price: 100, currency: 'USD',
 *   date: '2026-11-29', phone: '+53 50000000', details: 'La Habana' },
 */
export const OFFERS: Offer[] = [];

export const SHOWCASE: ShowcaseItem[] = [
  ...VERIFIED_PANELS.map((item) => ({ ...item, kind: 'panel' as const })),
  ...VERIFIED_BATTERIES.map((item) => ({ ...item, kind: 'battery' as const })),
  ...VERIFIED_INVERTERS.map((item) => ({ ...item, kind: 'inverter' as const })),
  ...EXTRA_EQUIPMENT,
];

type Row = [key: string, label: string, format: (value: never) => string];

const unit = (suffix: string) => (value: number) => `${String(value).replace('.', ',')} ${suffix}`;
const percent = (value: number) => `${String(Math.round(value * 1000) / 10).replace('.', ',')} %`;
const text = (value: string) => value;

/** Datos que debe tener una ficha completa, por tipo de equipo. */
const ROWS: Record<ShowcaseKind, Row[]> = {
  panel: [
    ['powerW', 'Potencia', unit('W')],
    ['vmppV', 'Tensión de trabajo (Vmp)', unit('V')],
    ['imppA', 'Corriente de trabajo (Imp)', unit('A')],
    ['vocV', 'Tensión en vacío (Voc)', unit('V')],
    ['iscA', 'Corriente de cortocircuito (Isc)', unit('A')],
    ['tempCoeffVoc', 'Coeficiente de temperatura de Voc', (v: number) => `${percent(v)}/°C`],
    ['tempCoeffPmpp', 'Coeficiente de temperatura de potencia', (v: number) => `${percent(v)}/°C`],
    ['noct', 'Temperatura de operación (NOCT)', unit('°C')],
  ],
  battery: [
    ['nominalKwh', 'Capacidad', unit('kWh')],
    ['nominalV', 'Tensión nominal', unit('V')],
    ['capacityAh', 'Capacidad en amperios-hora', unit('Ah')],
    ['chemistry', 'Química', text],
    ['dod', 'Profundidad de descarga', percent],
    ['maxChargeW', 'Carga máxima', unit('W')],
    ['maxDischargeW', 'Descarga máxima', unit('W')],
  ],
  inverter: [
    ['ratedW', 'Potencia continua', unit('W')],
    ['surgeW', 'Potencia de arranque', unit('W')],
    ['efficiency', 'Eficiencia', percent],
    ['acVoltages', 'Tensiones de salida', (v: number[]) => `${v.join(' y ')} V`],
    ['batteryVoltageV', 'Tensión de batería', unit('V')],
    ['maxChargeA', 'Carga máxima de batería', unit('A')],
    ['maxDischargeA', 'Descarga máxima de batería', unit('A')],
    ['maxPvInputW', 'Potencia máxima de paneles', unit('W')],
    ['maxPvVoltageV', 'Tensión máxima de paneles', unit('V')],
    ['mppt', 'Entradas MPPT', (v: unknown[]) => String(v.length)],
  ],
};

const known = (value: unknown) =>
  Array.isArray(value) ? value.length > 0 : typeof value === 'number' ? value !== 0 : Boolean(value);

/** Características para mostrar y lista de lo que falta (incluida la ficha). */
export function datasheet(item: ShowcaseItem): { rows: Array<{ label: string; value: string }>; missing: string[] } {
  const values = item as unknown as Record<string, unknown>;
  const rows: Array<{ label: string; value: string }> = [];
  const missing: string[] = [];
  for (const [key, label, format] of ROWS[item.kind]) {
    if (known(values[key])) rows.push({ label, value: format(values[key] as never) });
    else missing.push(label);
  }
  if (!item.sourceUrl) missing.push('Ficha técnica del fabricante');
  return { rows, missing };
}

/** Precios de un equipo, del más reciente al más antiguo. No mezcla monedas. */
export function offersFor(id: string, offers: Offer[] = OFFERS): Offer[] {
  return offers.filter((offer) => offer.equipmentId === id).sort((a, b) => b.date.localeCompare(a.date));
}
