import { BatteryDischargeSummary } from '../ui/BatteryDischargeSummary';
import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { coveragePercent } from '../ui/coverageText';
import { useState } from 'react';
import { useApp } from '../app/AppContext';
import { resolveInstallation, useEvaluation, useHouseholdComparison } from '../app/useCalculation';
import { systemVerdict } from '../app/verdict';
import { hasUnservedEnergy, worstReturnScenario, type CookingMode, type BehaviorOutcome } from '../domain/simulator/scenarioGrid';
import { GRID_RETURN_WINDOW_HOURS } from '../domain/simulator/gridScenarios';
import { nightEssentialKwh } from '../domain/simulator/bridge';
import { householdEnergySummary } from '../domain/calculator/loads';
import { electricalDemand } from '../domain/calculator/loads';
import { TIER_INFO } from '../domain/household/tiers';
import { cookingActivities } from '../domain/household/types';
import { applianceVoltageRequirements, checkInverterCompatibility } from '../domain/calculator/inverter';
import { compatibilityParameter, findElectricalAlternatives } from '../domain/calculator/compatibilityAlternatives';
import { ResultScenario } from './ResultScenario';
import { Icon } from '../ui/icons';
import { Button, Panel, SectionTitle, Segmented, Toast, fmtKwh, fmtW } from '../ui/components';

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

