import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { coveragePercent } from '../ui/coverageText';
import { useMemo, useState } from 'react';
import { cookingActivities } from '../domain/household/types';
import { useApp } from '../app/AppContext';
import { useEvaluation, useHouseholdComparison } from '../app/useCalculation';
import { systemVerdict } from '../app/verdict';
import { type BehaviorOutcome } from '../domain/simulator/scenarioGrid';
import { scenarioById, HIGHLIGHT_SCENARIO_IDS } from '../domain/simulator/gridScenarios';
import { buildEnergySystemConfig, socFloorByInterval, nightEssentialKwh } from '../domain/simulator/bridge';
import { simulate } from '../domain/simulator/engine';
import { householdEnergySummary } from '../domain/calculator/loads';
import { electricalDemand } from '../domain/calculator/loads';
import { TIER_INFO } from '../domain/household/tiers';
import { checkInverterCompatibility } from '../domain/calculator/inverter';
import { batteryPack } from '../domain/calculator/battery';
import { SocChart } from '../ui/charts';
import { Icon } from '../ui/icons';
import { Button, Panel, SectionTitle, Segmented, Stat, Toast, fmtKwh, fmtW } from '../ui/components';

type Behavior = 'usual' | 'flexible';

const BEHAVIOR_LABELS: Array<{ value: Behavior; label: string }> = [
  { value: 'usual', label: 'Cocino como siempre' },
  { value: 'flexible', label: 'Adelanto la cocción' },
];
const cents = (value: number) => coveragePercent(value);
const level = (coverage: number) => (coverage >= 0.95 ? 'good' : coverage >= 0.7 ? 'mid' : 'bad');
const DAY_PARTS = ['Madrugada', 'Mañana', 'Tarde', 'Noche'];

