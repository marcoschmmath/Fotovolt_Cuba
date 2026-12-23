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
    expect(verdict).toMatchObject({ tone: 'good', title: 'Cubre los escenarios ensayados con retorno de red' });
    expect(verdict.text).not.toContain('placas de los equipos');
    expect(verdict.text).toContain('La demanda simulada se cubre');
  });

  it('mantiene un resultado favorable cuando la única limitación es una potencia estimada', () => {
    const verdict = systemVerdict(outcome({ diagnostics: [unverified] }), 'partial');
    expect(verdict.tone).toBe('good');
  });

  it.each(['GRID_ASSIST_UNVERIFIED', 'COOKING_WINDOW_EXTENDED'])('no aprueba con %s', (code) => {
    expect(systemVerdict(outcome({ diagnostics: [{ ...unverified, code }] }), 'verified').tone).toBe('good');
  });

  it('muestra la autonomía de 24 horas sólo cuando fue exigida y superada', () => {
    const blackout = {
      coverage: 1,
      unservedKwh: 0,
      cookingMealsUnmet: 0,
      balanceValid: true,
    } as BehaviorOutcome['blackout'];
    const result = systemVerdict(outcome({ blackout }), 'verified', true);
    expect(result).toMatchObject({
      tone: 'good',
      title: '¡Tu kit puede mantener tu casa con electricidad durante al menos 24 horas sin red!',
    });
    expect(result.text).toContain('24 horas continuas sin conexión a la red.');

    const ordinaryResult = systemVerdict(outcome({ blackout }), 'verified');
    expect(ordinaryResult.title).toBe('Cubre los escenarios ensayados con retorno de red');
  });

  it('no anuncia 24 horas si la prueba solicitada deja cargas sin cubrir', () => {
    const blackout = {
      coverage: 0.8,
      unservedKwh: 0.4,
      cookingMealsUnmet: 0,
      balanceValid: true,
    } as BehaviorOutcome['blackout'];
    const result = systemVerdict(outcome({ blackout }), 'verified', true);
    expect(result.tone).toBe('warn');
    expect(result.title).toBe('No supera la prueba de 24 horas sin red');
  });

  it('delimita el resultado positivo a los escenarios con retorno; no avala el apagón', () => {
    const verdict = systemVerdict(outcome(), 'verified');
    expect(verdict.tone).toBe('good');
    expect(verdict.text).toContain('La demanda simulada se cubre');
    expect(verdict.text).not.toContain('apagón total de 24 h');
  });
});
