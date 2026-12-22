/**
 * Catálogo público de equipos. LO EDITAS TÚ y se publica con cada despliegue.
 * No usa cuentas ni servidor, y nada de aquí entra en los cálculos.
 *
 * - Los paneles y baterías verificados aparecen solos; los inversores verificados
 *   solo se publican si declaran salida 110 V además de los demás datos.
 * - Equipos nuevos: añádelos a EXTRA_EQUIPMENT. Basta con id, kind, brand y model;
 *   lo que falte se muestra como «Ficha incompleta».
 * - Precios de vendedores: añádelos a OFFERS usando el id del equipo.
 */
import type { BatterySpec, InverterSpec, PanelSpec, PowerStationSpec } from '../core/types';
import { CUBAN_PROVINCES, type CubanProvince } from '../geography/provinces';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from './verifiedEquipment';
import { POWER_STATIONS } from './powerStations';

export type ShowcaseKind = 'panel' | 'battery' | 'inverter' | 'powerStation';

export type ShowcaseItem = (
  | ({ kind: 'panel' } & Pick<PanelSpec, 'id' | 'brand' | 'model'> & Partial<PanelSpec>)
  | ({ kind: 'battery' } & Pick<BatterySpec, 'id' | 'brand' | 'model'> & Partial<BatterySpec>)
  | ({ kind: 'inverter' } & Pick<InverterSpec, 'id' | 'brand' | 'model'> & Partial<InverterSpec>)
  | ({ kind: 'powerStation' } & PowerStationSpec)
) & {
  /** Hay valores añadidos para visualizar/probar; no equivalen a una ficha confirmada. */
  provisionalSpecs?: boolean;
  /** Descripción libre cuando la salida AC real no encaja en el esquema 110/220 doméstico. */
  acOutputDescription?: string;
};

export interface Offer {
  /** id del equipo al que corresponde el precio. */
  equipmentId: string;
  seller: string;
  price?: number;
  currency: 'USD' | 'CUP';
  /** Fecha en que te dieron el precio, en formato AAAA-MM-DD. */
  date: string;
  /** Provincias para este precio. Repite la oferta si el mismo vendedor cobra distinto según la provincia. */
  provinces: CubanProvince[];
  /** Teléfono con WhatsApp del vendedor. Publícalo solo con su permiso. */
  phone?: string;
  /** Ejemplo: «Playa, La Habana. Con transporte». */
  details?: string;
  /** Registro QA para probar el filtro; no demuestra existencia comercial. */
  isTestData?: boolean;
}

/**
 * Anuncios de Energía Solar Cuba (Rivaldo Martínez Pérez), vistos el 11-12-2026.
 * Los datos no confirmados por una ficha exacta se dejan ausentes; la nota explica
 * qué afirma el vendedor y qué identificación falta. Estos registros son del
 * escaparate comercial: no se incorporan al catálogo técnico del recomendador.
 */
