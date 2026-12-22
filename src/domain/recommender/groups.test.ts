import { describe, expect, it } from 'vitest';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from '../catalog/verifiedEquipment';
import { TIER_INFO, type RecommendationTierId } from '../household/tiers';
import { groupDescription, groupRecommendations, groupTitle, kitKey } from './groups';
import type { Recommendation, RecommendedKit } from './recommend';

function kit(panelCount: number, batteryCount: number, inverterIndex: number): RecommendedKit {
  return {
    panel: VERIFIED_PANELS[0], panelCount,
    battery: VERIFIED_BATTERIES[0], batteryCount,
    inverter: VERIFIED_INVERTERS[inverterIndex],
    status: 'verified', equivalentBatteries: [],
  };
}
const found = (tier: RecommendationTierId, value: RecommendedKit): Recommendation => ({ tier, kit: value, reason: null, excluded: [], simulations: 0 });
const missing = (tier: RecommendationTierId, reason: string): Recommendation => ({ tier, kit: null, reason, excluded: [], simulations: 0 });

const small = () => kit(4, 1, 0);
const medium = () => kit(4, 1, 2);
const large = () => kit(6, 2, 1);

describe('groupRecommendations', () => {
  it('tres kits distintos son tres grupos, uno por nivel', () => {
    const groups = groupRecommendations([found('essential', small()), found('normal', medium()), found('blackout', large())]);
    expect(groups.map((group) => group.tiers)).toEqual([['essential'], ['normal'], ['blackout']]);
  });

  it('tres niveles con el mismo kit son UNA sola recomendación', () => {
    const results = [found('essential', small()), found('normal', small()), found('blackout', small())];
    const groups = groupRecommendations(results);
    expect(groups).toHaveLength(1);
    expect(groups[0].tiers).toEqual(['essential', 'normal', 'blackout']);
  });

  it('sólo agrupa niveles cuando coincide todo el conjunto de configuraciones compatibles', () => {
    const first = found('essential', small());
    first.compatibleKits = [small(), medium()];
    const same = found('normal', small());
    same.compatibleKits = [small(), medium()];
    const different = found('blackout', small());
    different.compatibleKits = [small()];

    const groups = groupRecommendations([first, same, different]);
    expect(groups.map((group) => group.tiers)).toEqual([['essential', 'normal'], ['blackout']]);
  });

  it('del grupo se queda el resultado del nivel más grande, que cubre a todos', () => {
    const results = [found('essential', small()), found('normal', small()), found('blackout', small())];
    expect(groupRecommendations(results)[0].result).toBe(results[2]);
  });

  it('si coinciden los dos primeros, se juntan y el tercero va aparte', () => {
    const groups = groupRecommendations([found('essential', small()), found('normal', small()), found('blackout', large())]);
    expect(groups.map((group) => group.tiers)).toEqual([['essential', 'normal'], ['blackout']]);
    expect(groups[0].result.tier).toBe('normal');
  });

  it('si coinciden los dos últimos, se juntan y el primero va aparte', () => {
    const groups = groupRecommendations([found('essential', small()), found('normal', large()), found('blackout', large())]);
    expect(groups.map((group) => group.tiers)).toEqual([['essential'], ['normal', 'blackout']]);
    expect(groups[1].result.tier).toBe('blackout');
  });

  it('un kit con un solo panel de diferencia ya es otro kit', () => {
    const groups = groupRecommendations([found('essential', kit(4, 1, 0)), found('normal', kit(5, 1, 0)), found('blackout', kit(5, 1, 0))]);
    expect(groups.map((group) => group.tiers)).toEqual([['essential'], ['normal', 'blackout']]);
  });

  it('sólo se fusionan niveles consecutivos', () => {
    const groups = groupRecommendations([found('essential', small()), found('normal', large()), found('blackout', small())]);
    expect(groups).toHaveLength(3);
  });

  it('niveles sin kit y con el mismo motivo se muestran juntos; con otro motivo, no', () => {
    const same = groupRecommendations([missing('essential', 'A'), missing('normal', 'A'), found('blackout', small())]);
    expect(same.map((group) => group.tiers)).toEqual([['essential', 'normal'], ['blackout']]);
    const different = groupRecommendations([missing('essential', 'A'), missing('normal', 'B'), missing('blackout', 'B')]);
    expect(different.map((group) => group.tiers)).toEqual([['essential'], ['normal', 'blackout']]);
  });

  it('un nivel sin kit nunca se fusiona con uno que sí lo tiene', () => {
    const groups = groupRecommendations([found('essential', small()), missing('normal', 'A'), found('blackout', small())]);
    expect(groups).toHaveLength(3);
  });

  it('sin resultados no hay grupos', () => {
    expect(groupRecommendations([])).toEqual([]);
  });

  it('kitKey identifica el kit por sus equipos y cantidades', () => {
    expect(kitKey(small())).toBe(kitKey(small()));
    expect(kitKey(small())).not.toBe(kitKey(kit(4, 2, 0)));
    expect(kitKey(small())).not.toBe(kitKey(medium()));
  });
});

describe('textos de cada grupo', () => {
  it('las agrupaciones heredadas describen la misma selección de equipos', () => {
    expect(groupTitle(['normal'])).toBe('Equipos seleccionados');
    expect(groupDescription(['normal'])).toBe(TIER_INFO.normal.description);
  });

  it('los tres niveles juntos se presentan como «Tu kit recomendado»', () => {
    const tiers: RecommendationTierId[] = ['essential', 'normal', 'blackout'];
    expect(groupTitle(tiers)).toBe('Tu kit recomendado');
    expect(groupDescription(tiers)).toContain('todos los equipos seleccionados');
    expect(groupDescription(tiers)).toContain(TIER_INFO.blackout.description);
  });

  it('dos niveles juntos nombran a los dos', () => {
    expect(groupTitle(['essential', 'normal'])).toBe('Equipos seleccionados');
    expect(groupTitle(['normal', 'blackout'])).toBe('Equipos seleccionados');
    expect(groupDescription(['normal', 'blackout'])).toContain('La prueba de 24 horas es independiente');
    expect(groupDescription(['normal', 'blackout'])).toContain(TIER_INFO.blackout.description);
  });
});
