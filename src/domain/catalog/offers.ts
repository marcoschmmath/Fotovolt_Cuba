import type { CubanProvince } from '../geography/provinces';

export interface Offer {
  /** Identificador estable; opcional en ofertas estáticas heredadas. */
  id?: string;
  /** id del equipo al que corresponde el precio. */
  equipmentId: string;
  seller: string;
  price?: number;
  currency: 'USD' | 'CUP';
  /** Fecha en que te dieron el precio, en formato AAAA-MM-DD. */
  /** Fecha de la cotización, cuando se conoce. */
  date?: string;
  /** Provincias para este precio. Repite la oferta si el mismo vendedor cobra distinto según la provincia. */
  provinces: CubanProvince[];
  /** Teléfono con WhatsApp del vendedor. Publícalo solo con su permiso. */
  phone?: string;
  /** Ejemplo: «Playa, La Habana. Con transporte». */
  details?: string;
  /** Registro QA para probar el filtro; no demuestra existencia comercial. */
  isTestData?: boolean;
}

const seller = 'Rivaldo Martínez Pérez · Energía Solar Cuba';
const offerDetails = 'Precio transcrito de la publicación de Facebook del 11-12-2026. Confirmar vigencia, existencia, modelo exacto, accesorios y ficha antes de comprar.';
const offer = (
  equipmentId: string,
  price: number | undefined,
  options: Partial<Pick<Offer, 'seller' | 'currency' | 'date' | 'details' | 'provinces' | 'isTestData'>> = {},
): Offer => ({
  id: [equipmentId, options.seller ?? seller, options.date ?? '2026-12-11',
    (options.provinces ?? ['la-habana']).join('-'), price ?? 'consultar']
    .join('|').toLocaleLowerCase('es').replace(/[^a-z0-9|.-]+/g, '-'),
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
