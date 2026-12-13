import { BatteryDischargeSummary } from '../ui/BatteryDischargeSummary';
import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { coveragePercent } from '../ui/coverageText';
import { useState } from 'react';
import { useApp } from '../app/AppContext';
import { useEvaluation, useHouseholdComparison } from '../app/useCalculation';
import { systemVerdict } from '../app/verdict';
import { worstReturnScenario, type CookingMode, type BehaviorOutcome } from '../domain/simulator/scenarioGrid';
import { GRID_RETURN_WINDOW_HOURS } from '../domain/simulator/gridScenarios';
import { nightEssentialKwh } from '../domain/simulator/bridge';
import { householdEnergySummary } from '../domain/calculator/loads';
import { electricalDemand } from '../domain/calculator/loads';
import { TIER_INFO } from '../domain/household/tiers';
import { cookingActivities } from '../domain/household/types';
import { applianceVoltageRequirements, checkInverterCompatibility } from '../domain/calculator/inverter';
import { ResultScenario } from './ResultScenario';
import { Icon } from '../ui/icons';
import { Button, Note, Panel, SectionTitle, Segmented, Toast, fmtKwh, fmtW } from '../ui/components';

type View = 'worst' | 'schedule' | 'blackout';
const VIEW_OPTIONS: Array<{ value: View; label: string }> = [
  { value: 'worst', label: 'Peor caso con red' },
  { value: 'schedule', label: 'Elegir horario de red' },
  { value: 'blackout', label: 'Apagón de 24 h' },
];

const BEHAVIOR_LABELS: Array<{ value: CookingMode; label: string }> = [
  { value: 'usual', label: 'Cocino como siempre' },
  { value: 'flexible', label: 'Adelanto la cocción' },
];
const cents = (value: number) => coveragePercent(value);
const level = (coverage: number) => (coverage >= 0.95 ? 'good' : coverage >= 0.7 ? 'mid' : 'bad');
const GRID_HOURS = Array.from({ length: 24 }, (_, index) => index + 1);

