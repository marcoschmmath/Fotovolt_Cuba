import { describe, expect, it } from 'vitest';
import { createQuickHouseholdProfile, QUICK_PROFILES } from './quickProfiles';
import { householdForTier } from './tiers';
import { electricalDemand } from '../calculator/loads';
import { systemParams } from '../system/types';

describe('perfiles rápidos para la primera recomendación', () => {
  it('ofrece tres niveles comprensibles sin pedir equipos uno por uno', () => {
    expect(QUICK_PROFILES.map((profile) => profile.id)).toEqual(['essential', 'comfort', 'whole']);
    expect(QUICK_PROFILES[2].title).toBe('24 horas sin red');
  });

  it('cada perfil incluye más cargas que el anterior y usa las plantillas reales', () => {
    const essential = createQuickHouseholdProfile('essential');
    const comfort = createQuickHouseholdProfile('comfort');
    const whole = createQuickHouseholdProfile('whole');

    expect(essential.appliances.length).toBeGreaterThan(0);
    expect(comfort.appliances.length).toBeGreaterThan(essential.appliances.length);
    expect(whole.appliances.length).toBeGreaterThan(comfort.appliances.length);
    expect(whole.appliances.some((item) => item.name === 'Aire acondicionado convencional')).toBe(true);
    expect(whole.appliances.every((item) => item.instantaneousPowerSource === 'estimated')).toBe(true);
  });

  it('el perfil «Más comodidad» incluye todos los equipos que promete en su nivel normal', () => {
    const profile = createQuickHouseholdProfile('comfort');
    const normal = householdForTier(profile, 'normal');
    expect(normal.appliances.map((item) => item.name)).toEqual(
      expect.arrayContaining([
        'Nevera', 'Ventilador', 'Bombillas LED', 'Carga de teléfonos móviles', 'Router',
        'Televisión', 'Portátil', 'Arrocera familiar',
      ]),
    );
  });

  it('asocia la arrocera familiar al almuerzo y la comida, y suma su demanda al dimensionar', () => {
    const profile = createQuickHouseholdProfile('comfort');
    const riceCooker = profile.appliances.find((item) => item.name === 'Arrocera familiar')!;
    const normal = householdForTier(profile, 'normal');
    const riceMeals = normal.activities.filter((activity) => activity.applianceIds.includes(riceCooker.id));

    expect(riceMeals.map((activity) => activity.id)).toEqual(['lunch', 'dinner']);
    expect(electricalDemand(normal, systemParams()).continuousW).toBeGreaterThan(1000);
  });

  it('el perfil de casa completa conserva también las cargas de mayor potencia', () => {
    const profile = createQuickHouseholdProfile('whole');
    const normal = householdForTier(profile, 'normal');
    const blackout = householdForTier(profile, 'blackout');
    expect(normal.appliances.some((item) => item.name === 'Aire acondicionado convencional')).toBe(true);
    expect(blackout.appliances.some((item) => item.name === 'Lavadora')).toBe(true);
  });

  it('usa IDs únicos y marca las cargas del perfil como incluidas en la primera estimación', () => {
    const profile = createQuickHouseholdProfile('essential');
    expect(new Set(profile.appliances.map((item) => item.id)).size).toBe(profile.appliances.length);
    expect(profile.night.essentialIds).toEqual(
      profile.appliances
        .filter((item) => ['Nevera', 'Ventilador', 'Bombillas LED', 'Carga de teléfonos móviles', 'Router'].includes(item.name))
        .map((item) => item.id),
    );
    expect(profile.appliances
      .filter((item) => profile.night.essentialIds.includes(item.id))
      .every((item) => item.priority === 'critical')).toBe(true);
  });
});
