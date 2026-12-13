import type { CookingActivity, MealId } from './types';

/**
 * Enlaza o desenlaza un electrodoméstico con comidas concretas sin modificar
 * las demás asociaciones del hogar.
 */
export function updateApplianceMealLinks(
  activities: CookingActivity[],
  applianceId: string,
  mealIds: readonly MealId[],
  linked: boolean,
): CookingActivity[] {
  return activities.map((activity) => {
    if (!mealIds.includes(activity.id)) return activity;
    const hasLink = activity.applianceIds.includes(applianceId);
    if (linked === hasLink) return activity;
    return {
      ...activity,
      applianceIds: linked
        ? [...activity.applianceIds, applianceId]
        : activity.applianceIds.filter((id) => id !== applianceId),
    };
  });
}
