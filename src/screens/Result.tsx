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

type ResultAnalysisSection = 'power' | 'battery' | 'loads';

const ANALYSIS_OPTIONS = [
  {
    id: 'power',
    title: 'Potencia y demanda',
    description: 'Cuándo coinciden los equipos y cuánto exige la casa al inversor.',
    icon: 'inverter',
  },
  {
    id: 'battery',
    title: 'Carga de la batería',
    description: 'Cómo sube y baja la reserva durante el día.',
    icon: 'battery',
  },
  {
    id: 'loads',
    title: 'Picos y arranques',
    description: 'Qué equipos forman los picos de funcionamiento y de arranque.',
    icon: 'bolt',
  },
] as const;

function ResultScreen({ navigate, installationId }: { navigate: (path: string) => void; installationId?: string }) {
  const { state, saveSnapshot } = useApp();
  const [gridHours, setGridHours] = useState(GRID_RETURN_WINDOW_HOURS);
  const [view, setView] = useState<View>('worst');
  const [scenarioId, setScenarioId] = useState('rt-14');
  const [behavior, setBehavior] = useState<CookingMode>('usual');
  const { evaluation, active } = useEvaluation(state, installationId, gridHours);
  const [toast, setToast] = useState('');
  const [analysisSection, setAnalysisSection] = useState<ResultAnalysisSection | null>(null);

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
  const technicalReserveWarning = technicalCheck.diagnostics.some(({ level }) => level === 'warning');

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
      <section className={`verdict verdict--${verdict.tone} result-overview`} aria-labelledby="result-verdict-title">
        <div className="result-overview__heading">
          <span className="eyebrow verdict__label">RESULTADO DEL SISTEMA</span>
          <p className="verdict__context">{household.name} · {system.name}</p>
          <h1 id="result-verdict-title">{verdict.title}</h1>
          <p><strong>Evaluación con {gridHours} h de corriente al día.</strong> {verdict.text}</p>
        </div>

        <div className="result-overview__kit">
          <span className="result-overview__kit-label">Sistema evaluado</span>
          <strong>{system.panelCount} × {panel.powerW} W de paneles</strong>
          <span>{system.batteryCount} × {battery.nominalKwh} kWh de batería · inversor de {fmtW(inverter.ratedW)}</span>
        </div>

        <dl className="figures result-flow__summary-metrics">
          <div>
            <dt>Cobertura en el peor caso</dt>
            <dd>{coveragePercent(outcome.coverageWorst)}</dd>
          </div>
          <div>
            <dt>Energía no suministrada</dt>
            <dd>{fmtKwh(outcome.unservedKwhWorst)}</dd>
          </div>
          <div>
            <dt>Uso medio de la red</dt>
            <dd>{fmtKwh(outcome.gridKwhMedian)}</dd>
          </div>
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

      {(technicalCheck.status !== 'verified' || technicalReserveWarning) && (
        <section className={`check check--${technicalIncompatibility ? 'bad' : 'warn'} result-technical-warning`} aria-live="polite">
          <h2><Icon name="warning" size={20} />{technicalIncompatibility ? 'Problemas eléctricos' : technicalCheck.status === 'verified' && technicalReserveWarning ? 'Reserva de diseño' : 'Datos por confirmar'}</h2>
          <ul>
            {technicalCheck.diagnostics.filter((diagnostic) => diagnostic.level !== 'info' || !['INV_SURGE_OK', 'MPPT_OK'].includes(diagnostic.code)).map((diagnostic) => (
              <li key={diagnostic.code}>{diagnostic.message}</li>
            ))}
          </ul>
          <Button variant="dark" icon="phone" onClick={() => navigate('/contacto')}>Consultar al instalador</Button>
        </section>
      )}

      <section className="block result-scenario-controls" aria-labelledby="simulated-conditions">
        <div className="result-section-heading">
          <span className="eyebrow">EXPLORA EL COMPORTAMIENTO</span>
          <h2 id="simulated-conditions">Condiciones de la simulación</h2>
          <p>El resumen compara los horarios de retorno de la red. Aquí puedes revisar un horario concreto o el apagón de 24 horas.</p>
        </div>

        <div className="result-scenario-controls__group">
          <span className="field__label">Escenario a mostrar</span>
          <Segmented value={view} options={VIEW_OPTIONS} label="Escenario a mostrar" onChange={(next) => {
            setView(next);
            setAnalysisSection(null);
          }} />
        </div>

        {!isBlackout && (
          <label className="field">
            <span>Horas de corriente al día</span>
            <select value={gridHours} onChange={(event) => {
              setGridHours(Number(event.target.value));
              setScenarioId('rt-14');
              setAnalysisSection(null);
            }}>
              {GRID_HOURS.map((hours) => <option key={hours} value={hours}>{hours} {hours === 1 ? 'hora' : 'horas'}</option>)}
            </select>
            <small className="field__hint">Se supone una sola ventana continua de corriente al día.</small>
          </label>
        )}

        {view === 'schedule' && (
          <label className="field">
            <span>¿En qué horario vuelve la corriente?</span>
            <select value={scenarioId} onChange={(event) => {
              setScenarioId(event.target.value);
              setAnalysisSection(null);
            }}>
              {evaluation.scenarios.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
            <small className="field__hint">Puedes inspeccionar cualquiera de los 24 horarios representativos.</small>
          </label>
        )}

        <div className="result-scenario-controls__group">
          <span className="field__label">Comportamiento de cocina</span>
          <Segmented value={behavior} options={BEHAVIOR_LABELS} label="Comportamiento de cocina" onChange={(next) => {
            setBehavior(next);
            setAnalysisSection(null);
          }} />
        </div>
      </section>

      <section className="block result-analysis" aria-labelledby="result-analysis-title">
        <div className="result-section-heading">
          <span className="eyebrow">ANÁLISIS DETALLADO</span>
          <h2 id="result-analysis-title">¿Qué quieres entender?</h2>
          <p>Abre solo el apartado que te interese. No necesitas interpretar todas las gráficas a la vez.</p>
        </div>

        <div className="result-analysis__options">
          {ANALYSIS_OPTIONS.map((option) => {
            const expanded = analysisSection === option.id;
            return (
              <button
                type="button"
                key={option.id}
                className={`result-analysis__option${expanded ? ' is-expanded' : ''}`}
                aria-expanded={expanded}
                aria-controls="result-analysis-panel"
                onClick={() => setAnalysisSection((current) => current === option.id ? null : option.id)}
              >
                <span className="result-analysis__icon"><Icon name={option.icon} size={20} /></span>
                <span className="result-analysis__copy">
                  <strong>{option.title}</strong>
                  <small>{option.description}</small>
                </span>
                <Icon name="chevron" size={18} className="result-analysis__chevron" />
              </button>
            );
          })}
        </div>

        {analysisSection && selected && scenario && (
          <div id="result-analysis-panel" className="result-analysis__panel">
            <ResultScenario
              input={{ household, system, panel, battery, inverter }}
              outcome={selected}
              scenario={scenario}
              behavior={behavior}
              blackout={isBlackout}
              initialSoc={outcome.initialSoc}
              nightKwh={nightKwh}
              section={analysisSection}
            />
          </div>
        )}
      </section>

      <details className="result-technical-details">
        <summary>Datos técnicos y límites del sistema</summary>
        <div className="result-technical-details__body">
          <BatteryDischargeSummary battery={battery} count={system.batteryCount} inverter={inverter} />
          <p>La verificación eléctrica revisa tensiones, potencia continua, límites de descarga del banco y datos de sobrecarga declarados. Una estimación energética favorable no sustituye la comprobación de placas, protecciones, cableado y conexiones antes de instalar.</p>
        </div>
      </details>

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

      <details className="more-info result-method">
        <summary>Cómo se calculó este resultado</summary>
        <p>Para una ventana de menos de 24 horas se ensayan 24 inicios, uno por hora. Se identifica el escenario con menor cobertura; si empatan, se priorizan el déficit de energía, las comidas sin cubrir y la menor carga de batería.</p>
        <p>El diagnóstico también comprueba si la batería recupera la carga inicial en todos los horarios con red. El apagón de 24 horas se evalúa por separado.</p>
      </details>

      <section className="block result-next-actions" aria-labelledby="result-next-title">
        <div className="result-section-heading">
          <span className="eyebrow">SIGUIENTE PASO</span>
          <h2 id="result-next-title">¿Qué quieres hacer ahora?</h2>
        </div>
        <div className="result-next-actions__primary">
          <Button full icon="play" onClick={() => navigate(`/simulacion?id=${system.id}&escenario=${scenario?.id ?? ''}&red=${gridHours}&cocina=${behavior}`)}>
            Abrir simulación animada
          </Button>
          <Button full variant="outline" icon="phone" onClick={() => navigate('/contacto')}>Contactar al instalador</Button>
        </div>
        <details className="result-more-actions">
          <summary>Modificar, comparar o guardar</summary>
          <div className="menu-list">
            <button type="button" onClick={() => navigate(`/instalacion?hogar=${household.id}`)}><Icon name="plus" size={20} />Probar otro sistema y compararlo</button>
            <button type="button" onClick={() => navigate(`/instalacion?id=${system.id}`)}><Icon name="settings" size={20} />Cambiar los equipos de este sistema</button>
            <button type="button" onClick={() => navigate(`/hogar?id=${household.id}`)}><Icon name="house" size={20} />Cambiar mi casa</button>
            <button type="button" onClick={save}><Icon name="doc" size={20} />Guardar este resultado</button>
          </div>
        </details>
      </section>

      <Toast message={toast} tone="info" />
    </div>
  );
}

export function Result(props: Parameters<typeof ResultScreen>[0]) {
  return <EquipmentBoundary><ResultScreen {...props} /></EquipmentBoundary>;
}
