import { coveragePercent } from '../ui/coverageText';
import { hasUnservedEnergy, type BehaviorOutcome } from '../domain/simulator/scenarioGrid';
import type { TechnicalVerificationStatus } from '../domain/calculator/inverter';

export type VerdictTone = 'good' | 'warn' | 'bad';

/** Resume los escenarios con red; las estimaciones habituales no son una advertencia. */
export function systemVerdict(outcome: BehaviorOutcome, status: TechnicalVerificationStatus, requireBlackout = false): { tone: VerdictTone; title: string; text: string } {
  if (status === 'incompatible') {
    return { tone: 'bad', title: 'No lo instales así todavía', text: 'Hay una incompatibilidad eléctrica que corregir. La cobertura simulada no sustituye esta comprobación.' };
  }
  if (!outcome.balanceValid) {
    return { tone: 'warn', title: 'No se pudo validar la simulación', text: 'El balance energético no cuadra en al menos un escenario de retorno de red. No se puede concluir que el sistema alcance.' };
  }
  if (outcome.cookingMealsUnmetWorst > 0) {
    return { tone: 'warn', title: 'Quedan comidas sin preparar', text: 'Al menos una comida queda sin cubrir en los escenarios de retorno de red ensayados.' };
  }
  if (hasUnservedEnergy(outcome.unservedKwhWorst)) {
    return {
      tone: 'warn',
      title: 'Falta energía en algunos escenarios',
      text: `La cobertura en el peor escenario con red es ${coveragePercent(outcome.coverageWorst, true)}.`,
    };
  }
  if (outcome.coverageWorst === 0) {
    return { tone: 'warn', title: 'No hay demanda que verificar', text: 'Declara los consumos de la vivienda para comprobar si el sistema los cubre.' };
  }
  if (!outcome.energySustainable) {
    return { tone: 'warn', title: 'La batería no se recupera', text: 'La demanda se cubre ese día, pero en algún escenario de retorno de red la batería termina por debajo de su carga inicial. No se puede dar por repetible ese día.' };
  }
  if (requireBlackout) {
    const blackoutPassed = outcome.blackout.balanceValid &&
      !hasUnservedEnergy(outcome.blackout.unservedKwh) &&
      outcome.blackout.cookingMealsUnmet === 0;
    if (!blackoutPassed) {
      return {
        tone: 'warn',
        title: 'No supera la prueba de 24 horas sin red',
        text: outcome.blackout.balanceValid
          ? 'Durante la simulación de 24 horas sin conexión a la red quedaron equipos o actividades sin cubrir.'
          : 'No se pudo validar el balance energético de la simulación de 24 horas sin red.',
      };
    }
    return {
      tone: 'good',
      title: '¡Tu kit puede mantener tu casa con electricidad durante al menos 24 horas sin red!',
      text: 'La simulación mantuvo todos los equipos seleccionados durante 24 horas continuas sin conexión a la red.',
    };
  }
  return { tone: 'good', title: 'Cubre los escenarios ensayados con retorno de red', text: 'La demanda simulada se cubre y la batería recupera su carga inicial en los horarios evaluados.' };
}
