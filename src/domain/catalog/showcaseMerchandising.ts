import { checkInverterCompatibility } from '../calculator/inverter';
import { checkBalancedArrayConfiguration } from '../calculator/pv';
import { DEFAULT_PARAMS } from '../core/defaults';
import type { BatterySpec, InverterSpec, PanelSpec } from '../core/types';
import { SHOWCASE, type ShowcaseKind } from './showcase';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from './verifiedEquipment';

export interface ShowcaseKit {
  id: string;
  title: string;
  description: string;
  voltage: 110 | 220 | 'both';
  panel: PanelSpec;
  panelCount: number;
  inverter: InverterSpec;
  battery: BatterySpec;
  batteryCount: number;
  checks: string[];
}

interface ShowcaseFeatured {
  equipmentId: string;
  /** Solo existe cuando hay un kit completo validado y publicado. */
  kitId?: string;
  title: string;
  description: string;
}

/** Fotos reales para el escaparate y las tarjetas del recomendador.
 * Sube cada archivo a public/images/equipos/ y añade aquí una entrada por ID de equipo.
 * Usa rutas relativas como `images/equipos/modelo.webp` (sin `/` ni `public/`).
 * Las tarjetas nunca reutilizan la foto de otro modelo: si falta, muestran un marcador neutro.
 */
export const SHOWCASE_PHOTOS: Record<string, { src: string; alt: string }> = {};

/**
 * Fotos de conjuntos modulares batería + inversor apilados físicamente.
 * La clave es stackedEquipmentPhotoKey(batteryId, inverterId); la foto representa
 * ambos equipos como un conjunto comercial, sin convertirlos en una estación integrada.
 */
export const STACKED_EQUIPMENT_PHOTOS: Record<string, { src: string; alt: string }> = {};

export function stackedEquipmentPhotoKey(batteryId: string, inverterId: string): string {
  return `${batteryId}::${inverterId}`;
}

export const SHOWCASE_EXPLANATIONS: Record<ShowcaseKind, { description: string; example: string }> = {
  panel: {
    description: 'Convierte la luz en electricidad. Además de los vatios, importan la tensión y la corriente del conjunto para que el inversor pueda aprovecharlo.',
    example: 'Ocho paneles de 420 W suman 3,36 kWp de potencia nominal; no producen 3,36 kW durante todo el día.',
  },
  inverter: {
    description: 'Convierte la energía del sistema en corriente alterna para la vivienda. Revisa la tensión de salida, la potencia continua y los picos al arrancar motores.',
    example: 'Un modelo monofásico de 220 V no alimenta directamente un circuito de 110 V aunque le sobre potencia.',
  },
  battery: {
    description: 'Guarda energía para usarla cuando no hay suficiente sol o falla la red. Los kWh indican cuánta energía almacena y los kW, cuánta potencia puede entregar a la vez.',
    example: 'Una batería de 5,12 kWh nominales no entrega toda esa energía a los equipos: hay reserva de descarga y pérdidas de conversión.',
  },
  powerStation: {
    description: 'Integra en una sola unidad una batería, un inversor y un controlador de carga solar. La capacidad de batería, la potencia de salida AC y los límites de entrada FV describen partes distintas del mismo equipo.',
    example: 'Una estación de 2 kWh con salida AC de 1,8 kW almacena energía y entrega potencia a la vez: no son magnitudes intercambiables. Sus componentes internos no se separan ni se sustituyen por equipos externos.',
  },
};

interface KitDefinition extends Omit<ShowcaseKit, 'panel' | 'inverter' | 'battery'> {
  panelId: string;
  inverterId: string;
  batteryId: string;
  continuousW: number;
  peakW: number;
}

const KIT_DEFINITIONS: KitDefinition[] = [
  {
    id: 'respaldo-esencial-220',
    title: 'Respaldo esencial a 220 V',
    description: 'Ejemplo para un circuito dedicado de 220 V con cargas esenciales, como iluminación, ventilación y un refrigerador de esa tensión. No está planteado para respaldar toda la vivienda.',
    voltage: 220,
    panelId: 'ver-panel-ja-420',
    panelCount: 8,
    inverterId: 'ver-inv-solis-8',
    batteryId: 'ver-batt-must-5',
    batteryCount: 1,
    continuousW: 2000,
    peakW: 3000,
    checks: [
      'La batería de 5,12 kWh nominales no permite usar los 8 kW del inversor en respaldo solo con batería. No se estima autonomía: depende del consumo real, la carga inicial y la producción solar.',
      'Antes de comprar, confirma que el modelo exacto es el monofásico de 220 V y que el fabricante admite la pareja inversor–batería (protocolo BMS, cable y firmware).',
      'Un instalador debe confirmar los límites de carga y descarga y configurar la corriente total de carga sin superar los 100 A de la ficha de la batería. También debe verificar tensión y protecciones del circuito, cableado, puesta a tierra y temperaturas del sitio. No incluye circuitos de 110 V.',
    ],
  },
];

