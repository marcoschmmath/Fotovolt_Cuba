import { useMemo } from 'react';
import { batteryPack } from '../domain/calculator/battery';
import type { GridReturnScenario } from '../domain/simulator/gridScenarios';
import { EVALUATION_START_HOUR, simulateEvaluationScenario, type CookingMode, type EvaluationInput, type ScenarioOutcome } from '../domain/simulator/scenarioGrid';
import { InverterPowerChart, SocChart } from '../ui/charts';
import { fmtKwh, Note } from '../ui/components';
import { coveragePercent } from '../ui/coverageText';

export function ResultScenario({ input, scenario, outcome, behavior, blackout, initialSoc, nightKwh }: {
  input: EvaluationInput;
  scenario: GridReturnScenario;
  outcome: ScenarioOutcome;
  behavior: CookingMode;
  blackout: boolean;
  initialSoc: number;
  nightKwh: number;
}) {
  const { household, system, panel, battery, inverter } = input;
  const trace = useMemo(() => simulateEvaluationScenario({ household, system, panel, battery, inverter }, scenario, behavior),
    [household, system, panel, battery, inverter, scenario, behavior]);
  const minSoc = batteryPack(battery, system.batteryCount, system.params).minSoc;
  return (
    <section className="block" aria-labelledby="result-trace-heading">
      <h2 id="result-trace-heading">{blackout ? 'Apagón de 24 horas' : scenario.label}</h2>
      <p className="field__hint">
        {blackout
          ? 'Sin red durante toda la simulación.'
          : `Ventana de retorno de la corriente: ${scenario.label}. ${outcome.scenarioId === 'blackout' ? '' : 'Se evalúa este horario de forma independiente.'}`}{' '}
        De 08:00 a 08:00 del día siguiente, con la batería al {Math.round(initialSoc * 100)} % al empezar.
      </p>
      {!outcome.balanceValid ? <Note level="warning">No se pudo validar el balance energético de este escenario.</Note> : (
        <>
          <dl className="figures">
            <div><dt>Demanda cubierta</dt><dd>{coveragePercent(outcome.coverage)}</dd></div>
            <div><dt>Energía no suministrada</dt><dd>{fmtKwh(outcome.unservedKwh)}</dd></div>
            <div><dt>Energía tomada de la red</dt><dd>{fmtKwh(outcome.gridKwh)}</dd></div>
          </dl>
          {(outcome.cookingMealsUnmet > 0 || outcome.cookingMealsSubstituted > 0) && (
            <p className="field__hint">Comidas sin cubrir: {outcome.cookingMealsUnmet}. Con combustible alternativo: {outcome.cookingMealsSubstituted}.</p>
          )}
          {nightKwh > 0 && <p className="field__hint">Consumo reservado para la noche: {fmtKwh(nightKwh)}. Déficit nocturno: {fmtKwh(outcome.nightDeficitKwh)}.</p>}
          <h3>Potencia entregada por el inversor</h3>
          <p className="field__hint">Aporte de los paneles y la batería a los consumos, sin contar la energía que los alimenta directamente desde la red.</p>
          <InverterPowerChart intervals={trace.intervals} ratedW={inverter.ratedW} startHour={EVALUATION_START_HOUR} />
          <h3>Carga de la batería</h3>
          <SocChart intervals={trace.intervals} minSoc={minSoc} startHour={EVALUATION_START_HOUR} />
          <p className="field__hint">Carga al terminar: {Math.round(trace.totals.finalSoc * 100)} %.</p>
        </>
      )}
    </section>
  );
}
