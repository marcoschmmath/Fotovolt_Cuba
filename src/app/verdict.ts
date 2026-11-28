import type { BehaviorOutcome } from '../domain/simulator/scenarioGrid';
import type { checkInverterCompatibility } from '../domain/calculator/inverter';

export type VerdictTone = 'good' | 'warn' | 'bad';
type CheckStatus = ReturnType<typeof checkInverterCompatibility>['status'];

const percent = (value: number) => `${Math.round(value * 100)} %`;

/**
 * La frase que encabeza el resultado (y que repite la portada). No calcula
 * nada: traduce a lenguaje llano lo que ya dicen el simulador y las
 * comprobaciones eléctricas.
 */
export function systemVerdict(outcome: BehaviorOutcome, status: CheckStatus): { tone: VerdictTone; title: string; text: string } {
  const fullCoverage = outcome.coverageWorst >= 0.999;
  const energyCompatible = fullCoverage && outcome.energySustainable && outcome.cookingMealsUnmetWorst === 0;

  if (status === 'incompatible') {
    return {
      tone: 'bad',
      title: 'No lo instales así todavía',
      text: energyCompatible
        ? 'La energía alcanza, pero hay un problema eléctrico que corregir primero.'
        : 'Hay un problema eléctrico y, además, la energía no alcanza en todos los casos.',
    };
  }
  if (energyCompatible && status === 'verified') {
    return { tone: 'good', title: 'Este sistema le sirve a tu casa', text: 'Cubre lo que usas sin importar a qué hora venga la corriente, y la batería se recupera. No se detectan incompatibilidades.' };
  }
  if (energyCompatible) {
    return { tone: 'warn', title: 'La energía alcanza, faltan datos', text: 'Antes de comprar hay que confirmar la conexión eléctrica de los equipos.' };
  }
  if (fullCoverage && !outcome.energySustainable) {
    return { tone: 'warn', title: 'Cubre el día, pero la batería no se recupera', text: `La batería termina por debajo del ${Math.round(outcome.initialSoc * 100)} % con que empezó: no se puede asegurar que se repita cada día.` };
  }
  if (fullCoverage) {
    return { tone: 'warn', title: 'Quedan comidas sin preparar', text: 'A ciertas horas de retorno de la corriente no se puede cocinar. Toca las horas de abajo para ver cuáles.' };
  }
  const tone = outcome.coverageWorst >= 0.7 ? 'warn' : 'bad';
  // Un día típico completo no basta: hay horas de retorno en las que falta energía.
  if (Math.round(outcome.coverageMedian * 100) >= 100) {
    return { tone, title: 'A ciertas horas no le alcanza', text: `En un día típico lo cubre todo, pero en el peor horario se queda en el ${Math.floor(outcome.coverageWorst * 100)} %. Toca las horas de abajo para ver cuándo falla.` };
  }
  return {
    tone,
    title: `Cubre el ${percent(outcome.coverageMedian)} de lo que necesitas`,
    text: 'Cambia según la hora a la que vuelva la corriente. Toca las horas de abajo para ver cuándo falla.',
  };
}