const EXTRA_EQUIPMENT_BASE: ShowcaseItem[] = [
  {
    id: 'post-batt-must-25v-200ah', kind: 'battery', brand: 'MUST',
    model: 'LP16-24200 (coincidencia probable; comprobar etiqueta)',
    nominalKwh: 5.12, nominalV: 25.6, capacityAh: 200,
    maxChargeW: 3840, maxDischargeW: 3500, chemistry: 'LiFePO₄', dod: 0.8,
    sourceUrl: 'https://www.mustups.com/product/lp1600-rack-mounted-25-6-51-2v-100-200-300ah/',
    note: 'El anuncio dice 25 V, 200 Ah y «4,8 k». La ficha MUST LP16-24200 declara 25,6 V, 200 Ah y 5,12 kWh nominales, con 150 A máximos continuos, 40 A de carga recomendada, 3,5 kW máximos de salida y 6000 ciclos al 80 % DoD. Los 4,8 kWh podrían ser una cifra útil, pero el anuncio no lo aclara. Confirmar que la etiqueta sea LP16-24200.',
  },
  {
    id: 'post-batt-felicity-4-38', kind: 'battery', brand: 'Felicitysolar',
    model: '4,38 kWh · clase 24 V (modelo exacto por confirmar)',
    nominalKwh: 4.38, nominalV: 25.6,
    note: 'Capacidad y clase de tensión tomadas del anuncio (que escribe kW). No se identifica el SKU. Felicity publica la FLA24171-EU como batería LiFePO₄ de 5 kWh y rango operativo 22,4–28,8 V; no hay evidencia suficiente para afirmar que sea exactamente esta unidad. Confirmar etiqueta y capacidad nominal.',
    sourceUrl: 'https://www.felicitysolar.com/product/fla24171-eu/',
  },
  {
    id: 'post-batt-felicity-5-12', kind: 'battery', brand: 'Felicitysolar',
    model: 'FLA48100 (coincidencia probable; comprobar etiqueta)',
    nominalKwh: 5.12, nominalV: 51.2, capacityAh: 100,
    chemistry: 'LiFePO₄', dod: 0.95,
    maxChargeW: 5000, maxDischargeW: 5000,
    sourceUrl: 'https://www.felicitysolar.com/product/fla48100/',
    note: 'La ficha FLA48100 declara 5,12 kWh, 51,2 V, LiFePO₄, DoD ≥95 % y potencia recomendada de carga/descarga ≤5 kW. Los 100 Ah se obtienen de 5,12 kWh / 51,2 V. El anuncio no muestra el SKU: confirmar etiqueta antes de dar por segura la identificación.',
  },
  {
    id: 'post-batt-felicity-7-5', kind: 'battery', brand: 'Felicitysolar',
    model: 'LPBF24300 (coincidencia probable; comprobar etiqueta)',
    nominalKwh: 7.5, nominalV: 25.6, chemistry: 'LiFePO₄', dod: 0.95,
    sourceUrl: 'https://www.felicitysolar.com/product/lpbf24300/',
    note: 'La ficha LPBF24300 declara 7,5 kWh, 25,6 V, química LiFePO₄ y DoD ≥95 %. El anuncio coincide en capacidad y clase de tensión, pero no aporta el modelo; verificar la etiqueta.',
  },
  {
    id: 'post-batt-felicity-11-7', kind: 'battery', brand: 'Felicitysolar',
    model: 'FLB48230WG1-H (coincidencia probable; comprobar etiqueta)',
    nominalKwh: 11.7, nominalV: 51.2, capacityAh: 230,
    chemistry: 'LiFePO₄', dod: 0.95,
    maxChargeW: 7680, maxDischargeW: 7680,
    sourceUrl: 'https://www.felicitysolar.com/product/flb48230wg1-h/',
    note: 'La ficha FLB48230WG1-H declara 11,7 kWh, 51,2 V, 230 Ah, LiFePO₄ y DoD ≥95 %. Recomienda 100 A y admite hasta 150 A continuos según temperatura y estado de carga; las potencias mostradas son cálculos a 51,2 V usando el límite continuo de 150 A. Confirmar el SKU del anuncio.',
  },
  {
    id: 'post-batt-infinisolar-15', kind: 'battery', brand: 'Infinisolar',
    model: '15 kWh (modelo exacto por confirmar)', nominalKwh: 15,
    note: 'El anuncio indica 15k, interpretado como 15 kWh por estar en el apartado de baterías. No se identifica modelo, tensión, química, Ah ni límites del BMS. No usar para comprobar compatibilidad hasta recibir foto de la etiqueta y ficha.',
  },
  {
    id: 'post-batt-infinisolar-15-touch', kind: 'battery', brand: 'Infinisolar',
    model: '15 kWh · pantalla táctil (modelo exacto por confirmar)', nominalKwh: 15,
    note: 'El vendedor distingue esta unidad por la pantalla táctil. No se demuestra que la capacidad o el BMS sean distintos de la otra batería Infinisolar de 15 kWh. Faltan tensión, química, Ah, límites y SKU.',
  },
  {
    id: 'post-batt-zeneogk-16', kind: 'battery', brand: 'Zeneogk',
    model: '16 kWh anunciados (modelo exacto por confirmar)', nominalKwh: 16,
    note: 'El anuncio escribe «16k» en el apartado de baterías; se registra provisionalmente como 16 kWh. No se pudo identificar una ficha técnica fiable para confirmar marca/modelo, tensión, química, Ah ni límites del BMS.',
  },
  {
    id: 'post-batt-felicity-16', kind: 'battery', brand: 'Felicitysolar',
    model: 'FLA48314-PLUS (coincidencia probable; comprobar etiqueta)',
    nominalKwh: 16, nominalV: 51.2, capacityAh: 314,
    chemistry: 'LiFePO₄', dod: 0.95,
    maxChargeW: 8192, maxDischargeW: 8192,
    sourceUrl: 'https://www.felicitysolar.com/product/fla48314-plus/',
    note: 'La ficha FLA48314-PLUS declara 16 kWh, 51,2 V, 314 Ah, LiFePO₄, DoD ≥95 % y 160 A continuos. Las potencias de 8192 W son 160 A × 51,2 V nominales, no una constante en todo el rango de tensión. El anuncio no incluye SKU: verificar la placa.',
  },
  {
    id: 'post-batt-milexus-16', kind: 'battery', brand: 'MILEXUS',
    model: '51,2 V / 320 Ah (modelo exacto por confirmar)',
    nominalKwh: 16.384, nominalV: 51.2, capacityAh: 320,
    note: 'Tensión y capacidad Ah transcritas del anuncio; 16,384 kWh se calcula como 51,2 V × 320 Ah (el vendedor redondea a 16 k). No se confirmó química, DoD, corriente o potencia BMS ni fabricante/modelo exacto.',
  },
  {
    id: 'post-batt-must-16', kind: 'battery', brand: 'MUST',
    model: '16 kWh anunciados (modelo exacto por confirmar)', nominalKwh: 16,
    note: 'El anuncio solo informa «MUST 16k». La familia LP1600 incluye la LP16-48320 de 51,2 V, 320 Ah y 16,384 kWh, pero no se puede afirmar que sea esa unidad sin comprobar la etiqueta. No se completan tensión, Ah ni potencia.',
    sourceUrl: 'https://www.mustups.com/product/lp1600-vertical-mounted-51-2v-300-320ah/',
  },
  {
    id: 'post-batt-felicity-23-5', kind: 'battery', brand: 'Felicitysolar',
    model: 'FLA48460TG2-EU (coincidencia probable; comprobar etiqueta)',
    nominalKwh: 23.5, nominalV: 51.2, capacityAh: 460,
    chemistry: 'LiFePO₄', dod: 0.95,
    maxChargeW: 12500, maxDischargeW: 12500,
    sourceUrl: 'https://www.felicitysolar.com/product/fla48460tg2-eu/',
    note: 'La ficha FLA48460TG2-EU coincide con 23,5 kWh y 51,2 V; especifica 460 Ah, LiFePO₄, DoD ≥95 % y 250 A / 12,5 kW continuos. La publicación no muestra el SKU. Felicity también tiene la variante FLA48460-EU de 23,6 kWh; confirmar la etiqueta antes de atribuir estos límites.',
  },
  {
    id: 'post-inv-must-3-110', kind: 'inverter', brand: 'MUST',
    model: '3 kW · 110 V según anuncio (modelo exacto por confirmar)',
    ratedW: 3000, acVoltages: [110],
    sourceUrl: 'https://www.mustpower.com/product/pv3300-tlv-series-36kw/',
    note: 'La publicación afirma 110 V. No muestra SKU. La familia PV3300 TLV incluye modelos split-phase 110/220 V; la ficha exacta de esta unidad debe confirmarse en la placa.',
  },
  {
    id: 'post-inv-generic-3-dual', kind: 'inverter', brand: 'Sin marca indicada',
    model: '3 kW · 110/220 V según anuncio (modelo por confirmar)',
    ratedW: 3000, acVoltages: [110, 220],
    note: 'Potencia y tensiones copiadas del anuncio; no se aporta fabricante, SKU ni ficha. La presencia de ambas tensiones en la publicidad no demuestra que puedan alimentarse simultáneamente ni la topología de salida.',
  },
  {
    id: 'post-inv-felicity-5-110', kind: 'inverter', brand: 'Felicitysolar',
    model: 'IVEM5048-LV (coincidencia probable; comprobar etiqueta)',
    ratedW: 5000, acVoltages: [110],
    sourceUrl: 'https://www.felicitysolar.com/product/ivem3-5048-lv/',
    note: 'La ficha de la familia IVEM3048/5048-LV especifica 5 kW para el IVEM5048-LV y salida senoidal de 110 Vac. Declara 48 V DC, 6 kW de entrada PV máxima y 100 A de carga máxima. El anuncio no da el SKU; solo se registra la potencia y la tensión anunciadas hasta confirmar la etiqueta.',
  },
  {
    id: 'post-inv-must-6', kind: 'inverter', brand: 'MUST',
    model: '6 kW (modelo y tensión de salida por confirmar)', ratedW: 6000,
    sourceUrl: 'https://www.mustpower.com/product/pv3300-tlv-series-36kw/',
    note: 'MUST ofrece la familia PV3300 TLV hasta 6 kW con salida split-phase 110/220 V, pero el anuncio no identifica la serie ni declara la salida. No asumir compatibilidad: comprobar SKU, tensión, fase y frecuencia en la placa.',
  },
  {
    id: 'post-inv-felicity-8', kind: 'inverter', brand: 'Felicitysolar',
    model: '8 kW · 110/220 V según anuncio (modelo exacto por confirmar)', ratedW: 8000,
    sourceUrl: 'https://www.felicitysolar.com/product/ivgm8klp2g1/',
    note: 'La publicación anuncia 110 y 220 V. Un modelo oficial Felicity de 8 kW, IVGM8KLP2G1, declara 120/240 V split-phase, 208 V en 2/3 fases y 220/230 V monofásico; no declara 110 V. No se atribuyen esas propiedades al equipo del vendedor sin confirmar que el SKU sea ese.',
  },
  {
    id: 'post-inv-powmr-8', kind: 'inverter', brand: 'PowMr',
    model: '8 kW (modelo y salida AC por confirmar)', ratedW: 8000,
    sourceUrl: 'https://community.powmr.com/wp-content/uploads/2025/08/2025-PowMr-Solar-Product-Catalogue_EN.pdf#page=24',
    note: 'No se indica el SKU. La familia POW-SunSmart 8KPL3 aparece en el catálogo de PowMr como 230/400 Vac trifásico; si este es ese modelo no equivale a una salida doméstica 110/220 V. Confirmar modelo, fases y tensión antes de ofrecerlo como compatible.',
  },
  {
    id: 'post-inv-powmr-10', kind: 'inverter', brand: 'PowMr',
    model: '10 kW (modelo y salida AC por confirmar)', ratedW: 10000,
    sourceUrl: 'https://community.powmr.com/wp-content/uploads/2025/08/2025-PowMr-Solar-Product-Catalogue_EN.pdf#page=24',
    note: 'No se indica el SKU. La familia POW-SunSmart 10KPL3 aparece en el catálogo de PowMr como 230/400 Vac trifásico; si este es ese modelo no equivale a una salida doméstica 110/220 V. Confirmar modelo, fases y tensión.',
  },
  {
    id: 'post-inv-powmr-12', kind: 'inverter', brand: 'PowMr',
    model: '12 kW (modelo y salida AC por confirmar)', ratedW: 12000,
    sourceUrl: 'https://community.powmr.com/wp-content/uploads/2025/08/2025-PowMr-Solar-Product-Catalogue_EN.pdf#page=24',
    note: 'No se indica el SKU. La familia POW-SunSmart 12KPL3 aparece en el catálogo de PowMr como 230/400 Vac trifásico; si este es ese modelo no equivale a una salida doméstica 110/220 V. Confirmar modelo, fases y tensión.',
  },
  {
    id: 'post-inv-must-12', kind: 'inverter', brand: 'MUST',
    model: '12 kW (modelo y tensión de salida por confirmar)', ratedW: 12000,
    sourceUrl: 'https://www.mustpower.com/product/pv3900-tlv-series-812kw/',
    note: 'MUST ofrece la familia PV3900 TLV de 8–12 kW split-phase 120/240 V y con salidas nominales seleccionables 100/110/120 y 200/220/240 Vac; otras series PV3900 son de 220/230/240 V monofásica. El anuncio no indica SKU: no asumir que es la versión TLV.',
  },

];