function ResultScreen({ navigate, installationId, analysisSection }: { navigate: (path: string) => void; installationId?: string; analysisSection?: ResultAnalysisSection }) {
  const { state, saveSnapshot, patch } = useApp();
  const [gridHours, setGridHours] = useState(GRID_RETURN_WINDOW_HOURS);
  const [view, setView] = useState<View>('worst');
  const [scenarioId, setScenarioId] = useState('rt-14');
  const [behavior, setBehavior] = useState<CookingMode>('usual');
  const [toast, setToast] = useState('');

  // Check known electrical limits BEFORE running the 24 scenarios. A hard
  // incompatibility blocks both energy simulation and household comparisons.
  const active = resolveInstallation(state, installationId);
  const household = active.household;
  const system = active.system;
  const panel = active.panel;
  const battery = active.battery;
  const inverter = active.inverter;
  const technicalCheck = household && system && panel && battery && inverter && !active.needsDesign
    ? checkInverterCompatibility({
      inverter, battery, panel, panelCount: system.panelCount, batteryCount: system.batteryCount,
      ...electricalDemand(household, system.params),
      ...applianceVoltageRequirements(household.appliances), params: system.params,
    })
    : null;
  const technicalIncompatibility = technicalCheck?.status === 'incompatible';
  const { evaluation } = useEvaluation(state, installationId, gridHours, !technicalIncompatibility);
  const comparison = useHouseholdComparison(state, household?.id ?? '', gridHours, !technicalIncompatibility);
  const outcome: BehaviorOutcome | null = evaluation ? evaluation.behaviors[behavior] : null;
  const fullHousehold = system
    ? state.households.find((candidate) => candidate.id === system.householdProfileId) ?? household
    : household;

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

  // A hard electrical incompatibility is a stop state: do not show or run
  // energy scenarios until the user chooses a compatible hardware combination.
  if (household && system && panel && battery && inverter && technicalCheck?.status === 'incompatible') {
    const errors = technicalCheck.diagnostics.filter((diagnostic) => diagnostic.level === 'error');
    const alternatives = findElectricalAlternatives({
      household, system, panel, battery, inverter,
      panels: state.panels,
      batteries: state.batteries,
      inverters: state.inverters,
      params: system.params,
    });
    const applyAlternative = (alternative: typeof alternatives[number]) => {
      patch((current) => ({
        installations: current.installations.map((installation) => installation.id === system.id
          ? { ...installation, ...alternative.changes, updatedAt: new Date().toISOString() }
          : installation),
      }));
      setAnalysisSection(null);
      navigate(`/resultado?id=${encodeURIComponent(system.id)}`);
    };
    return (
      <div className="stack wizard-page result-screen result-blocked">
        <section className="result-blocked__hero" aria-labelledby="result-blocked-title">
          <span className="eyebrow">COMPATIBILIDAD ELÉCTRICA</span>
          <h1 id="result-blocked-title">Esta combinación de equipos no es compatible</h1>
          <p>Detuvimos la simulación porque hay límites eléctricos que no se cumplen. Corrige los equipos indicados antes de evaluar el rendimiento energético.</p>
          <div className="result-blocked__kit">
            <strong>{system.panelCount} × {panel.brand} {panel.model}</strong>
            <span>{system.batteryCount} × {battery.brand} {battery.model}</span>
            <span>{inverter.brand} {inverter.model}</span>
          </div>
        </section>

        <section className="result-blocked__issues" aria-labelledby="result-blocked-issues">
          <div className="result-section-heading">
            <span className="eyebrow">QUÉ NO CUMPLE</span>
            <h2 id="result-blocked-issues">{errors.length} {errors.length === 1 ? 'incompatibilidad' : 'incompatibilidades'} detectadas</h2>
          </div>
          {errors.map((diagnostic, index) => {
            const detail = compatibilityParameter(diagnostic.code);
            return (
              <article className="result-blocked__issue" key={`${diagnostic.code}-${index}`}>
                <div className="result-blocked__issue-tags">
                  <span>{detail.equipment}</span>
                  <span>Parámetro: {detail.parameter}</span>
                </div>
                <p>{diagnostic.message}</p>
              </article>
            );
          })}
        </section>

        <section className="result-blocked__alternatives" aria-labelledby="result-blocked-alternatives">
          <div className="result-section-heading">
            <span className="eyebrow">CÓMO CORREGIRLO</span>
            <h2 id="result-blocked-alternatives">Opciones que pasan la comprobación eléctrica</h2>
            <p>Son cambios de un equipo o de la cantidad de paneles, manteniendo los demás componentes. No se ha simulado todavía su cobertura energética.</p>
          </div>
          {alternatives.length > 0 ? (
            <div className="result-blocked__options">
              {alternatives.map((alternative) => (
                <article className="result-blocked__option" key={alternative.key}>
                  <div className="result-blocked__option-heading">
                    <strong>{alternative.title}</strong>
                    {alternative.provisional && <span className="result-blocked__provisional">Incluye ficha provisional</span>}
                  </div>
                  <p>{alternative.detail}</p>
                  {alternative.provisional && <small>Esta opción pasa con los valores guardados, pero al menos una ficha está marcada como provisional. Confirma sus datos antes de instalar.</small>}
                  <Button full variant="outline" onClick={() => applyAlternative(alternative)}>Aplicar cambio y volver a comprobar</Button>
                </article>
              ))}
            </div>
          ) : (
            <div className="result-blocked__empty">
              <p>No encontramos en el catálogo una sustitución con datos suficientes que resuelva automáticamente esta combinación.</p>
              <p>Prueba otro panel, inversor o batería desde la configuración. No mostramos modelos ni especificaciones que no hayan superado la comprobación.</p>
            </div>
          )}
        </section>

        <div className="result-blocked__actions">
          <Button full icon="settings" onClick={() => navigate(`/instalacion?id=${encodeURIComponent(system.id)}`)}>Cambiar equipos manualmente</Button>
          <Button full variant="quiet" icon="phone" onClick={() => navigate('/contacto')}>Consultar al instalador</Button>
        </div>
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
    .filter((appliance) => !household.appliances.some((included) => included.id === appliance.id)) ?? [];
  const includedEquipmentCount = household.appliances.reduce((total, appliance) => total + appliance.quantity, 0);
  const excludedEquipmentCount = excludedAppliances.reduce((total, appliance) => total + appliance.quantity, 0);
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

  const technicalReserveWarning = technicalCheck!.diagnostics.some(({ level }) => level === 'warning');
  const reviewDiagnostics = [
    ...outcome.diagnostics.filter(({ level }) => level !== 'info'),
    ...technicalCheck!.diagnostics.filter(({ level, code }) => level !== 'info' || !['INV_SURGE_OK', 'MPPT_OK'].includes(code)),
  ].filter((diagnostic, index, all) => all.findIndex((item) => item.code === diagnostic.code) === index);
  const needsTechnicalReview = technicalCheck!.status !== 'verified' || technicalReserveWarning || reviewDiagnostics.length > 0;
  const reviewHasErrors = technicalIncompatibility || reviewDiagnostics.some(({ level }) => level === 'error');
  const hasEstimatedPower = outcome.diagnostics.some(({ code }) => code === 'POWER_ESTIMATE_UNVERIFIED');
  const reviewTitle = reviewHasErrors
    ? 'Hay una incompatibilidad que corregir'
    : hasEstimatedPower
      ? 'Falta validar algunos datos del sistema'
      : technicalCheck!.status === 'partial'
        ? 'La ficha técnica está incompleta'
        : technicalReserveWarning
          ? 'Conviene revisar el margen de potencia'
          : 'Hay comprobaciones pendientes';
  const reviewDescription = reviewHasErrors
    ? 'No instales esta configuración hasta corregir los puntos indicados.'
    : hasEstimatedPower
      ? 'Las potencias estimadas orientan el cálculo, pero no sustituyen los datos de placa.'
      : technicalCheck!.status === 'partial'
        ? 'La simulación energética no confirma por sí sola la compatibilidad de todos los equipos.'
        : 'La demanda cabe en el límite declarado, pero deja menos reserva que la recomendada.';

  const verdict = systemVerdict(outcome, technicalCheck!.status);

  const isBlackout = view === 'blackout';
  const selected = isBlackout
    ? outcome.blackout
    : view === 'schedule'
      ? outcome.scenarios.find((candidate) => candidate.scenarioId === scenarioId) ?? worstReturnScenario(outcome.scenarios)
      : worstReturnScenario(outcome.scenarios);
  const scenario = isBlackout
    ? evaluation.blackoutScenario
    : evaluation.scenarios.find(({ id }) => id === selected?.scenarioId);

  if (analysisSection && selected && scenario) {
    const activeOption = ANALYSIS_OPTIONS.find((option) => option.id === analysisSection);
    return (
      <div className="stack wizard-page result-analysis-screen">
        <div className="result-analysis-screen__intro">
          <span className="eyebrow">ANÁLISIS DEL SISTEMA</span>
          <h1>{activeOption?.title ?? 'Análisis del sistema'}</h1>
          <p>{activeOption?.description}</p>
        </div>
        <nav className="result-analysis-screen__tabs" aria-label="Análisis disponible">
          {ANALYSIS_OPTIONS.map((option) => (
            <button
              type="button"
              key={option.id}
              className={option.id === analysisSection ? 'is-active' : ''}
              aria-current={option.id === analysisSection ? 'page' : undefined}
              onClick={() => navigate(`/resultado?id=${system.id}&analisis=${option.id}`)}
            >
              <Icon name={option.icon} size={18} />
              <span>{option.title}</span>
            </button>
          ))}
        </nav>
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
        <Button full variant="outline" icon="chevron" onClick={() => navigate(`/resultado?id=${system.id}`)}>
          Volver al resultado
        </Button>
      </div>
    );
  }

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
            <dt>Energía solar aprovechada</dt>
            <dd>{fmtKwh(outcome.pvKwhMedian)}</dd>
          </div>
          <div>
            <dt>Red utilizada · caso mediano</dt>
            <dd>{fmtKwh(outcome.gridKwhMedian)}</dd>
          </div>
        </dl>
        {hasUnservedEnergy(outcome.unservedKwhWorst) && (
          <div className="result-overview__deficit" role="status">
            <span>Demanda sin cubrir en el peor caso</span>
            <strong>{fmtKwh(outcome.unservedKwhWorst)}</strong>
          </div>
        )}
      </section>

      <section className="result-scope-card" aria-labelledby="result-scope-title">
        <div className="result-scope-card__heading">
          <span className="result-scope-card__icon"><Icon name="info" size={19} /></span>
          <div>
            <span className="eyebrow">ALCANCE DE LA EVALUACIÓN</span>
            <h2 id="result-scope-title">{system.recommendationTier ? TIER_INFO[system.recommendationTier].label : 'Equipos de la vivienda'}</h2>
            <p>{includedEquipmentCount} {includedEquipmentCount === 1 ? 'equipo incluido' : 'equipos incluidos'} en la simulación.</p>
          </div>
        </div>
        <div className="result-scope-card__badges">
          {mealsMandatory && <span className="result-scope-card__badge">Comidas eléctricas incluidas</span>}
          {system.recommendationTier === 'blackout' && <span className="result-scope-card__badge">También se evalúa un apagón de 24 h</span>}
          {excludedEquipmentCount > 0 && <span className="result-scope-card__badge result-scope-card__badge--muted">{excludedEquipmentCount} opcionales fuera del cálculo</span>}
        </div>
        <details className="result-scope-card__details">
          <summary>Ver equipos evaluados ({household.appliances.length})</summary>
          <ul className="result-scope-card__chips">
            {household.appliances.map((appliance) => (
              <li key={appliance.id}>{appliance.name}{appliance.quantity > 1 ? ` × ${appliance.quantity}` : ''}</li>
            ))}
          </ul>
        </details>
        {excludedAppliances.length > 0 && (
          <details className="result-scope-card__details result-scope-card__details--muted">
            <summary>Ver equipos opcionales no incluidos ({excludedAppliances.length})</summary>
            <p>Estos equipos no forman parte de la cobertura indicada.</p>
            <ul className="result-scope-card__chips">
              {excludedAppliances.map((appliance) => (
                <li key={appliance.id}>{appliance.name}{appliance.quantity > 1 ? ` × ${appliance.quantity}` : ''}</li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {needsTechnicalReview && (
        <section className={`result-review-card ${reviewHasErrors ? 'result-review-card--error' : 'result-review-card--warning'}`} aria-live="polite">
          <div className="result-review-card__heading">
            <span className="result-review-card__status"><Icon name="warning" size={18} /> Revisión técnica pendiente</span>
            <h2>{reviewTitle}</h2>
            <p>{reviewDescription}</p>
          </div>
          {reviewDiagnostics.length > 0 && (
            <details className="result-review-card__details">
              <summary>Ver {reviewDiagnostics.length} {reviewDiagnostics.length === 1 ? 'comprobación' : 'comprobaciones'}</summary>
              <ul>
                {reviewDiagnostics.map((diagnostic) => (
                  <li key={diagnostic.code} data-level={diagnostic.level}>{diagnostic.message}</li>
                ))}
              </ul>
            </details>
          )}
          <Button variant="outline" icon="phone" onClick={() => navigate('/contacto')}>Revisar con el instalador</Button>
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
                onClick={() => navigate(`/resultado?id=${system.id}&analisis=${option.id}`)}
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
