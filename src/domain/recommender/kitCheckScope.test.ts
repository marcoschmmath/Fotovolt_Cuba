import { describe, expect, it } from 'vitest';
import { kitCheckRecommendationScope } from './kitCheckScope';

describe('alcance de alternativas al comprobar un kit', () => {
  it('mantiene los equipos seleccionados y solicita 24 h solo cuando se pide', () => {
    expect(kitCheckRecommendationScope({
      recommendationTier: 'blackout',
      requireBlackout: true,
    })).toEqual({
      tiers: ['essential'],
      requireBlackout: true,
      includeAllSelectedAppliances: true,
    });
  });

  it('no transforma un identificador histórico en una prueba obligatoria', () => {
    expect(kitCheckRecommendationScope({
      recommendationTier: 'blackout',
      requireBlackout: false,
    })).toEqual({
      tiers: ['essential'],
      requireBlackout: false,
      includeAllSelectedAppliances: true,
    });
  });

  it('usa el mismo alcance en instalaciones nuevas sin campos heredados', () => {
    expect(kitCheckRecommendationScope({ requireBlackout: false })).toEqual({
      tiers: ['essential'],
      requireBlackout: false,
      includeAllSelectedAppliances: true,
    });
  });
});
