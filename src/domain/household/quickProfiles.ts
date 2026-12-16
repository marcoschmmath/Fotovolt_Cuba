import { APPLIANCE_TEMPLATES, templateToAppliance } from '../catalog/appliances';
import { uid } from '../persistence/storage';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from './types';

export type QuickProfileId = 'essential' | 'comfort' | 'whole';

export const QUICK_PROFILES: Array<{
  id: QuickProfileId;
  title: string;
  description: string;
  examples: string;
}> = [
  {
    id: 'essential',
    title: 'Lo esencial',
    description: 'Respaldo para las necesidades básicas de la familia.',
    examples: 'Nevera, luces, ventiladores, teléfonos y conexión a Internet.',
  },
  {
    id: 'comfort',
    title: 'Más comodidad',
    description: 'Mantén también parte de tu rutina diaria.',
    examples: 'Lo esencial, televisión, computadora y equipos habituales de cocina.',
  },
  {
    id: 'whole',
    title: '24 horas sin red',
    description: 'Incluye más equipos y comprueba que la vivienda pueda funcionar 24 horas continuas sin conexión a la red.',
    examples: 'Lo anterior y cargas exigentes como aire acondicionado o bomba de agua.',
  },
];

const ESSENTIAL_EQUIPMENT = [
  'Nevera',
  'Ventilador',
  'Bombillas LED',
  'Carga de teléfonos móviles',
  'Router',
] as const;

const ESSENTIAL_EQUIPMENT_SET = new Set<string>(ESSENTIAL_EQUIPMENT);

const PROFILE_EQUIPMENT: Record<QuickProfileId, string[]> = {
  essential: [
    'Nevera',
    'Ventilador',
    'Bombillas LED',
    'Carga de teléfonos móviles',
    'Router',
  ],
  comfort: [
    'Nevera',
    'Ventilador',
    'Bombillas LED',
    'Carga de teléfonos móviles',
    'Router',
    'Televisión',
    'Portátil',
    'Arrocera familiar',
  ],
  whole: [
    'Nevera',
    'Ventilador',
    'Bombillas LED',
    'Carga de teléfonos móviles',
    'Router',
    'Televisión',
    'Portátil',
    'Arrocera familiar',
    'Aire acondicionado convencional',
    'Bomba de agua',
    'Microondas',
    'Lavadora',
  ],
};

/**
 * Perfil provisional de consumos medios para mostrar kits antes de pedir los
 * equipos reales. Las potencias y hábitos proceden de las plantillas vigentes.
 * Se conserva como vivienda real sólo cuando el usuario selecciona un kit.
 */
export function createQuickHouseholdProfile(profileId: QuickProfileId): HouseholdProfile {
  const names = PROFILE_EQUIPMENT[profileId];
  const appliances = names.flatMap((name) => {
    const template = APPLIANCE_TEMPLATES.find((item) => item.name === name);
    if (!template) return [];
    const appliance = templateToAppliance(template, uid('app'));
    return [{
      ...appliance,
      // Las cargas base se mantienen en todos los niveles; las demás conservan
      // la prioridad definida en el catálogo para formar los niveles de cobertura.
      priority: ESSENTIAL_EQUIPMENT_SET.has(name)
        ? 'critical' as const
        : profileId === 'comfort'
          ? 'important' as const
          : appliance.priority,
    }];
  });
  const riceCooker = appliances.find((item) => item.name === 'Arrocera familiar');
  const activities = defaultCookingActivities().map((activity) =>
    riceCooker && (activity.id === 'lunch' || activity.id === 'dinner')
      ? { ...activity, applianceIds: [riceCooker.id] }
      : activity,
  );
  const now = new Date().toISOString();
  return {
    id: uid('hogar'),
    name: 'Mi vivienda',
    appliances,
    cooking: { ...DEFAULT_COOKING },
    activities,
    night: {
      essentialIds: appliances
        .filter((item) => ESSENTIAL_EQUIPMENT_SET.has(item.name))
        .map((item) => item.id),
    },
    createdAt: now,
    updatedAt: now,
  };
}
