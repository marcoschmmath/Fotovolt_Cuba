import type { Appliance } from '../core/types';

export interface ApplianceTemplate {
  name: string;
  icon: string;
  category: string;
  powerW: number;
  hoursPerDay: number;
  schedule: Appliance['schedule'];
  priority: Appliance['priority'];
  surgeFactor: number;
  dutyCycle: number;
  profile: Appliance['profile'];
  quantity?: number;
  btuPerHour?: number;
  /** EER declarado usado para estimar la potencia eléctrica desde BTU/h. */
  eer?: number;
  note?: string;
}

export const CATEGORIES = [
  'Refrigeración',
  'Climatización',
  'Entretenimiento',
  'Iluminación',
  'Comunicaciones',
  'Cocina',
  'Otros',
];

/**
 * Potencias típicas orientativas de electrodomésticos. Se muestran como
 * valores iniciales editables: la potencia real es la de la placa del equipo.
 */
export const APPLIANCE_TEMPLATES: ApplianceTemplate[] = [
  { name: 'Nevera', icon: 'fridge', category: 'Refrigeración', powerW: 150, hoursPerDay: 24, schedule: 'both', priority: 'critical', surgeFactor: 3, dutyCycle: 0.35, profile: 'cyclic' },
  { name: 'Refrigerador', icon: 'fridge', category: 'Refrigeración', powerW: 200, hoursPerDay: 24, schedule: 'both', priority: 'critical', surgeFactor: 3.5, dutyCycle: 0.4, profile: 'cyclic' },
  { name: 'Aire acondicionado convencional', icon: 'ac', category: 'Climatización', powerW: 1200, hoursPerDay: 6, schedule: 'day', priority: 'important', surgeFactor: 4.5, dutyCycle: 0.85, profile: 'modulated', btuPerHour: 12000, note: 'Potencia estimada desde BTU/h. Corrígela con la placa si la conoces.' },
  // El EER declarado (16) y la potencia mostrada (12000/16 = 750 W) coinciden
  // con lo que simula el motor: la tarjeta y el cálculo no pueden discrepar.
  { name: 'Split inverter', icon: 'ac', category: 'Climatización', powerW: 750, hoursPerDay: 6, schedule: 'day', priority: 'important', surgeFactor: 2.5, dutyCycle: 0.7, profile: 'modulated', btuPerHour: 12000, eer: 16, note: 'Potencia estimada desde BTU/h con EER 16. Corrígela con la placa si la conoces.' },
  { name: 'Televisión', icon: 'tv', category: 'Entretenimiento', powerW: 120, hoursPerDay: 4, schedule: 'night', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Ordenador', icon: 'catalog', category: 'Entretenimiento', powerW: 100, hoursPerDay: 4, schedule: 'day', priority: 'important', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Router', icon: 'router', category: 'Entretenimiento', powerW: 15, hoursPerDay: 24, schedule: 'both', priority: 'critical', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Carga de teléfonos móviles', icon: 'phone', category: 'Comunicaciones', powerW: 10, hoursPerDay: 2, schedule: 'night', priority: 'important', surgeFactor: 1, dutyCycle: 1, profile: 'constant', quantity: 2, note: 'Estimación de potencia media por teléfono durante la carga. Ajusta la cantidad y las horas según los móviles de la vivienda.' },
  { name: 'Bombillas LED', icon: 'bulb', category: 'Iluminación', powerW: 10, hoursPerDay: 5, schedule: 'night', priority: 'important', surgeFactor: 1, dutyCycle: 1, profile: 'constant', quantity: 4 },
  { name: 'Microondas', icon: 'microwave', category: 'Cocina', powerW: 900, hoursPerDay: 0.5, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Cocina eléctrica', icon: 'stove', category: 'Cocina', powerW: 2000, hoursPerDay: 1, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Arrocera', icon: 'rice', category: 'Cocina', powerW: 500, hoursPerDay: 0.7, schedule: 'day', priority: 'important', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  // Equipos menos comunes. La potencia es la nominal habitual: corrígela con la placa.
  // La categoría «Cocina» activa las comidas eléctricas del simulador (ver
  // `hasCookingAppliances`): solo la usan los equipos con los que se cocina de
  // verdad. Licuadora, cafetera y hervidor van en «Otros» para que añadir uno
  // no obligue a configurar desayuno, almuerzo y cena.
  { name: 'Olla Reina / presión eléctrica', icon: 'rice', category: 'Cocina', powerW: 1000, hoursPerDay: 0.5, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Hornilla eléctrica', icon: 'stove', category: 'Cocina', powerW: 1500, hoursPerDay: 1, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Hornilla de inducción', icon: 'stove', category: 'Cocina', powerW: 1500, hoursPerDay: 0.5, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Horno eléctrico', icon: 'stove', category: 'Cocina', powerW: 1500, hoursPerDay: 0.75, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Sartén eléctrico', icon: 'stove', category: 'Cocina', powerW: 1000, hoursPerDay: 0.5, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Freidora de aire', icon: 'microwave', category: 'Cocina', powerW: 1500, hoursPerDay: 0.3, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Hervidor de agua', icon: 'stove', category: 'Otros', powerW: 1200, hoursPerDay: 0.1, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Cafetera', icon: 'stove', category: 'Otros', powerW: 800, hoursPerDay: 0.2, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Licuadora', icon: 'fan', category: 'Otros', powerW: 400, hoursPerDay: 0.2, schedule: 'day', priority: 'discretionary', surgeFactor: 2, dutyCycle: 1, profile: 'constant' },
  { name: 'Calentador de agua eléctrico', icon: 'plug', category: 'Otros', powerW: 1500, hoursPerDay: 0.5, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', note: 'Ducha o termo. Es uno de los equipos que más potencia exige al inversor.' },
  { name: 'Plancha de ropa', icon: 'plug', category: 'Otros', powerW: 1000, hoursPerDay: 0.5, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 0.7, profile: 'constant' },
  { name: 'Secador de pelo', icon: 'fan', category: 'Otros', powerW: 1200, hoursPerDay: 0.15, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant' },
  { name: 'Bomba de agua', icon: 'pump', category: 'Otros', powerW: 750, hoursPerDay: 1, schedule: 'day', priority: 'important', surgeFactor: 4, dutyCycle: 0.5, profile: 'cyclic' },
  { name: 'Ventilador', icon: 'fan', category: 'Otros', powerW: 60, hoursPerDay: 8, schedule: 'night', priority: 'important', surgeFactor: 1.2, dutyCycle: 1, profile: 'constant' },
  { name: 'Lavadora', icon: 'washer', category: 'Otros', powerW: 500, hoursPerDay: 1, schedule: 'day', priority: 'discretionary', surgeFactor: 3, dutyCycle: 0.6, profile: 'cyclic' },
];

export function templateToAppliance(template: ApplianceTemplate, uid: string): Appliance {
  return {
    id: uid,
    name: template.name,
    category: template.category,
    icon: template.icon,
    quantity: template.quantity ?? 1,
    powerW: template.powerW,
    hoursPerDay: template.hoursPerDay,
    schedule: template.schedule,
    startHour: 8,
    priority: template.priority,
    surgeFactor: template.surgeFactor,
    dutyCycle: template.dutyCycle,
    profile: template.profile,
    btuPerHour: template.btuPerHour,
    eer: template.eer,
    powerIsEstimate: Boolean(template.btuPerHour),
    note: template.note,
  };
}

export type { Appliance };

/**
 * Clase de un equipo según su categoría. Es lo que decide si hay que hablar de
 * cocinar: sin equipos de cocina no hay comidas eléctricas que simular.
 */
export type ApplianceClass = 'cooking' | 'refrigeration' | 'other';

export const CLASS_CATEGORY: Record<ApplianceClass, string> = {
  cooking: 'Cocina',
  refrigeration: 'Refrigeración',
  other: 'Otros',
};

export const CLASS_LABELS: Record<ApplianceClass, string> = {
  cooking: 'De cocina',
  refrigeration: 'De refrigeración',
  other: 'Otro',
};

export function applianceClass(appliance: Pick<Appliance, 'category'>): ApplianceClass {
  if (appliance.category === CLASS_CATEGORY.cooking) return 'cooking';
  if (appliance.category === CLASS_CATEGORY.refrigeration) return 'refrigeration';
  return 'other';
}

/** ¿Hay algún equipo de cocina (todos son eléctricos) en la lista? */
export function hasCookingAppliances(appliances: Array<Pick<Appliance, 'category'>>): boolean {
  return appliances.some((appliance) => applianceClass(appliance) === 'cooking');
}
