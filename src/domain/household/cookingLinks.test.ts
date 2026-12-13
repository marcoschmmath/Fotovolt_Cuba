import { describe, expect, it } from 'vitest';
import { defaultCookingActivities } from './types';
import { updateApplianceMealLinks } from './cookingLinks';

describe('asociaciones de equipos con comidas', () => {
  it('puede asociar una arrocera nueva al almuerzo y la comida, sin tocar el desayuno', () => {
    const activities = defaultCookingActivities();
    const linked = updateApplianceMealLinks(activities, 'rice-1', ['lunch', 'dinner'], true);

    expect(linked.find((activity) => activity.id === 'breakfast')?.applianceIds).toEqual([]);
    expect(linked.find((activity) => activity.id === 'lunch')?.applianceIds).toEqual(['rice-1']);
    expect(linked.find((activity) => activity.id === 'dinner')?.applianceIds).toEqual(['rice-1']);
  });

  it('desenlaza el equipo eliminado y conserva otros equipos asociados', () => {
    const activities = defaultCookingActivities().map((activity) =>
      activity.id === 'lunch' || activity.id === 'dinner'
        ? { ...activity, applianceIds: ['rice-1', 'stove-1'] }
        : activity,
    );
    const unlinked = updateApplianceMealLinks(activities, 'rice-1', ['lunch', 'dinner'], false);

    expect(unlinked.find((activity) => activity.id === 'lunch')?.applianceIds).toEqual(['stove-1']);
    expect(unlinked.find((activity) => activity.id === 'dinner')?.applianceIds).toEqual(['stove-1']);
  });
});