/**
 * Completar las fichas del escaparate para poder comparar sus magnitudes durante
 * las pruebas. Las publicaciones no identifican el SKU con certeza en muchos
 * casos; los valores que no aparecen en una ficha exacta son hipótesis visibles
 * en UI y nunca entran al recomendador ni se presentan como datos verificados.
 */
type ProvisionalCompletion =
  Partial<PanelSpec> & Partial<BatterySpec> & Partial<InverterSpec> & {
    acOutputDescription?: string;
  };

const PROVISIONAL_COMPLETIONS: Record<string, ProvisionalCompletion> = {
  'post-batt-must-25v-200ah': {
    // 40 A de carga recomendada × 25,6 V; descarga limitada por 3,5 kW.
    maxChargeW: 1024, maxDischargeA: 137,
  },
  'post-batt-felicity-4-38': {
    capacityAh: 171, chemistry: 'LiFePO₄', dod: 0.95,
    maxChargeW: 3000, maxDischargeW: 3000, maxDischargeA: 120,
  },
  'post-batt-felicity-5-12': {
    maxDischargeA: 100,
  },
  'post-batt-felicity-7-5': {
    capacityAh: 300, chemistry: 'LiFePO₄', maxChargeW: 3000,
    maxDischargeW: 3000, maxDischargeA: 120,
  },
  'post-batt-felicity-11-7': {
    maxDischargeA: 150,
  },
  'post-batt-infinisolar-15': {
    nominalV: 51.2, capacityAh: 293, chemistry: 'LiFePO₄ (hipótesis)',
    dod: 0.90, maxChargeW: 7680, maxDischargeW: 7680, maxDischargeA: 150,
  },
  'post-batt-infinisolar-15-touch': {
    nominalV: 51.2, capacityAh: 293, chemistry: 'LiFePO₄ (hipótesis)',
    dod: 0.90, maxChargeW: 7680, maxDischargeW: 7680, maxDischargeA: 150,
  },
  'post-batt-zeneogk-16': {
    nominalV: 51.2, capacityAh: 312.5, chemistry: 'LiFePO₄ (hipótesis)',
    dod: 0.90, maxChargeW: 8192, maxDischargeW: 8192, maxDischargeA: 160,
  },
  'post-batt-felicity-16': {
    maxDischargeA: 160,
  },
  'post-batt-milexus-16': {
    chemistry: 'LiFePO₄ (hipótesis)', dod: 0.90,
    maxChargeW: 8192, maxDischargeW: 8192, maxDischargeA: 160,
  },
  'post-batt-must-16': {
    nominalKwh: 16.384, nominalV: 51.2, capacityAh: 320,
    chemistry: 'LiFePO₄', dod: 0.80, maxChargeW: 7680,
    maxDischargeW: 7500, maxDischargeA: 150,
  },
  'post-batt-felicity-23-5': {
    maxDischargeA: 250,
  },

  'post-inv-must-3-110': {
    surgeW: 9000, surgeSeconds: 5, efficiency: 0.92,
    maxPvInputW: 4000, maxPvVoltageV: 250,
    mppt: [{ minVoltageV: 80, maxVoltageV: 230, maxCurrentA: 18, maxPowerW: 4000 }],
    batteryVoltageV: 48, maxChargeA: 80, maxPvChargeA: 80,
    gridChargerA: 40, maxDischargeA: 65, gridChargerW: 1900,
    acOutputDescription: '110 V AC (según anuncio; variante exacta sin confirmar)',
  },
  'post-inv-generic-3-dual': {
    surgeW: 6000, surgeSeconds: 5, efficiency: 0.90,
    maxPvInputW: 4500, maxPvVoltageV: 500,
    mppt: [{ minVoltageV: 120, maxVoltageV: 450, maxCurrentA: 18, maxPowerW: 4500 }],
    batteryVoltageV: 48, maxChargeA: 60, maxPvChargeA: 60,
    gridChargerA: 40, maxDischargeA: 70, gridChargerW: 1900,
    acOutputDescription: '110/220 V AC anunciado; topología split-phase por confirmar',
  },
  'post-inv-felicity-5-110': {
    surgeW: 10000, surgeSeconds: 5, efficiency: 0.93,
    maxPvInputW: 6000, maxPvVoltageV: 500, maxChargeA: 100, maxPvChargeA: 100,
    gridChargerA: 100, maxDischargeA: 100, gridChargerW: 4800,
    mppt: [{ minVoltageV: 90, maxVoltageV: 500, maxCurrentA: 20, maxPowerW: 6000 }],
    batteryVoltageV: 48,
    acOutputDescription: '110 V AC nominal (modelo IVEM5048-LV probable)',
  },
  'post-inv-must-6': {
    surgeW: 18000, surgeSeconds: 5, efficiency: 0.92,
    maxPvInputW: 6000, maxPvVoltageV: 250,
    mppt: [{ minVoltageV: 80, maxVoltageV: 230, maxCurrentA: 30, maxPowerW: 6000 }],
    batteryVoltageV: 48, maxChargeA: 120, maxPvChargeA: 80,
    gridChargerA: 60, maxDischargeA: 125, gridChargerW: 2880,
    acVoltages: [110, 220],
    acOutputDescription: '110/220 V split-phase (familia TLV; SKU sin confirmar)',
  },
  'post-inv-felicity-8': {
    surgeW: 16000, surgeSeconds: 5, efficiency: 0.97,
    maxPvInputW: 12000, maxPvVoltageV: 500,
    mppt: [
      { minVoltageV: 120, maxVoltageV: 425, maxCurrentA: 26, maxPowerW: 6000 },
      { minVoltageV: 120, maxVoltageV: 425, maxCurrentA: 26, maxPowerW: 6000 },
    ],
    batteryVoltageV: 48, maxChargeA: 190, maxPvChargeA: 190,
    gridChargerA: 100, maxDischargeA: 190, gridChargerW: 4800,
    acOutputDescription: '120/240 V split-phase; 208 V en sistemas de 2/3 fases',
  },
  'post-inv-powmr-8': {
    surgeW: 16000, surgeSeconds: 5, efficiency: 0.96,
    maxPvInputW: 12000, maxPvVoltageV: 500,
    mppt: [
      { minVoltageV: 120, maxVoltageV: 450, maxCurrentA: 22, maxPowerW: 6000 },
      { minVoltageV: 120, maxVoltageV: 450, maxCurrentA: 22, maxPowerW: 6000 },
    ],
    batteryVoltageV: 48, maxChargeA: 180, maxPvChargeA: 180,
    gridChargerA: 100, maxDischargeA: 180, gridChargerW: 4800,
    acOutputDescription: '230/400 V AC trifásica (familia POW-SunSmart L3)',
  },
  'post-inv-powmr-10': {
    surgeW: 20000, surgeSeconds: 5, efficiency: 0.96,
    maxPvInputW: 15000, maxPvVoltageV: 500,
    mppt: [
      { minVoltageV: 120, maxVoltageV: 450, maxCurrentA: 22, maxPowerW: 7500 },
      { minVoltageV: 120, maxVoltageV: 450, maxCurrentA: 22, maxPowerW: 7500 },
    ],
    batteryVoltageV: 48, maxChargeA: 220, maxPvChargeA: 220,
    gridChargerA: 120, maxDischargeA: 220, gridChargerW: 5760,
    acOutputDescription: '230/400 V AC trifásica (familia POW-SunSmart L3)',
  },
  'post-inv-powmr-12': {
    surgeW: 24000, surgeSeconds: 5, efficiency: 0.96,
    maxPvInputW: 18000, maxPvVoltageV: 500,
    mppt: [
      { minVoltageV: 120, maxVoltageV: 450, maxCurrentA: 22, maxPowerW: 9000 },
      { minVoltageV: 120, maxVoltageV: 450, maxCurrentA: 22, maxPowerW: 9000 },
    ],
    batteryVoltageV: 48, maxChargeA: 260, maxPvChargeA: 260,
    gridChargerA: 120, maxDischargeA: 260, gridChargerW: 5760,
    acOutputDescription: '230/400 V AC trifásica (familia POW-SunSmart L3)',
  },
  'post-inv-must-12': {
    surgeW: 36000, surgeSeconds: 5, efficiency: 0.92,
    maxPvInputW: 10000, maxPvVoltageV: 250,
    mppt: [{ minVoltageV: 80, maxVoltageV: 230, maxCurrentA: 44, maxPowerW: 10000 }],
    batteryVoltageV: 48, maxChargeA: 200, maxPvChargeA: 200,
    gridChargerA: 120, maxDischargeA: 250, gridChargerW: 5760,
    acVoltages: [110, 220],
    acOutputDescription: '100/110/120 V + 200/220/240 V AC split-phase (familia TLV; SKU sin confirmar)',
  },
};

