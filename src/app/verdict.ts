import { coveragePercent } from '../ui/coverageText';
import { COOKING_WINDOW_EXTENDED, GRID_ASSIST_UNVERIFIED, hasUnservedEnergy, POWER_ESTIMATE_UNVERIFIED, type BehaviorOutcome } from '../domain/simulator/scenarioGrid';
import type { TechnicalVerificationStatus } from '../domain/calculator/inverter';

export type VerdictTone = 'good' | 'warn' | 'bad';

/** Traduce el resultado de los 24 retornos de red; no certifica el apagón total. */
export function systemVerdict(outcome: BehaviorOutcome, status: TechnicalVerificationStatus): { tone: VerdictTone; title: string; text: string } {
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
      text: `La cobertura típica simulada es ${coveragePercent(outcome.coverageMedian)} y en el peor escenario de retorno de red es ${coveragePercent(outcome.coverageWorst, true)}.`,
    };
  }
  if (outcome.coverageWorst === 0) {
    return { tone: 'warn', title: 'No hay demanda que verificar', text: 'Declara los consumos de la vivienda para comprobar si el sistema los cubre.' };
  }
  if (!outcome.energySustainable) {
    return { tone: 'warn', title: 'La batería no se recupera', text: 'La demanda se cubre ese día, pero en algún escenario de retorno de red la batería termina por debajo de su carga inicial. No se puede dar por repetible ese día.' };
  }
  const fuel = outcome.scenarios.some((scenario) => scenario.cookingMealsSubstituted > 0) ? ' Hay comidas cubiertas por el combustible declarado, no por el sistema eléctrico.' : '';
  const scope = 'En los 24 escenarios con retorno de red se cubre la demanda simulada y la batería recupera su carga inicial. El apagón total de 24 h se evalúa aparte.' + fuel;
  if (outcome.diagnostics.some(({ code }) => code === POWER_ESTIMATE_UNVERIFIED)) {
    return { tone: 'warn', title: 'Falta confirmar la potencia de tus equipos', text: `${scope} Comprueba las placas: el margen aplicado a las estimaciones no confirma el pico real.` };
  }
  if (outcome.diagnostics.some(({ code }) => code === COOKING_WINDOW_EXTENDED)) {
    return { tone: 'warn', title: 'La cocina se sale del horario declarado', text: 'Se conserva la demanda eléctrica, pero la simulación cambia el horario. Ajusta las ventanas antes de dar por cubierto tu horario habitual.' };
  }
  if (outcome.diagnostics.some(({ code }) => code === GRID_ASSIST_UNVERIFIED)) {
    return { tone: 'warn', title: 'Falta confirmar el funcionamiento combinado con la red', text: `${scope} Comprueba que el inversor y la instalación admitan alimentar cargas simultáneamente desde la red y el inversor.` };
  }
  if (status !== 'verified') {
    return { tone: 'warn', title: 'La energía alcanza en la simulación, falta verificar la conexión', text: scope };
  }
  return { tone: 'good', title: 'Cubre los escenarios ensayados con retorno de red', text: scope };
}
