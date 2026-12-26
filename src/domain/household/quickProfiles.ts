import { APPLIANCE_TEMPLATES, templateToAppliance } from '../catalog/appliances';
import { uid } from '../persistence/storage';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from './types';

/** Equipos iniciales que se proponen marcados al crear una vivienda. */
export const ESSENTIAL_APPLIANCE_NAMES = [
  'Nevera',
  'Ventilador',
  'Bombillas LED',
  'Carga de teléfonos móviles',
  'Router',
] as const;

/**
 * Vivienda inicial editable: parte de los equipos básicos habituales, pero el
 * usuario puede añadir o quitar cualquier otro antes de pedir recomendaciones.
 */
export function createEssentialHouseholdProfile(): HouseholdProfile {
  const appliances = ESSENTIAL_APPLIANCE_NAMES.flatMap((name) => {
    const template = APPLIANCE_TEMPLATES.find((item) => item.name === name);
    if (!template) return [];
    return [{
      ...templateToAppliance(template, uid('app')),
      priority: 'critical' as const,
    }];
  });
  const now = new Date().toISOString();
  return {
    id: uid('hogar'),
    name: 'Mi vivienda',
    appliances,
    cooking: { ...DEFAULT_COOKING },
    activities: defaultCookingActivities(),
    night: { essentialIds: appliances.map((item) => item.id) },
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * @deprecated Adaptador para datos y pruebas históricas. La interfaz ya no
 * ofrece perfiles rápidos: cualquier vivienda nueva usa createEssentialHouseholdProfile.
 */
export type QuickProfileId = 'essential' | 'comfort' | 'whole';

export function createQuickHouseholdProfile(_profileId: QuickProfileId): HouseholdProfile {
  return createEssentialHouseholdProfile();
}
