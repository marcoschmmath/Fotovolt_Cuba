import { coveragePercent } from '../ui/coverageText';
import { hasUnservedEnergy, type BehaviorOutcome } from '../domain/simulator/scenarioGrid';

export type VerdictTone = 'good' | 'warn' | 'bad';

/** Resume suficiencia energética; los datos estimados o pendientes no se convierten en advertencias. */
export function systemVerdict(outcome: BehaviorOutcome): { tone: VerdictTone; title: string; text: string } {
  if (outcome.cookingMealsUnmetWorst > 0) {
    return { tone: 'warn', title: 'Quedan comidas sin preparar', text: 'El sistema no alcanza a cubrir todas las comidas declaradas en los escenarios evaluados.' };
  }
  if (hasUnservedEnergy(outcome.unservedKwhWorst)) {
    return {
      tone: 'warn',
      title: 'Falta energía en algunos escenarios',
      text: `La cobertura en el peor escenario con red es ${coveragePercent(outcome.coverageWorst, true)}.`,
    };
  }
  if (!outcome.energySustainable) {
    return { tone: 'warn', title: 'La batería no se recupera', text: 'Aunque la demanda se cubre durante el día evaluado, la batería no recupera su carga inicial en todos los escenarios. El sistema no podría repetir ese comportamiento indefinidamente.' };
  }
  if (outcome.coverageWorst === 0) {
    return { tone: 'good', title: 'Añade los consumos de tu vivienda', text: 'Cuando declares los equipos que utilizas podremos estimar qué parte de tu consumo puede cubrir el sistema.' };
  }
  return { tone: 'good', title: 'Cubre los escenarios ensayados con retorno de red', text: 'La demanda declarada queda cubierta en los escenarios evaluados.' };
}
