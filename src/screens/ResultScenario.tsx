import { useMemo } from 'react';
import { batteryPack } from '../domain/calculator/battery';
import type { GridReturnScenario } from '../domain/simulator/gridScenarios';
import type { IntervalResult } from '../domain/core/types';
import { EVALUATION_START_HOUR, hasUnservedEnergy, simulateEvaluationScenario, type CookingMode, type EvaluationInput, type ScenarioOutcome } from '../domain/simulator/scenarioGrid';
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
    <section className="block result-trace" aria-labelledby="result-trace-heading">
      <div className="result-trace__heading">
        <h3 id="result-trace-heading">{blackout ? 'Apagón de 24 horas' : scenario.label}</h3>
        <p>{blackout ? 'Sin red durante toda la simulación.' : `Retorno de la corriente: ${scenario.label}.`} Periodo evaluado: 08:00 a 08:00; batería al {Math.round(initialSoc * 100)} % al comenzar.</p>
      </div>
      {!outcome.balanceValid ? <Note level="warning">No se pudo validar el balance energético de este escenario.</Note> : (
        <>
          {section === 'power' && (
            <>
              <div className="result-trace__energy">
                <div>
                  <span>Red utilizada en este horario</span>
                  <strong>{fmtKwh(outcome.gridKwh)}</strong>
                </div>
                {hasUnservedEnergy(outcome.unservedKwh) && (
                  <div className="result-trace__energy--deficit">
                    <span>Demanda sin cubrir</span>
                    <strong>{fmtKwh(outcome.unservedKwh)}</strong>
                  </div>
                )}
              </div>
              {(outcome.cookingMealsUnmet > 0 || outcome.cookingMealsSubstituted > 0) && (
                <p className="result-trace__context">
                  {outcome.cookingMealsUnmet > 0 && `${outcome.cookingMealsUnmet} comida(s) sin cubrir. `}
                  {outcome.cookingMealsSubstituted > 0 && `${outcome.cookingMealsSubstituted} cubierta(s) con combustible alternativo.`}
                </p>
              )}
              <h3>Potencia que pide la casa y aporte del inversor</h3>
              <p className="result-trace__intro">Compara la potencia que exigen los equipos con el aporte del sistema y los límites declarados del inversor.</p>
              <InverterPowerChart
                intervals={trace.intervals}
                ratedW={inverter.ratedW}
                surgeW={inverter.surgeW}
                surgeSeconds={inverter.surgeSeconds}
                designPeakW={designPeakW}
                designPeakAtHour={trace.totals.peakSurgeAtHour}
                startHour={EVALUATION_START_HOUR}
              />
              {(continuousOverload || surgeOverload || surgeUnverified) && (
                <details className="result-trace__warnings">
                  <summary>Ver {Number(continuousOverload) + Number(surgeOverload) + Number(surgeUnverified)} comprobaciones de potencia</summary>
                  <ul>
                    {continuousOverload && <li>La vivienda llega a pedir {fmtW(maximumInstantaneousW)} al mismo tiempo; el inversor declara {fmtW(inverter.ratedW)} continuos.</li>}
                    {surgeOverload && <li>El pico estimado es {fmtW(designPeakW)} y supera la sobrecarga declarada de {fmtW(inverter.surgeW)} durante {inverter.surgeSeconds} s.</li>}
                    {surgeUnverified && <li>La ficha no declara potencia de sobrecarga. La potencia continua por sí sola no acredita el arranque de motores o compresores.</li>}
                  </ul>
                  <p>Antes de instalar, confirma los picos reales y su duración con las placas o fichas de los equipos.</p>
                </details>
              )}
            </>
          )}

          {section === 'loads' && (
            <section className="result-peak-view" aria-labelledby="instant-peaks-heading">
              <div className="result-section-heading">
                <h3 id="instant-peaks-heading">Picos que debe soportar el inversor</h3>
                <p>Solo se combinan equipos que coinciden en el mismo instante.</p>
              </div>
              <dl className="result-peak-view__metrics">
                <div>
                  <dt>Funcionamiento simultáneo</dt>
                  <dd>{fmtW(maximumInstantaneousW)}</dd>
                  {peakRows[0] && <small>A las {formatHour(peakRows[0].hour)}</small>}
                </div>
                <div>
                  <dt>Con márgenes de arranque</dt>
                  <dd>{fmtW(designPeakW)}</dd>
                  {typeof trace.totals.peakSurgeAtHour === 'number' && <small>A las {formatHour(trace.totals.peakSurgeAtHour)}</small>}
                </div>
              </dl>
              <div className="result-peak-view__limits">
                <span>Inversor: {fmtW(inverter.ratedW)} continuos</span>
                <span>{inverter.surgeW > 0 ? `Sobrecarga: ${fmtW(inverter.surgeW)} durante ${inverter.surgeSeconds} s` : 'Sobrecarga no declarada en la ficha'}</span>
              </div>
              <details className="result-trace__warnings">
                <summary>Ver equipos que forman los picos</summary>
                <div className="result-peak-view__breakdown">
                  <h4>Equipos en el mayor pico simultáneo</h4>
                  {peakRows.length > 0 ? (
                    <ol className="peak-list__items">
                      {peakRows.map((peak, index) => (
                        <li className="peak-list__item" key={peak.loads.map((load) => load.id).join('|') || index}>
                          <div className="peak-list__head"><strong>{fmtW(peak.watts)}</strong><span>{formatHour(peak.hour)}</span></div>
                          <p>{peak.loads.map((load) => `${load.name} · ${fmtW(load.powerW)}`).join(' + ') || 'Cargas simultáneas'}</p>
                        </li>
                      ))}
                    </ol>
                  ) : <p className="field__hint">No se registraron cargas simultáneas en este escenario.</p>}
                  {designPeakLoads.length > 0 && <>
                    <h4>Contribución estimada al pico de arranque</h4>
                    <ol className="peak-list__items peak-list__items--surge">
                      {designPeakLoads.map((load) => (
                        <li className="peak-list__item" key={load.id}>
                          <div className="peak-list__head"><strong>{load.name}</strong><span>{fmtW(load.surgeW)} de diseño</span></div>
                          <p>{fmtW(load.runningW)} en funcionamiento + {fmtW(load.surgeExtraW)} de margen</p>
                        </li>
                      ))}
                    </ol>
                  </>}
                </div>
              </details>
              <p className="result-trace__footnote">Los márgenes de arranque son estimaciones. La corriente y duración reales deben confirmarse en las placas o fichas de los motores antes de instalar.</p>
            </section>
          )}

          {section === 'battery' && (
            <section className="result-battery-view" aria-labelledby="battery-state-heading">
              <div className="result-battery-view__summary">
                <div>
                  <span>Carga al terminar</span>
                  <strong>{Math.round(trace.totals.finalSoc * 100)} %</strong>
                </div>
                {nightKwh > 0 && (
                  <div className={outcome.nightDeficitKwh > 1e-6 ? 'is-deficit' : 'is-covered'}>
                    <span>Consumo esencial nocturno</span>
                    <strong>{outcome.nightDeficitKwh > 1e-6 ? `Faltan ${fmtKwh(outcome.nightDeficitKwh)}` : 'Cubierto'}</strong>
                    <small>{fmtKwh(nightKwh)} estimados para la noche</small>
                  </div>
                )}
              </div>
              <h3 id="battery-state-heading">Carga de la batería durante el día</h3>
              <SocChart intervals={trace.intervals} minSoc={minSoc} startHour={EVALUATION_START_HOUR} />
            </section>
          )}
        </>
      )}
    </section>
  );}
