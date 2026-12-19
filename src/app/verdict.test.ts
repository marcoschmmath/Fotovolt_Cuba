import { describe, expect, it } from 'vitest';
import type { BehaviorOutcome } from '../domain/simulator/scenarioGrid';
import { systemVerdict } from './verdict';

const outcome = (change: Partial<BehaviorOutcome> = {}): BehaviorOutcome => ({
  mode: 'usual',
  scenarios: [],
  blackout: { coverage: 0, balanceValid: false } as BehaviorOutcome['blackout'],
  coverageMedian: 1,
  coverageWorst: 1,
  coverageBest: 1,
  variation: 0,
  unservedKwhWorst: 0,
  gridKwhMedian: 0,
  pvKwhMedian: 0,
  nightDeficitKwhWorst: 0,
  cookingMealsUnmetWorst: 0,
  initialSoc: 0.3,
  energySustainable: true,
  balanceValid: true,
  diagnostics: [],
  ...change,
});

const unverified = { code: 'POWER_ESTIMATE_UNVERIFIED', level: 'warning' as const, message: 'Falta placa' };

describe('systemVerdict', () => {
  it('no anuncia 100 % en el peor horario ni siquiera con un déficit menor al 0,1 %', () => {
    const verdict = systemVerdict(outcome({ coverageWorst: 0.9999, unservedKwhWorst: 0.0001 }), 'verified');
    expect(verdict.tone).toBe('warn');
    expect(verdict.title).toBe('Falta energía en algunos escenarios');
    expect(verdict.text).toContain('es < 100 %');
  });

  it('avisa de comidas sin preparar aunque la cobertura sea completa', () => {
    expect(systemVerdict(outcome({ cookingMealsUnmetWorst: 1 }), 'verified').title).toBe('Quedan comidas sin preparar');
  });

  it('una incompatibilidad eléctrica manda sobre la energía', () => {
    expect(systemVerdict(outcome({ balanceValid: false, diagnostics: [unverified] }), 'incompatible').tone).toBe('bad');
  });

  it('no afirma suficiencia si el balance es inválido o si la batería pierde carga', () => {
    expect(systemVerdict(outcome({ balanceValid: false }), 'verified').title).toBe('No se pudo validar la simulación');
    expect(systemVerdict(outcome({ energySustainable: false }), 'verified').title).toBe('La batería no se recupera');
  });

  it('no convierte una estimación de potencia en una advertencia si la evaluación energética es favorable', () => {
    const verdict = systemVerdict(outcome({ diagnostics: [unverified] }), 'verified');
    expect(verdict).toMatchObject({ tone: 'good', title: 'La simulación cubre los escenarios evaluados' });
    expect(verdict.text).not.toContain('placas de los equipos');
    expect(verdict.text).toContain('La demanda energética estimada queda cubierta');
  });

  it('mantiene un resultado favorable cuando la única limitación es una potencia estimada', () => {
    const verdict = systemVerdict(outcome({ diagnostics: [unverified] }), 'partial');
    expect(verdict.tone).toBe('good');
  });

  it.each(['GRID_ASSIST_UNVERIFIED', 'COOKING_WINDOW_EXTENDED'])('no aprueba con %s', (code) => {
    expect(systemVerdict(outcome({ diagnostics: [{ ...unverified, code }] }), 'verified').tone).toBe('warn');
  });

  it('delimita el resultado positivo a los escenarios con retorno; no avala el apagón', () => {
    const verdict = systemVerdict(outcome(), 'verified');
    expect(verdict.tone).toBe('good');
    expect(verdict.text).toContain('La demanda simulada se cubre');
    expect(verdict.text).not.toContain('apagón total de 24 h');
  });
});
