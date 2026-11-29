import { describe, expect, it } from 'vitest';
import { systemVerdict } from './verdict';

const outcome = (change: object) => ({
  coverageMedian: 1,
  coverageWorst: 1,
  energySustainable: true,
  cookingMealsUnmetWorst: 0,
  initialSoc: 0.3,
  ...change,
}) as unknown as Parameters<typeof systemVerdict>[0];

describe('systemVerdict', () => {
  it('no anuncia 100 % cuando el peor horario no alcanza', () => {
    const verdict = systemVerdict(outcome({ coverageWorst: 0.996 }), 'verified');
    expect(verdict.title).toBe('A ciertas horas no le alcanza');
    expect(verdict.text).toContain('99 %');
  });

  it('avisa de comidas sin preparar aunque la cobertura sea completa', () => {
    expect(systemVerdict(outcome({ cookingMealsUnmetWorst: 1 }), 'verified').title).toBe('Quedan comidas sin preparar');
  });

  it('una incompatibilidad eléctrica manda sobre la energía', () => {
    expect(systemVerdict(outcome({}), 'incompatible').tone).toBe('bad');
  });
});