export const EXTRA_EQUIPMENT: ShowcaseItem[] = EXTRA_EQUIPMENT_BASE.map((item) => ({
  ...item,
  ...PROVISIONAL_COMPLETIONS[item.id],
  provisionalSpecs: true,
  note: [
    item.note,
    'DATOS PROVISIONALES PARA PRUEBAS: los campos inferidos completan la visualización, no confirman el SKU ni sustituyen la ficha del fabricante. No usar para comprar, cablear ni validar compatibilidad.',
  ].filter(Boolean).join(' '),
}));

const seller = 'Rivaldo Martínez Pérez · Energía Solar Cuba';
const offerDetails = 'Precio transcrito de la publicación de Facebook del 11-12-2026. Confirmar vigencia, existencia, modelo exacto, accesorios y ficha antes de comprar.';
const offer = (
  equipmentId: string,
  price: number | undefined,
  options: Partial<Pick<Offer, 'seller' | 'currency' | 'date' | 'details' | 'provinces' | 'isTestData'>> = {},
): Offer => ({
  equipmentId,
  seller: options.seller ?? seller,
  price,
  currency: options.currency ?? 'USD',
  date: options.date ?? '2026-12-11',
  details: options.details ?? `${offerDetails} La provincia asignada es un dato de prueba y no confirma existencias.`,
  provinces: options.provinces ?? ['la-habana'],
  isTestData: options.isTestData ?? true,
});

