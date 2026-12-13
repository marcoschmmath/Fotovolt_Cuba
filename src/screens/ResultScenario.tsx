import { useMemo } from 'react';
import { batteryPack } from '../domain/calculator/battery';
import type { GridReturnScenario } from '../domain/simulator/gridScenarios';
import type { IntervalResult } from '../domain/core/types';
import { EVALUATION_START_HOUR, simulateEvaluationScenario, type CookingMode, type EvaluationInput, type ScenarioOutcome } from '../domain/simulator/scenarioGrid';
import { formatHour, InverterPowerChart, SocChart } from '../ui/charts';
import { fmtKwh, fmtW, Note } from '../ui/components';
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
  const peakRows = useMemo(() => {
    const grouped = new Map<string, { hour: number; watts: number; loads: NonNullable<IntervalResult['peakDemandLoads']> }>();
    for (const interval of trace.intervals) {
      const watts = interval.peakDemandW ?? 0;
      if (watts <= 0) continue;
      const loads = interval.peakDemandLoads ?? [];
      const signature = loads
        .map((load) => `${load.id}:${Math.round(load.powerW)}`)
        .sort()
        .join('|') || `interval-${interval.index}`;
      const current = grouped.get(signature);
      if (!current || watts > current.watts) {
        grouped.set(signature, {
          hour: interval.peakDemandAtHour ?? interval.hour,
          watts,
          loads,
        });
      }
    }
    return [...grouped.values()]
      .sort((a, b) => b.watts - a.watts || a.hour - b.hour)
      .slice(0, 6);
  }, [trace.intervals]);
  const maximumInstantaneousW = peakRows[0]?.watts ?? 0;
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
          <h3>Potencia que pide la casa y aporte del inversor</h3>
          <p className="field__hint">La línea continua muestra el aporte medio de FV y batería en cada intervalo. La discontinua muestra el máximo instantáneo de las cargas que coincidieron, sin diluir los usos cortos en el promedio de 15 minutos.</p>
          <InverterPowerChart intervals={trace.intervals} ratedW={inverter.ratedW} startHour={EVALUATION_START_HOUR} />
          <section className="peak-list" aria-labelledby="instant-peaks-heading">
            <h3 id="instant-peaks-heading">Picos instantáneos de demanda</h3>
            <p className="field__hint">Máximos simultáneos por horario. La potencia de cada equipo aparece con el margen de estimación que usa el dimensionamiento cuando no se ha confirmado su placa.</p>
            {peakRows.length > 0 ? (
              <ol className="peak-list__items">
                {peakRows.map((peak, index) => (
                  <li className="peak-list__item" key={peak.loads.map((load) => load.id).join('|') || index}>
                    <div className="peak-list__head">
                      <strong>{fmtW(peak.watts)}</strong>
                      <span>{formatHour(peak.hour)}</span>
                    </div>
                    <p>{peak.loads.map((load) => `${load.name} · ${fmtW(load.powerW)}`).join(' + ') || 'Cargas simultáneas'}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="field__hint">No se registraron cargas simultáneas en este escenario.</p>
            )}
            <p className="peak-list__design">Pico de diseño con arranques simultáneos: <strong>{fmtW(trace.totals.peakSurgeW)}</strong>.</p>
            {trace.totals.peakSurgeW > maximumInstantaneousW + 1 && (
              <p className="field__hint">Este valor añade el margen de arranque de los motores activos en cada franja; no suma arranques de equipos que trabajan en horarios distintos.</p>
            )}
          </section>
          <h3>Carga de la batería</h3>
          <SocChart intervals={trace.intervals} minSoc={minSoc} startHour={EVALUATION_START_HOUR} />
          <p className="field__hint">Carga al terminar: {Math.round(trace.totals.finalSoc * 100)} %.</p>
        </>
      )}
    </section>
  );
}
