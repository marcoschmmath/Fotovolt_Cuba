import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from './verifiedEquipment';
import type { Kit } from '../recommender/meets';
import type { CubanProvince } from '../geography/provinces';

/**
 * Kits comerciales cerrados: sus componentes describen el contenido del paquete,
 * pero nunca se incorporan al catálogo de piezas del generador de combinaciones.
 * Estos dos registros son ejemplos internos de estructura, no ofertas reales.
 */
export interface CommercialKit {
  id: string;
  type: 'commercial-kit';
  name: string;
  seller: string;
  /** sample = plantilla interna; published = oferta publicada por el vendedor. */
  status: 'sample' | 'published';
  description: string;
  /** Provincias declaradas para la oferta completa; las muestras no tienen ubicación comercial. */
  provinces: CubanProvince[];
  price?: { amount: number; currency: 'USD' | 'CUP' };
  kit: Kit;
}

const panel = (id: string) => VERIFIED_PANELS.find((item) => item.id === id)!;
const battery = (id: string) => VERIFIED_BATTERIES.find((item) => item.id === id)!;
const inverter = (id: string) => VERIFIED_INVERTERS.find((item) => item.id === id)!;

/**
 * Los IDs y cantidades se mantienen dentro de un objeto de paquete.
 * No se exporta una lista plana para candidateGeneration ni se mezclan
 * estos componentes con el catálogo de equipos sueltos.
 */
export const COMMERCIAL_KITS: CommercialKit[] = [
  {
    id: 'sample-commercial-kit-5kw',
    type: 'commercial-kit',
    name: 'Kit comercial de respaldo 5 kW',
    seller: 'Vendedor de ejemplo · Oferta de prueba',
    status: 'sample',
    provinces: [],
    description: 'Paquete cerrado de demostración: 1 inversor, 1 batería y 6 paneles.',
    kit: {
      inverter: inverter('ver-inv-growatt-5'),
      battery: battery('ver-batt-eg4-5'),
      batteryCount: 1,
      panel: panel('ver-panel-ja-420'),
      panelCount: 6,
    },
  },
  {
    id: 'sample-commercial-kit-10kw',
    type: 'commercial-kit',
    name: 'Kit comercial de respaldo 10 kW',
    seller: 'Vendedor de ejemplo · Oferta de prueba',
    status: 'sample',
    provinces: [],
    description: 'Paquete cerrado de demostración: 1 inversor, 2 baterías y 10 paneles.',
    kit: {
      inverter: inverter('ver-inv-srne-10'),
      battery: battery('ver-batt-must-10'),
      batteryCount: 2,
      panel: panel('ver-panel-ja-550'),
      panelCount: 10,
    },
  },
];