export const OFFERS: Offer[] = [
  offer('post-batt-must-25v-200ah', 1100),
  offer('post-batt-felicity-4-38', 1100),
  offer('post-batt-felicity-5-12', 1150),
  offer('post-batt-felicity-7-5', 1500),
  offer('ver-batt-must-10', 2250),
  offer('post-batt-felicity-11-7', 2100),
  offer('post-batt-infinisolar-15', 2600),
  offer('post-batt-infinisolar-15-touch', 2700),
  offer('post-batt-zeneogk-16', 2450),
  offer('post-batt-felicity-16', 2650),
  offer('post-batt-milexus-16', 2600),
  offer('post-batt-must-16', 2800),
  offer('post-batt-felicity-23-5', 4600),
  offer('post-inv-must-3-110', 600),
  offer('post-inv-generic-3-dual', 740),
  offer('post-inv-felicity-5-110', 800),
  offer('post-inv-must-6', 900),
  offer('post-inv-felicity-8', 1700),
  offer('post-inv-powmr-8', 1200),
  offer('post-inv-powmr-10', 1550),
  offer('post-inv-powmr-12', 1800),
  offer('post-inv-must-12', 2250),

  // Disponibilidad QA en La Habana; precio y existencias reales no confirmados.
  ...[
    'ver-panel-trina-500', 'ver-panel-ja-550', 'ver-panel-ja-420', 'demo-panel-500-ecoflow',
    'ver-batt-must-5', 'ver-batt-eg4-5', 'ver-batt-fortress-5',
    'ecoflow-delta-2-us', 'ecoflow-delta-2-max-us',
    'bluetti-apex-200-us', 'ecoflow-delta-3-ultra-plus-us',
    'anker-solix-f3000-us', 'dabbsson-3000l-us',
  ].map((equipmentId) => offer(equipmentId, undefined, {
    seller: 'Registro QA · sin precio publicado',
    date: '2026-12-21',
    provinces: ['la-habana'],
    isTestData: true,
    details: 'Disponibilidad de prueba en La Habana para validar el filtro provincial; no confirma existencias, vendedor ni precio.',
  })),


  // Componentes compactos del catálogo DEMO: permiten probar viviendas de bajo consumo
  // sin forzar una batería de 5 kWh para un perfil cuya demanda es mucho menor.
  ...[
    'demo-panel-200', 'demo-batt-1-2', 'demo-inv-1000',
  ].map((equipmentId) => offer(equipmentId, undefined, {
    seller: 'Registro QA · kit compacto La Habana',
    date: '2026-12-21',
    provinces: ['la-habana'],
    isTestData: true,
    details: 'Componente sintético de prueba para validar kits pequeños en La Habana. No representa un producto comercial, existencia ni precio.',
  })),

  // Inversores del catálogo técnico para probar kits convencionales en La Habana.
  // Son ofertas QA sin precio: las fichas siguen marcadas DEMO y no representan stock.
  ...[
    'ver-inv-growatt-5',
    'ver-inv-srne-10',
  ].map((equipmentId) => offer(equipmentId, undefined, {
    seller: 'Registro QA · inversor técnico sin precio',
    date: '2026-12-21',
    provinces: ['la-habana'],
    isTestData: true,
    details: 'Oferta de prueba en La Habana para comprobar recomendaciones con inversor y batería separados; no confirma existencias ni precio. La ficha técnica sigue marcada DEMO.',
  })),

  // Única terna aislada en Artemisa: todos los componentes son DEMO.
  ...[
    'demo-panel-300', 'demo-batt-2-4', 'demo-inv-1000-enerlab',
  ].map((equipmentId) => offer(equipmentId, undefined, {
    seller: 'Registro QA · kit DEMO Artemisa',
    date: '2026-12-21',
    provinces: ['artemisa'],
    isTestData: true,
    details: 'Componente sintético disponible sólo en Artemisa para comprobar que el recomendador no mezcla provincias.',
  })),
];

