import type { Appliance } from '../core/types';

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
