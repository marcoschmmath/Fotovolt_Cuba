import { useMemo } from 'react';
import { batteryPack } from '../domain/calculator/battery';
import type { GridReturnScenario } from '../domain/simulator/gridScenarios';
import type { IntervalResult } from '../domain/core/types';
import { EVALUATION_START_HOUR, simulateEvaluationScenario, type CookingMode, type EvaluationInput, type ScenarioOutcome } from '../domain/simulator/scenarioGrid';
import { formatHour, InverterPowerChart, SocChart } from '../ui/charts';
import { fmtKwh, fmtW, Note } from '../ui/components';
import { coveragePercent } from '../ui/coverageText';

export function ResultScenario({ input, scenario, outcome, behavior, blackout, initialSoc, nightKwh, section }: {
  input: EvaluationInput;
  scenario: GridReturnScenario;
  outcome: ScenarioOutcome;
  behavior: CookingMode;
  blackout: boolean;
  initialSoc: number;
  nightKwh: number;
  section: 'power' | 'loads' | 'battery';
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
  const maximumInstantaneousW = Math.max(0, ...trace.intervals.map((interval) => interval.peakDemandW ?? 0));
  const designPeakW = trace.totals.peakSurgeW;
  const designPeakLoads = trace.totals.peakSurgeLoads ?? [];
  const continuousOverload = maximumInstantaneousW > inverter.ratedW + 1;
  const surgeOverload = inverter.surgeW > 0 && designPeakW > inverter.surgeW + 1;
  const surgeUnverified = inverter.surgeW <= 0;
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
          {section === 'power' && <dl className="figures">
            <div><dt>Demanda cubierta</dt><dd>{coveragePercent(outcome.coverage)}</dd></div>
            <div><dt>Energía no suministrada</dt><dd>{fmtKwh(outcome.unservedKwh)}</dd></div>
            <div><dt>Energía tomada de la red</dt><dd>{fmtKwh(outcome.gridKwh)}</dd></div>
          </dl>}
          {(outcome.cookingMealsUnmet > 0 || outcome.cookingMealsSubstituted > 0) && (
            <p className="field__hint">Comidas sin cubrir: {outcome.cookingMealsUnmet}. Con combustible alternativo: {outcome.cookingMealsSubstituted}.</p>
          )}
          {nightKwh > 0 && <p className="field__hint">Consumo reservado para la noche: {fmtKwh(nightKwh)}. Déficit nocturno: {fmtKwh(outcome.nightDeficitKwh)}.</p>}
          {section === 'power' && <>
          <h3>Potencia que pide la casa y aporte del inversor</h3>
          <p className="field__hint">La curva continua es el aporte medio real de FV y batería. La línea discontinua conserva la potencia de funcionamiento máxima de los equipos que coinciden dentro del intervalo. El punto destacado muestra el pico de diseño al añadir los márgenes de arranque coincidentes.</p>
          <InverterPowerChart
            intervals={trace.intervals}
            ratedW={inverter.ratedW}
            surgeW={inverter.surgeW}
            surgeSeconds={inverter.surgeSeconds}
            designPeakW={designPeakW}
            designPeakAtHour={trace.totals.peakSurgeAtHour}
            startHour={EVALUATION_START_HOUR}
          />
          {continuousOverload && (
            <Note level="warning" title="La potencia continua del inversor puede ser insuficiente">
              La vivienda llega a pedir {fmtW(maximumInstantaneousW)} al mismo tiempo, pero el inversor declara {fmtW(inverter.ratedW)} continuos. El simulador puede dejar equipos sin alimentar por potencia aunque todavía quede energía en la batería.
            </Note>
          )}
          {surgeOverload && (
            <Note level="warning" title="El pico de diseño supera la sobrecarga declarada">
              Se estiman {fmtW(designPeakW)} con arranques coincidentes y el inversor declara {fmtW(inverter.surgeW)} durante {inverter.surgeSeconds} s. No debe considerarse compatible sin revisar los picos reales y las fichas de los motores.
            </Note>
          )}
          {surgeUnverified && (
            <Note level="warning" title="No se puede verificar la capacidad de arranque">
              El catálogo no declara potencia de sobrecarga para este inversor. La potencia continua por sí sola no demuestra que pueda arrancar motores o compresores.
            </Note>
          )}
          </>}
          {section === 'loads' && <section className="peak-list" aria-labelledby="instant-peaks-heading">
            <h3 id="instant-peaks-heading">Picos de funcionamiento y arranque</h3>
            <p className="field__hint">El listado identifica los aparatos que coinciden y el mayor pico de funcionamiento. El pico de diseño añade una envolvente conservadora de arranques: suma los márgenes de los motores que coinciden en esa franja, no los de equipos que trabajan a distintas horas.</p>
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
            <div className="peak-list__design">
              <strong>Pico de diseño con arranques coincidentes: {fmtW(designPeakW)}</strong>
              {typeof trace.totals.peakSurgeAtHour === 'number' && <span> a las {formatHour(trace.totals.peakSurgeAtHour)}</span>}
            </div>
            {designPeakLoads.length > 0 && (
              <ol className="peak-list__items peak-list__items--surge">
                {designPeakLoads.map((load) => (
                  <li className="peak-list__item" key={load.id}>
                    <div className="peak-list__head">
                      <strong>{load.name}</strong>
                      <span>{fmtW(load.surgeW)} de diseño</span>
                    </div>
                    <p>{fmtW(load.runningW)} en funcionamiento + {fmtW(load.surgeExtraW)} de margen de arranque</p>
                  </li>
                ))}
              </ol>
            )}
            <p className="field__hint">Ficha del inversor: {fmtW(inverter.ratedW)} continuos · {fmtW(inverter.surgeW)} de sobrecarga durante {inverter.surgeSeconds} s.</p>
            <p className="field__hint">La aplicación compara la amplitud en W. No inventa la duración de arranque de cada aparato: comprueba ese dato en la placa o ficha del motor y confirma que su pico cabe dentro de los {inverter.surgeSeconds} s declarados por el inversor.</p>
          </section>}
          {section === 'battery' && <>
          <h3>Carga de la batería</h3>
          <SocChart intervals={trace.intervals} minSoc={minSoc} startHour={EVALUATION_START_HOUR} />
          <p className="field__hint">Carga al terminar: {Math.round(trace.totals.finalSoc * 100)} %.</p>
          </>}
        </>
      )}
    </section>
  );
}