export const SHOWCASE: ShowcaseItem[] = [
  ...VERIFIED_PANELS.filter((item) => !item.isDemo).map((item) => ({ ...item, kind: 'panel' as const })),
  ...VERIFIED_BATTERIES.filter((item) => !item.isDemo).map((item) => ({ ...item, kind: 'battery' as const })),
  // El escaparate comercial no publica fichas sintéticas ni inversores cuya
  // ficha solo declare 220 V. Los modelos DEMO sí sirven para probar el motor.
  ...VERIFIED_INVERTERS
    .filter((item) => !item.isDemo && item.acVoltages.includes(110))
    .map((item) => ({ ...item, kind: 'inverter' as const })),
  ...POWER_STATIONS
    .filter((item) => !item.isDemo)
    .map((item) => ({ ...item, kind: 'powerStation' as const })),
  ...EXTRA_EQUIPMENT,
];


/** Provincias únicas en las que hay al menos una oferta registrada del equipo. */
export function availableProvincesForItem(id: string, offers: readonly Offer[] = OFFERS): CubanProvince[] {
  const known = new Set(offers
    .filter((entry) => entry.equipmentId === id)
    .flatMap((entry) => entry.provinces));
  return CUBAN_PROVINCES.filter((province) => known.has(province.id)).map((province) => province.id);
}