function resolveKit(definition: KitDefinition): ShowcaseKit | null {
  const { panelId, inverterId, batteryId, continuousW, peakW, checks, ...kit } = definition;
  const panel = VERIFIED_PANELS.find(({ id }) => id === panelId);
  const inverter = VERIFIED_INVERTERS.find(({ id }) => id === inverterId);
  const battery = VERIFIED_BATTERIES.find(({ id }) => id === batteryId);
  if (!panel || !inverter || !battery) return null;
  // Un kit comercial solo se publica si todos sus componentes también son visibles.
  // Así no queda destacado un inversor que se retiró del escaparate por su tensión AC.
  const publicIds = new Set(SHOWCASE.map(({ id }) => id));
  if (![panel.id, inverter.id, battery.id].every((id) => publicIds.has(id))) return null;
  if (![kit.panelCount, kit.batteryCount].every((count) => Number.isSafeInteger(count) && count > 0)) return null;
  if (!Number.isFinite(continuousW) || !Number.isFinite(peakW) || continuousW <= 0 || peakW < continuousW) return null;

  const voltages = kit.voltage === 'both' ? [110, 220] as const : [kit.voltage];
  if (!voltages.every((voltage) => inverter.acVoltages.includes(voltage))) return null;

  const params = DEFAULT_PARAMS;
  const array = checkBalancedArrayConfiguration(panel, inverter, kit.panelCount, params);
  if (!array.feasible || array.status !== 'verified') return null;

  const resolved = { ...kit, panel, inverter, battery };
  const verification = checkInverterCompatibility({ ...resolved, continuousW, peakW, params });
  // La verificación del simulador es numérica: no incluye protocolo BMS ni una inspección del sitio.
  if (!verification.compatible || verification.status !== 'verified') return null;

  const volts = (value: number) => value.toLocaleString('es');
  return {
    ...resolved,
    checks: [
      `Campo solar: ${kit.panelCount * panel.powerW} Wp. El cálculo encuentra ${array.totalStrings} cadenas de ${array.panelsPerString} paneles en serie (cadenas por MPPT: ${array.stringsPerMppt.join(' / ')}) bajo las hipótesis térmicas del simulador (${params.minAmbientC} °C de mínima y ${params.ambientC} °C de ambiente para el cálculo en caliente).`,
      `Para el ejemplo se comprueba la salida AC y la clase de tensión de batería (${volts(battery.nominalV)} V nominales en un equipo de clase ${volts(inverter.batteryVoltageV)} V), y se contrastan los límites de potencia y descarga para ${continuousW} W simultáneos y ${peakW} W de pico. Comprueba la duración y la potencia de arranque de tus equipos.`,
      ...checks,
    ],
  };
}

export const SHOWCASE_KITS: ShowcaseKit[] = KIT_DEFINITIONS.flatMap((definition) => {
  const kit = resolveKit(definition);
  return kit ? [kit] : [];
});

export function kitsForEquipment(id: string): ShowcaseKit[] {
  return SHOWCASE_KITS.filter(({ panel, inverter, battery }) =>
    [panel.id, inverter.id, battery.id].includes(id),
  );
}

const FEATURED_DEFINITIONS: ShowcaseFeatured[] = [
  {
    equipmentId: 'post-inv-felicity-5-110',
    title: 'Inversor FelicitySolar de 5 kW anunciado a 110 V',
    description: 'Oferta publicada por el vendedor. El IVEM5048-LV es una coincidencia probable, no una identificación confirmada: pide una foto de la placa y verifica la tensión de salida antes de comprar. Esta ficha no forma parte de un kit validado.',
  },
  {
    equipmentId: 'post-batt-felicity-11-7',
    title: 'Batería FelicitySolar de 11,7 kWh anunciada',
    description: 'La capacidad y la clase de 51,2 V coinciden con la FLB48230WG1-H, pero el anuncio no incluye el código de modelo. Confirma la etiqueta y los límites del BMS antes de dimensionar el sistema.',
  },
];

export const SHOWCASE_FEATURED: ShowcaseFeatured[] = FEATURED_DEFINITIONS.filter(({ equipmentId, kitId }) =>
  SHOWCASE.some(({ id }) => id === equipmentId) &&
  (kitId === undefined || kitsForEquipment(equipmentId).some(({ id }) => id === kitId)),
);