function ResultScreen({ navigate, installationId }: { navigate: (path: string) => void; installationId?: string }) {
  const { state, saveSnapshot } = useApp();
  const { evaluation, active } = useEvaluation(state, installationId);
  const [behavior, setBehavior] = useState<Behavior>('usual');
  const [focusScenarioId, setFocusScenarioId] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const household = active.household;
  const system = active.system;
  const panel = active.panel;
  const battery = active.battery;
  const inverter = active.inverter;
  const comparison = useHouseholdComparison(state, household?.id ?? '');
  const initialSoc = system && battery
    ? Math.min(1, Math.max(0.30, batteryPack(battery, system.batteryCount, system.params).minSoc))
    : 0.30;

  const intervals = useMemo(() => {
    if (!household || !system || !panel || !battery || !inverter) return null;
    const scenario = scenarioById(focusScenarioId ?? 'rt-09', system.params);
    return simulate(
      buildEnergySystemConfig({ household, system, panel, battery, inverter, gridAvailable: scenario.available }),
      {
        cooking: {
          activities: cookingActivities(household),
          mode: behavior,
          substitution: household.cooking.substitution,
          hasFuel: household.cooking.fuelKind !== null && household.cooking.fuelConfirmed,
        },
        socFloorByInterval: socFloorByInterval(household, system.params, battery, system.batteryCount, inverter),
        startHour: 8,
        startSoc: initialSoc,
      },
    );
  }, [household, system, panel, battery, inverter, focusScenarioId, behavior, initialSoc]);

  const outcome: BehaviorOutcome | null = evaluation ? evaluation.behaviors[behavior] : null;

  if (active.requestedInstallationMissing) {
    return (
      <div className="stack wizard-page">
        <Panel tone="paper">
          <SectionTitle title="Instalación no encontrada" description="El resultado solicitado no está disponible. Comprueba el enlace o selecciona una instalación guardada desde Inicio." />
          <div className="wizard-actions">
            <Button variant="quiet" onClick={() => navigate('/')}>Ir a mis instalaciones</Button>
            <Button onClick={() => navigate('/instalacion')}>Crear una instalación</Button>
          </div>
        </Panel>
      </div>
    );
  }

  // Una instalación sólo puede producir resultados si sus tres equipos
  // seleccionados siguen existiendo en el catálogo local.
  if (!household || !system || !panel || !battery || !inverter || !evaluation || !outcome) {
    return (
      <div className="stack wizard-page">
        <Panel tone="paper">
          <SectionTitle title="Todavía no hay resultados" description="Configura tu casa y elige un sistema para saber si te alcanza." />
          <div className="wizard-actions">
            <Button variant="quiet" onClick={() => navigate('/')}>Volver al inicio</Button>
            <Button icon="home" onClick={() => navigate('/hogar')}>Configurar vivienda</Button>
          </div>
        </Panel>
      </div>
    );
  }

  const nightKwh = nightEssentialKwh(household, system.params);

  const energy = householdEnergySummary(household, system.params);
  const save = () => {
    saveSnapshot({
      householdProfileId: household.id,
      systemConfigurationId: system.id,
      householdName: household.name,
      systemName: system.name,
      householdKwhPerDay: energy.dailyKwh,
      assumptions: {
        hsp: system.params.hsp,
        dod: system.params.dod,
        minSoc: system.params.minSoc,
        inverterEfficiency: system.params.inverterEfficiency,
        chargerEfficiency: system.params.chargerEfficiency,
        gridImportLimitW: system.params.gridMaxPowerW,
      },
      metrics: {
        coverageMedian: outcome.coverageMedian,
        coverageWorst: outcome.coverageWorst,
        coverageBest: outcome.coverageBest,
        unservedKwhWorst: outcome.unservedKwhWorst,
        gridKwhMedian: outcome.gridKwhMedian,
        pvKwhMedian: outcome.pvKwhMedian,
        blackoutCoverage: outcome.blackout.coverage,
        blackoutUnservedKwh: outcome.blackout.unservedKwh,
        cookingMealsUnmetWorst: outcome.cookingMealsUnmetWorst,
        nightDeficitKwhWorst: outcome.nightDeficitKwhWorst,
        minSocWorst: Math.min(...outcome.scenarios.map((s) => s.minSoc), 1),
      },
    });
    setToast('Resultado guardado. Quedará como foto aunque cambies los datos después.');
  };

  const comparisons = comparison.map((row) => ({
    inst: row.system,
    outcome: row.evaluation.behaviors[behavior],
    panels: row.system.panelCount,
    panelW: state.panels.find((p) => p.id === row.system.panelId)?.powerW ?? 0,
    kwh: (state.batteries.find((b) => b.id === row.system.batteryId)?.nominalKwh ?? 0) * row.system.batteryCount,
  }));

  const technicalCheck = checkInverterCompatibility({
    inverter, battery, panel, panelCount: system.panelCount, batteryCount: system.batteryCount,
    ...electricalDemand(household, system.params),
    voltage: household.voltage, params: system.params,
  });
  const technicalIncompatibility = technicalCheck.status === 'incompatible';

  const verdict = systemVerdict(outcome, technicalCheck.status);

  const selectedId = focusScenarioId ?? 'rt-09';
  const selected = outcome.scenarios.find((s) => s.scenarioId === selectedId) ?? outcome.scenarios[0];
  const why = HIGHLIGHT_SCENARIO_IDS.find((h) => h.id === selected.scenarioId)?.why;
  const fuelName = household.cooking.fuelKind === 'charcoal' ? 'carbón' : household.cooking.fuelKind === 'gas' ? 'gas' : 'otro combustible';
  const meals = selected.cookingMealsUnmet > 0
    ? `${selected.cookingMealsUnmet} sin cocinar`
    : selected.cookingMealsSubstituted > 0
      ? `${selected.cookingMealsSubstituted} con ${fuelName}`
      : 'Todas eléctricas';

  return (
    <div className="stack wizard-page result-screen">
      <section className={`verdict verdict--${verdict.tone}`}>
        <span className="eyebrow verdict__label">03 / Evaluación del sistema</span>
        <p className="verdict__context">{household.name}, {system.name.toLowerCase()}</p>
        <h1>{verdict.title}</h1>
        <p>{verdict.text}</p>
        <p className="verdict__kit">
          {system.panelCount} × {panel.powerW} W de paneles, {system.batteryCount} × {battery.nominalKwh} kWh de batería e inversor de {fmtW(inverter.ratedW)}.
        </p>
      </section>

      <section className="result-overview" aria-label="Indicadores de la evaluación">
        <Stat label="Cobertura típica" value={outcome.balanceValid ? cents(outcome.coverageMedian) : 'No válida'} sub="24 horarios con retorno de red" />
        <Stat label="Demanda diaria estimada" value={fmtKwh(energy.dailyKwh)} tone="demand" />
        <Stat label="Energía no suministrada" value={outcome.balanceValid ? fmtKwh(outcome.unservedKwhWorst) : 'No válida'} tone="demand" sub="Peor horario con retorno de red" />
        <Stat label="Batería mínima" value={outcome.balanceValid ? `${Math.round(Math.min(...outcome.scenarios.map((scenario) => scenario.minSoc)) * 100)} %` : 'No válida'} tone="storage" sub="Estado de carga en el peor caso" />
      </section>

      {system.recommendationTier && system.recommendationTier !== 'blackout' && (
        <p className="field__hint">
          Calculado sólo con «{TIER_INFO[system.recommendationTier].label.toLowerCase()}»: {household.appliances.map((a) => a.name).join(', ')}.
        </p>
      )}

      <section className="block" aria-labelledby="segun-hora">
        <h2 id="segun-hora">¿Y según a qué hora venga la corriente?</h2>
        <p className="field__hint">Cada casilla supone 3 horas de corriente al día que empiezan a esa hora. El número es lo que queda cubierto.</p>
        <Segmented value={behavior} options={BEHAVIOR_LABELS} label="Comportamiento de cocina" onChange={setBehavior} />
        <div className="day-grid">
          {DAY_PARTS.map((part, row) => (
            <div className="day-grid__row" key={part}>
              <span className="day-grid__part">{part}</span>
              {outcome.scenarios.slice(row * 6, row * 6 + 6).map((item) => (
                <button
                  type="button"
                  key={item.scenarioId}
                  className={`hour is-${level(item.coverage)}`}
                  aria-pressed={item.scenarioId === selected.scenarioId}
                  aria-label={`Corriente de ${item.label}: cobertura ${cents(item.coverage)}`}
                  onClick={() => setFocusScenarioId(item.scenarioId)}
                >
                  <small>{item.label.slice(0, 2)} h</small>
                  <strong>{cents(item.coverage).replace(' %', '')}</strong>
                </button>
              ))}
            </div>
          ))}
        </div>
        <p className="day-legend">
          <span className="is-good">95 % o más</span>
          <span className="is-mid">70 a 94 %</span>
          <span className="is-bad">Menos de 70 %</span>
        </p>

        <div className="hour-detail" aria-live="polite">
          <h3>Corriente de {selected.label}</h3>
          {why && <p className="field__hint">{why}</p>}
          <dl className="figures">
            <div><dt>Cubierto</dt><dd>{cents(selected.coverage)}</dd></div>
            <div><dt>Te faltaría</dt><dd>{fmtKwh(selected.unservedKwh)}</dd></div>
            <div><dt>Tomado de la red</dt><dd>{fmtKwh(selected.gridKwh)}</dd></div>
          </dl>
          <p className="field__hint">Comidas: {meals}.</p>
          {intervals && (
            <>
              <h4>Carga de la batería durante el día</h4>
              <SocChart intervals={intervals.intervals} minSoc={system.params.minSoc + (household.night.essentialIds.length ? 0.01 : 0)} startHour={8} />
              <p className="field__hint">Termina con {Math.round(intervals.totals.finalSoc * 100)} % de carga.</p>
            </>
          )}
        </div>
      </section>

      <section className="block" aria-labelledby="apagon">
        <h2 id="apagon">Si no viene la corriente en todo el día</h2>
        <p className="field__hint">Sólo cuentan los paneles y la batería.</p>
        <dl className="figures">
          <div><dt>Cubierto</dt><dd>{cents(outcome.blackout.coverage)}</dd></div>
          <div><dt>Te faltaría</dt><dd>{fmtKwh(outcome.blackout.unservedKwh)}</dd></div>
          <div><dt>Comidas sin cocinar</dt><dd>{outcome.blackout.cookingMealsUnmet}</dd></div>
        </dl>
        <p className="field__hint">Aprovechado del sol: {fmtKwh(outcome.blackout.pvUsedKwh)}. Sacado de la batería: {fmtKwh(outcome.blackout.batteryDischargeKwh)}.</p>
      </section>

      <section className="block" aria-labelledby="la-noche">
        <h2 id="la-noche">La noche</h2>
        <p>
          {nightKwh <= 0
            ? 'No marcaste equipos para la noche, así que no se reserva energía.'
            : outcome.nightDeficitKwhWorst > 0
              ? `Necesitas ${fmtKwh(nightKwh)} y en el peor caso te faltan ${fmtKwh(outcome.nightDeficitKwhWorst)}.`
              : `Los ${fmtKwh(nightKwh)} que necesitas de noche quedan cubiertos.`}
        </p>
      </section>

      {technicalCheck.status !== 'verified' && (
        <section className={`check check--${technicalIncompatibility ? 'bad' : 'warn'}`}>
          <h2><Icon name="warning" size={20} />{technicalIncompatibility ? 'Problemas eléctricos' : 'Datos por confirmar'}</h2>
          <ul>
            {technicalCheck.diagnostics.filter((diagnostic) => diagnostic.level !== 'info' || !['INV_SURGE_OK', 'MPPT_OK'].includes(diagnostic.code)).map((diagnostic) => (
              <li key={diagnostic.code}>{diagnostic.message}</li>
            ))}
          </ul>
          <Button variant="dark" icon="phone" onClick={() => navigate('/contacto')}>Consultar al instalador</Button>
        </section>
      )}

      <section className="block" aria-labelledby="siguiente">
        <h2 id="siguiente">¿Qué quieres hacer?</h2>
        <div className="menu-list">
          <button type="button" onClick={() => navigate(`/instalacion?hogar=${household.id}`)}><Icon name="plus" size={20} />Probar otro sistema y compararlo</button>
          <button type="button" onClick={() => navigate(`/instalacion?id=${system.id}`)}><Icon name="settings" size={20} />Cambiar los equipos de este sistema</button>
          <button type="button" onClick={() => navigate(`/hogar?id=${household.id}`)}><Icon name="house" size={20} />Cambiar mi casa</button>
          <button type="button" onClick={() => navigate(`/simulacion?id=${system.id}`)}><Icon name="play" size={20} />Ver el día animado</button>
          <button type="button" onClick={save}><Icon name="doc" size={20} />Guardar este resultado</button>
        </div>
      </section>

      {comparisons.length > 1 && (
        <section className="block" aria-labelledby="comparar">
          <h2 id="comparar">Comparado con tus otros sistemas</h2>
          <ul className="compare-list">
            {comparisons.map((row) => (
              <li key={row.inst.id} className={row.inst.id === system.id ? 'is-current' : ''}>
                <div className="compare-list__name">
                  <strong>{row.inst.name}</strong>
                  <small>{row.panels} × {row.panelW} W · {row.kwh} kWh</small>
                </div>
                <span className={`pill is-${level(row.outcome!.coverageWorst)}`}><small>Peor hora</small>{cents(row.outcome!.coverageWorst)}</span>
                <span className={`pill is-${level(row.outcome!.blackout.coverage)}`}><small>Sin red</small>{cents(row.outcome!.blackout.coverage)}</span>
                {row.inst.id === system.id
                  ? <span className="tag">Este</span>
                  : <button type="button" className="linkish" onClick={() => navigate(`/resultado?id=${row.inst.id}`)}>Abrir</button>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="more-info">
        <summary>Cómo se calculó</summary>
        <p>La prueba comienza a las 08:00 con la batería al {Math.round(outcome.initialSoc * 100)} % y termina a las 08:00 del día siguiente. Cobertura típica: {cents(outcome.coverageMedian)}. Peor escenario: {cents(outcome.coverageWorst)}. Energía no suministrada en el peor caso: {fmtKwh(outcome.unservedKwhWorst)}.</p>
        <p>«Le sirve» significa que cubre la demanda, repone la carga inicial en los 24 horarios y no presenta incompatibilidades conocidas con los datos declarados. El apagón de 24 horas se muestra aparte como prueba de estrés.</p>
        <p>Es una estimación, no sustituye la comprobación de tensiones, corrientes y protecciones por un instalador.</p>
      </details>

      <Toast message={toast} tone="info" />
    </div>
  );
}

export function Result(props: Parameters<typeof ResultScreen>[0]) {
  return <EquipmentBoundary><ResultScreen {...props} /></EquipmentBoundary>;
}