function ResultScreen({ navigate, installationId }: { navigate: (path: string) => void; installationId?: string }) {
  const { state, saveSnapshot } = useApp();
  const [gridHours, setGridHours] = useState(GRID_RETURN_WINDOW_HOURS);
  const [view, setView] = useState<View>('worst');
  const [scenarioId, setScenarioId] = useState('rt-14');
  const [behavior, setBehavior] = useState<CookingMode>('usual');
  const { evaluation, active } = useEvaluation(state, installationId, gridHours);
  const [toast, setToast] = useState('');
  const [resultStep, setResultStep] = useState<1 | 2 | 3 | 4>(1);

  const household = active.household;
  const system = active.system;
  const panel = active.panel;
  const battery = active.battery;
  const inverter = active.inverter;
  const fullHousehold = system
    ? state.households.find((candidate) => candidate.id === system.householdProfileId) ?? household
    : household;
  const comparison = useHouseholdComparison(state, household?.id ?? '', gridHours);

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
  const excludedAppliances = fullHousehold?.appliances
    .filter((appliance) => !household.appliances.some((included) => included.id === appliance.id))
    .map(({ name }) => name) ?? [];
  const meals = cookingActivities(household);
  const mealsMandatory = meals.length > 0 &&
    (!household.cooking.hasAlternativeFuel || household.cooking.substitution === 'never');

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
        gridWindowHours: gridHours,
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
    ...applianceVoltageRequirements(household.appliances), params: system.params,
  });
  const technicalIncompatibility = technicalCheck.status === 'incompatible';

  const verdict = systemVerdict(outcome, technicalCheck.status);

  const isBlackout = view === 'blackout';
  const selected = isBlackout
    ? outcome.blackout
    : view === 'schedule'
      ? outcome.scenarios.find((candidate) => candidate.scenarioId === scenarioId) ?? worstReturnScenario(outcome.scenarios)
      : worstReturnScenario(outcome.scenarios);
  const scenario = isBlackout
    ? evaluation.blackoutScenario
    : evaluation.scenarios.find(({ id }) => id === selected?.scenarioId);

  return (
    <div className="stack wizard-page result-screen result-flow">
      <header className="result-flow__progress">
        <div className="result-flow__meta"><span className="eyebrow">RESULTADO DEL SISTEMA</span><strong>{resultStep} de 4</strong></div>
        <div className="result-flow__track" role="progressbar" aria-valuemin={1} aria-valuemax={4} aria-valuenow={resultStep}>
          {[1, 2, 3, 4].map((step) => <span key={step} className={step <= resultStep ? 'is-complete' : ''} />)}
        </div>
        <nav className="result-flow__steps" aria-label="Secciones del resultado">
          {(['Resumen', 'Potencia', 'Batería', 'Consumos'] as const).map((label, index) => (
            <button type="button" key={label} className={resultStep === index + 1 ? 'is-active' : ''} aria-current={resultStep === index + 1 ? 'step' : undefined} onClick={() => setResultStep((index + 1) as 1 | 2 | 3 | 4)}>
              <span>{index + 1}</span>{label}
            </button>
          ))}
        </nav>
      </header>
      {resultStep === 1 && <>
      <section className={`verdict verdict--${verdict.tone}`}>
        <span className="eyebrow verdict__label">03 / Evaluación del sistema</span>
        <p className="verdict__context">{household.name}, {system.name.toLowerCase()}</p>
        <h1>{verdict.title}</h1>
        <p><strong>Evaluación con {gridHours} h de corriente al día.</strong> {verdict.text}</p>
        <p className="verdict__kit">
          {system.panelCount} × {panel.powerW} W de paneles, {system.batteryCount} × {battery.nominalKwh} kWh de batería e inversor de {fmtW(inverter.ratedW)}.
        </p>
        <BatteryDischargeSummary battery={battery} count={system.batteryCount} inverter={inverter} />
        <dl className="figures result-flow__summary-metrics">
          <div><dt>Cobertura en el peor caso</dt><dd>{coveragePercent(outcome.coverageWorst)}</dd></div>
          <div><dt>Energía no suministrada</dt><dd>{fmtKwh(outcome.unservedKwhWorst)}</dd></div>
          <div><dt>Uso medio de la red</dt><dd>{fmtKwh(outcome.gridKwhMedian)}</dd></div>
        </dl>
      </section>

      {system.recommendationTier && (
        <Note level="info" title={`Alcance evaluado: ${TIER_INFO[system.recommendationTier].label}`}>
          <p>Electrodomésticos incluidos: {household.appliances.map((appliance) => appliance.name).join(', ') || 'ninguno'}.</p>
          {excludedAppliances.length > 0 && (
            <p>No incluye estos equipos opcionales: {excludedAppliances.join(', ')}. Por tanto, la cobertura indicada no certifica esos consumos.</p>
          )}
          {mealsMandatory && <p>Como no hay sustitución de cocina, todas las comidas programadas se consideran obligatorias y están incluidas en esta evaluación.</p>}
          {system.recommendationTier === 'blackout' && <p>Este nivel incluye todos los equipos registrados; además se comprueba por separado un apagón de 24 horas.</p>}
        </Note>
      )}

      <section className="block" aria-labelledby="simulated-conditions">
        <h2 id="simulated-conditions">Condiciones de la simulación</h2>
        <Segmented value={view} options={VIEW_OPTIONS} label="Escenario a mostrar" onChange={setView} />
        {!isBlackout && (
          <label className="field">
            <span>Horas de corriente al día</span>
            <select value={gridHours} onChange={(event) => {
              setGridHours(Number(event.target.value));
              setScenarioId('rt-14');
            }}>
              {GRID_HOURS.map((hours) => <option key={hours} value={hours}>{hours} {hours === 1 ? 'hora' : 'horas'}</option>)}
            </select>
            <small className="field__hint">Una sola ventana continua de corriente al día.</small>
          </label>
        )}
        {view === 'schedule' && (
          <label className="field">
            <span>¿En qué horario vuelve la corriente?</span>
            <select value={scenarioId} onChange={(event) => setScenarioId(event.target.value)}>
              {evaluation.scenarios.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
            <small className="field__hint">Puedes inspeccionar la carga de la batería y la potencia del inversor para cada uno de los 24 horarios posibles.</small>
          </label>
        )}
        <Segmented value={behavior} options={BEHAVIOR_LABELS} label="Comportamiento de cocina" onChange={setBehavior} />
      </section>

      </>}

      {resultStep > 1 && selected && scenario && (
        <ResultScenario input={{ household, system, panel, battery, inverter }} outcome={selected}
          scenario={scenario} behavior={behavior} blackout={isBlackout} initialSoc={outcome.initialSoc} nightKwh={nightKwh}
          section={resultStep === 2 ? 'power' : resultStep === 3 ? 'battery' : 'loads'} />
      )}

      {resultStep === 1 && technicalCheck.status !== 'verified' && (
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

      {resultStep === 4 && <>
      <section className="block" aria-labelledby="siguiente">
        <h2 id="siguiente">¿Qué quieres hacer?</h2>
        <div className="menu-list">
          <button type="button" onClick={() => navigate(`/instalacion?hogar=${household.id}`)}><Icon name="plus" size={20} />Probar otro sistema y compararlo</button>
          <button type="button" onClick={() => navigate(`/instalacion?id=${system.id}`)}><Icon name="settings" size={20} />Cambiar los equipos de este sistema</button>
          <button type="button" onClick={() => navigate(`/hogar?id=${household.id}`)}><Icon name="house" size={20} />Cambiar mi casa</button>
          <button type="button" onClick={() => navigate(`/simulacion?id=${system.id}&escenario=${scenario?.id ?? ''}&red=${gridHours}&cocina=${behavior}`)}><Icon name="play" size={20} />Abrir simulación animada</button>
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
                <span className={`pill is-${level(row.outcome!.coverageWorst)}`}><small>Peor caso</small>{cents(row.outcome!.coverageWorst)}</span>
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
        <p>Para una ventana de menos de 24 horas se ensayan 24 inicios, uno por hora. Se elige el de menor cobertura; si empatan, se priorizan el déficit de energía, las comidas sin cubrir y la menor carga de batería.</p>
        <p>El diagnóstico del sistema comprueba también si la batería recupera la carga inicial en todos los horarios con red. El apagón de 24 horas es una prueba de estrés separada.</p>
      </details>

      </>}

      <div className="result-flow__footer">
        <Button variant="outline" disabled={resultStep === 1} onClick={() => setResultStep((step) => (step - 1) as 1 | 2 | 3 | 4)}>Anterior</Button>
        {resultStep < 4
          ? <Button onClick={() => setResultStep((step) => (step + 1) as 1 | 2 | 3 | 4)}>Continuar <Icon name="chevron" size={16} /></Button>
          : <Button onClick={() => navigate('/contacto')}>Contactar al instalador</Button>}
      </div>
      <Toast message={toast} tone="info" />
    </div>
  );
}

export function Result(props: Parameters<typeof ResultScreen>[0]) {
  return <EquipmentBoundary><ResultScreen {...props} /></EquipmentBoundary>;
}
