import type { Appliance, ApplianceUsage } from '../core/types';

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
  usage?: ApplianceUsage;
  mealPrep?: boolean;
  startHour?: number;
  endHour?: number;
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
  { name: 'Nevera', icon: 'fridge', category: 'Refrigeración', powerW: 150, hoursPerDay: 24, schedule: 'both', priority: 'critical', surgeFactor: 3, dutyCycle: 0.3333, profile: 'cyclic', usage: { kind: 'continuous', dailyKwh: 1.2 } },
  { name: 'Aire acondicionado convencional', icon: 'ac', category: 'Climatización', powerW: 1200, hoursPerDay: 6, schedule: 'custom', priority: 'important', surgeFactor: 4.5, dutyCycle: 0.85, profile: 'modulated', startHour: 21, endHour: 3, usage: { kind: 'time-window', startHour: 21, endHour: 3 }, btuPerHour: 12000, note: 'Potencia estimada desde BTU/h. Corrígela con la placa si la conoces.' },
  // El EER declarado (16) y la potencia mostrada (12000/16 = 750 W) coinciden
  // con lo que simula el motor: la tarjeta y el cálculo no pueden discrepar.
  { name: 'Split inverter', icon: 'ac', category: 'Climatización', powerW: 750, hoursPerDay: 6, schedule: 'custom', priority: 'important', surgeFactor: 2.5, dutyCycle: 0.7, profile: 'modulated', startHour: 21, endHour: 3, usage: { kind: 'time-window', startHour: 21, endHour: 3 }, btuPerHour: 12000, eer: 16, note: 'Potencia estimada desde BTU/h con EER 16. Corrígela con la placa si la conoces.' },
  { name: 'Televisión', icon: 'tv', category: 'Entretenimiento', powerW: 100, hoursPerDay: 4, schedule: 'custom', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', startHour: 19, endHour: 23, usage: { kind: 'time-window', startHour: 19, endHour: 23 } },
  { name: 'Ordenador de escritorio', icon: 'catalog', category: 'Entretenimiento', powerW: 150, hoursPerDay: 4, schedule: 'custom', priority: 'important', surgeFactor: 1, dutyCycle: 1, profile: 'constant', startHour: 8, endHour: 12, usage: { kind: 'time-window', startHour: 8, endHour: 12 } },
  { name: 'Portátil', icon: 'catalog', category: 'Entretenimiento', powerW: 40, hoursPerDay: 4, schedule: 'custom', priority: 'important', surgeFactor: 1, dutyCycle: 1, profile: 'constant', startHour: 8, endHour: 12, usage: { kind: 'time-window', startHour: 8, endHour: 12 } },
  { name: 'Router', icon: 'router', category: 'Entretenimiento', powerW: 10, hoursPerDay: 24, schedule: 'both', priority: 'critical', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'continuous', dailyKwh: 0.24 } },
  { name: 'Carga de teléfonos móviles', icon: 'phone', category: 'Comunicaciones', powerW: 10, hoursPerDay: 2, schedule: 'custom', priority: 'important', surgeFactor: 1, dutyCycle: 1, profile: 'constant', quantity: 2, startHour: 20, endHour: 22, usage: { kind: 'per-use', usesPerDay: 1, energyPerUseKwh: 0.02, durationMinutes: 120, powerW: 10 }, note: 'Una carga completa por móvil. Ajusta la cantidad y las cargas diarias.' },
  { name: 'Bombillas LED', icon: 'bulb', category: 'Iluminación', powerW: 9, hoursPerDay: 3.5, schedule: 'custom', priority: 'important', surgeFactor: 1, dutyCycle: 1, profile: 'constant', quantity: 4, startHour: 19.5, endHour: 23, usage: { kind: 'time-window', startHour: 19.5, endHour: 23 } },
  { name: 'Microondas', icon: 'microwave', category: 'Cocina', powerW: 1200, hoursPerDay: 0.5, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.10, durationMinutes: 5, powerW: 1200 } },
  { name: 'Cocina eléctrica', icon: 'stove', category: 'Cocina', powerW: 2000, hoursPerDay: 1, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'per-use', usesPerDay: 1, energyPerUseKwh: 0.9, durationMinutes: 27, powerW: 2000 } , mealPrep: true },
  { name: 'Arrocera familiar', icon: 'rice', category: 'Cocina', powerW: 700, hoursPerDay: 0.7, schedule: 'day', priority: 'important', surgeFactor: 1, dutyCycle: 1, profile: 'constant', startHour: 8, usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.25, durationMinutes: 21.4, powerW: 700 } , mealPrep: true },
  { name: 'Arrocera pequeña', icon: 'rice', category: 'Cocina', powerW: 200, hoursPerDay: 0.7, schedule: 'day', priority: 'important', surgeFactor: 1, dutyCycle: 1, profile: 'constant', startHour: 8, usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.067, durationMinutes: 20.1, powerW: 200 } , mealPrep: true },
  // Equipos menos comunes. La potencia es la nominal habitual: corrígela con la placa.
  // La categoría «Cocina» activa las comidas eléctricas del simulador (ver
  // `hasCookingAppliances`): solo la usan los equipos con los que se cocina de
  // verdad. Licuadora, cafetera y hervidor van en «Otros» para que añadir uno
  // no obligue a configurar desayuno, almuerzo y cena.
  { name: 'Olla Reina / presión eléctrica', icon: 'rice', category: 'Cocina', powerW: 1000, hoursPerDay: 0.5, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'per-use', usesPerDay: 1, energyPerUseKwh: 0.40, durationMinutes: 24, powerW: 1000 } , mealPrep: true },
  { name: 'Hornilla eléctrica', icon: 'stove', category: 'Cocina', powerW: 1800, hoursPerDay: 1, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'per-use', usesPerDay: 1, energyPerUseKwh: 0.45, durationMinutes: 15, powerW: 1800 } , mealPrep: true },
  { name: 'Hornilla de inducción', icon: 'stove', category: 'Cocina', powerW: 1500, hoursPerDay: 0.5, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'per-use', usesPerDay: 1, energyPerUseKwh: 0.30, durationMinutes: 12, powerW: 1500 } , mealPrep: true },
  { name: 'Horno eléctrico', icon: 'stove', category: 'Cocina', powerW: 2000, hoursPerDay: 0.75, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'weekly-cycle', cyclesPerWeek: 1, energyPerCycleKwh: 0.9, durationMinutes: 27, powerW: 2000 } , mealPrep: true },
  { name: 'Sartén eléctrico', icon: 'stove', category: 'Cocina', powerW: 1000, hoursPerDay: 0.5, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'weekly-cycle', cyclesPerWeek: 2, energyPerCycleKwh: 0.30, durationMinutes: 18, powerW: 1000 } , mealPrep: true },
  { name: 'Freidora de aire', icon: 'microwave', category: 'Cocina', powerW: 1500, hoursPerDay: 0.25, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'weekly-cycle', cyclesPerWeek: 3, energyPerCycleKwh: 0.20, durationMinutes: 15, powerW: 1500 } , mealPrep: true },
  { name: 'Hervidor de agua', icon: 'stove', category: 'Otros', powerW: 1500, hoursPerDay: 0.1, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.06, durationMinutes: 2.4, powerW: 1500 } },
  { name: 'Cafetera', icon: 'stove', category: 'Otros', powerW: 900, hoursPerDay: 0.2, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'per-use', usesPerDay: 1, energyPerUseKwh: 0.10, durationMinutes: 6.7, powerW: 900 } },
  { name: 'Licuadora', icon: 'fan', category: 'Otros', powerW: 400, hoursPerDay: 0.0667, schedule: 'day', priority: 'discretionary', surgeFactor: 2, dutyCycle: 1, profile: 'constant', usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.0133, durationMinutes: 2, powerW: 400 } },
  { name: 'Calentador de agua eléctrico', icon: 'plug', category: 'Otros', powerW: 3500, hoursPerDay: 0.5, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'per-use', usesPerDay: 1, energyPerUseKwh: 0.583, durationMinutes: 10, powerW: 3500 }, note: 'Ducha o termo. Es uno de los equipos que más potencia exige al inversor.' },
  { name: 'Plancha de ropa', icon: 'plug', category: 'Otros', powerW: 1200, hoursPerDay: 0.5, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 0.7, profile: 'constant', usage: { kind: 'weekly-cycle', cyclesPerWeek: 2, energyPerCycleKwh: 0.28, durationMinutes: 20, powerW: 1200 } },
  { name: 'Secador de pelo', icon: 'fan', category: 'Otros', powerW: 1200, hoursPerDay: 0.15, schedule: 'day', priority: 'discretionary', surgeFactor: 1, dutyCycle: 1, profile: 'constant', usage: { kind: 'weekly-cycle', cyclesPerWeek: 3, energyPerCycleKwh: 0.20, durationMinutes: 10, powerW: 1200 } },
  { name: 'Bomba de agua', icon: 'pump', category: 'Otros', powerW: 750, hoursPerDay: 0.5, schedule: 'day', priority: 'important', surgeFactor: 4, dutyCycle: 0.5, profile: 'cyclic', usage: { kind: 'per-use', usesPerDay: 3, energyPerUseKwh: 0.125, durationMinutes: 10, powerW: 750 } },
  { name: 'Ventilador', icon: 'fan', category: 'Otros', powerW: 60, hoursPerDay: 8, schedule: 'custom', priority: 'important', surgeFactor: 1.2, dutyCycle: 1, profile: 'constant', startHour: 22, endHour: 6, usage: { kind: 'time-window', startHour: 22, endHour: 6 } },
  { name: 'Lavadora', icon: 'washer', category: 'Otros', powerW: 2100, hoursPerDay: 1, schedule: 'custom', priority: 'discretionary', surgeFactor: 3, dutyCycle: 0.6, profile: 'cyclic', startHour: 10, endHour: 11, usage: { kind: 'weekly-cycle', cyclesPerWeek: 3, energyPerCycleKwh: 0.6, durationMinutes: 60, powerW: 2100 } },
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
    startHour: template.startHour ?? 8,
    priority: template.priority,
    surgeFactor: template.surgeFactor,
    dutyCycle: template.dutyCycle,
    profile: template.profile,
    ...(template.usage ? { usage: template.usage } : {}),
    ...(template.mealPrep !== undefined ? { mealPrep: template.mealPrep } : {}),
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
export function hasCookingAppliances(
  appliances: Array<Pick<Appliance, 'category' | 'name' | 'mealPrep'>>,
): boolean {
  return appliances.some((appliance) => {
    if (appliance.mealPrep !== undefined) return appliance.mealPrep;
    if (/microondas|licuadora|cafetera|hervidor|calentador|plancha|secador/i.test(appliance.name)) return false;
    return applianceClass(appliance) === 'cooking';
  });
}
