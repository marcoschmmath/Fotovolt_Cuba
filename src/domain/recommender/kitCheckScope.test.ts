import { describe, expect, it } from 'vitest';
import { kitCheckRecommendationScope } from './kitCheckScope';

describe('alcance de alternativas al comprobar un kit', () => {
  it('mantiene el nivel blackout y exige 24 horas al sustituir un kit de 24 horas', () => {
    expect(kitCheckRecommendationScope({
      recommendationTier: 'blackout',
      requireBlackout: true,
    })).toEqual({
      tiers: ['blackout'],
      requireBlackout: true,
      includeAllSelectedAppliances: true,
    });
  });

  it('no rebaja un nivel normal cuando el cliente también exige 24 horas', () => {
    expect(kitCheckRecommendationScope({
      recommendationTier: 'normal',
      requireBlackout: true,
    })).toEqual({
      tiers: ['normal'],
      requireBlackout: true,
      includeAllSelectedAppliances: true,
    });
  });

  it('conserva un único nivel en instalaciones antiguas sin tier guardado', () => {
    expect(kitCheckRecommendationScope({ requireBlackout: false })).toEqual({
      tiers: ['normal'],
      requireBlackout: false,
      includeAllSelectedAppliances: true,
    });
    expect(kitCheckRecommendationScope({ requireBlackout: true })).toEqual({
      tiers: ['blackout'],
      requireBlackout: true,
      includeAllSelectedAppliances: true,
    });
  });
});