/** IDs de equipos con al menos una oferta registrada en la provincia indicada. */
export function equipmentIdsWithOffersInProvince(
  province: CubanProvince,
  offers: readonly Offer[] = OFFERS,
): Set<string> {
  return new Set(offers
    .filter((entry) => entry.provinces.includes(province))
    .map((entry) => entry.equipmentId));
}

/**
 * Filtra una familia de equipos usando las ofertas de una provincia concreta.
 * Sin provincia seleccionada no devuelve candidatos.
 */
export function filterEquipmentByProvince<T extends { id: string }>(
  items: readonly T[],
  province: CubanProvince | null | undefined,
  offers: readonly Offer[] = OFFERS,
): T[] {
  if (!province) return [];
  const eligibleIds = equipmentIdsWithOffersInProvince(province, offers);
  return items.filter((item) => eligibleIds.has(item.id));
}

/** Equipos cuyos permisos de disponibilidad proceden de filas de QA. */
export function equipmentIdsWithTestOffersInProvince(
  province: CubanProvince,
  offers: readonly Offer[] = OFFERS,
): Set<string> {
  return new Set(offers
    .filter((entry) => entry.isTestData === true && entry.provinces.includes(province))
    .map((entry) => entry.equipmentId));
}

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
    ['maxChargeW', 'Potencia de carga indicada', unit('W')],
    ['maxDischargeW', 'Potencia de descarga indicada', unit('W')],
  ],
  powerStation: [],
  inverter: [
    ['ratedW', 'Potencia continua', unit('W')],
    ['surgeW', 'Potencia de arranque', unit('W')],
    ['efficiency', 'Eficiencia', percent],
    ['acVoltages', 'Tensiones de salida', (v: number[] | string) => Array.isArray(v) ? `${v.join(' y ')} V` : v],
    ['batteryVoltageV', 'Tensión de batería', unit('V')],
    ['maxChargeA', 'Corriente máxima combinada de carga (PV + red)', unit('A')],
    ['maxPvChargeA', 'Corriente máxima de carga desde PV', unit('A')],
    ['gridChargerA', 'Corriente máxima de carga desde red', unit('A')],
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
  if (item.kind === 'powerStation') {
    const { battery, inverter } = item;
    const number = (value: number) => value.toLocaleString('es-CU');
    const rows = [
      { label: 'Capacidad de batería integrada', value: `${number(battery.nominalKwh)} kWh` },
      { label: 'Química de batería integrada', value: battery.chemistry },
      { label: 'Tensión nominal de batería', value: `${number(battery.nominalV)} V` },
      { label: 'Potencia AC continua', value: `${number(inverter.ratedW)} W` },
      { label: 'Potencia AC de arranque', value: `${number(inverter.surgeW)} W` },
      { label: 'Duración de la sobrecarga', value: inverter.surgeSeconds > 0 ? `${number(inverter.surgeSeconds)} s` : 'No declarada' },
      { label: 'Tensiones de salida AC', value: item.acOutputDescription ?? `${inverter.acVoltages.join(' / ')} V` },
      { label: 'Entrada solar máxima', value: `${number(inverter.maxPvInputW)} W` },
      { label: 'Tensión FV máxima', value: `${number(inverter.maxPvVoltageV)} V` },
      { label: 'Entradas MPPT', value: String(inverter.mppt.length) },
      { label: 'Carga desde red', value: inverter.gridChargerW && inverter.gridChargerW > 0
        ? `${number(inverter.gridChargerW)} W`
        : inverter.gridChargerA && inverter.gridChargerA > 0 ? `${number(inverter.gridChargerA)} A` : 'No declarada' },
    ];
    const missing: string[] = [];
    if (!(battery.maxChargeW > 0)) missing.push('Límite de carga del BMS');
    if (!(inverter.surgeSeconds > 0)) missing.push('Duración de la sobrecarga del inversor');
    if (item.provisionalSpecs) missing.push('Límites internos del BMS y eficiencia no confirmados');
    if (!(battery.maxDischargeW > 0) && !(battery.maxDischargeA && battery.maxDischargeA > 0)) missing.push('Límite de descarga del BMS');
    if (!(inverter.gridChargerW && inverter.gridChargerW > 0) && !(inverter.gridChargerA && inverter.gridChargerA > 0)) missing.push('Cargador desde red');
    if (!(inverter.maxPvInputW > 0) || !(inverter.maxPvVoltageV > 0) || inverter.mppt.length === 0) missing.push('Límites de entrada solar y MPPT');
    if (inverter.acVoltages.length === 0) missing.push('Tensión de salida AC');
    if (!item.sourceUrl) missing.push('Ficha técnica del fabricante');
    return { rows, missing };
  }

  const values = item as unknown as Record<string, unknown>;
  const rows: Array<{ label: string; value: string }> = [];
  const missing: string[] = [];
  for (const [key, label, format] of ROWS[item.kind]) {
    const raw = key === 'acVoltages' && item.kind === 'inverter' && item.acOutputDescription
      ? item.acOutputDescription
      : values[key];
    if (known(raw)) rows.push({ label, value: format(raw as never) });
    else missing.push(label);
  }
  if (!item.sourceUrl && !item.provisionalSpecs) missing.push('Ficha técnica del fabricante');
  return { rows, missing };
}

/** Precios de un equipo, del más reciente al más antiguo. No mezcla monedas. */
export function offersFor(id: string, offers: Offer[] = OFFERS): Offer[] {
  return offers.filter((offer) => offer.equipmentId === id).sort((a, b) => b.date.localeCompare(a.date));
}
