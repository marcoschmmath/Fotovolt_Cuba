import { useMemo, useState } from 'react';
import { useApp } from '../app/AppContext';
import { resolveInstallation } from '../app/useCalculation';
import { buildEnergySystemConfig, socFloorByInterval } from '../domain/simulator/bridge';
import { simulate } from '../domain/simulator/engine';
import { gridReturnScenarios, scenarioById } from '../domain/simulator/gridScenarios';
import { batteryPack } from '../domain/calculator/battery';
import { Button, Field, Panel, SectionTitle } from '../ui/components';
import { SimulationPlayer } from '../ui/simulation/SimulationPlayer';
import { toEnergyFlowFrames } from '../ui/simulation/energyFlowAdapter';

export function Simulation({
  navigate,
  installationId,
}: {
  navigate: (path: string) => void;
  installationId?: string;
}) {
  const { state } = useApp();
  const active = resolveInstallation(state, installationId);
  const { household, system, panel, battery, inverter } = active;
  const initialSoc = useMemo(
    () => (system && battery ? Math.max(0.30, batteryPack(battery, system.batteryCount, system.params).minSoc) : 0.30),
    [system, battery],
  );
  const [scenarioId, setScenarioId] = useState('rt-14');

  const scenarioOptions = useMemo(
    () => (system ? gridReturnScenarios(system.params) : []),
    [system],
  );
  const scenario = useMemo(
    () => (system ? scenarioById(scenarioId, system.params) : null),
    [scenarioId, system],
  );

  const simulation = useMemo(() => {
    if (!household || !system || !panel || !battery || !inverter || !scenario) return null;
    return simulate(
      buildEnergySystemConfig({
        household,
        system,
        panel,
        battery,
        inverter,
        gridAvailable: scenario.available,
      }),
      {
        cooking: {
          activities: household.activities,
          mode: household.cooking.allowFlexibleTiming ? 'flexible' : 'usual',
          substitution: household.cooking.substitution,
          hasFuel: household.cooking.fuelKind !== null && household.cooking.fuelConfirmed,
        },
        socFloorByInterval: socFloorByInterval(household, system.params, battery, system.batteryCount, inverter),
        startHour: 8,
        startSoc: initialSoc,
      },
    );
  }, [household, system, panel, battery, inverter, scenario, initialSoc]);

  const frames = useMemo(
    () => (simulation && system && scenario
      ? toEnergyFlowFrames(simulation.intervals, system.params.stepMinutes, scenario.available)
      : []),
    [simulation, system, scenario],
  );

  if (active.requestedInstallationMissing) {
    return (
      <div className="stack wizard-page">
        <Panel tone="paper">
          <SectionTitle title="Instalación no encontrada" description="El enlace puede estar desactualizado. No hemos sustituido la instalación solicitada por otra configuración." />
          <div className="wizard-actions">
            <Button variant="quiet" onClick={() => navigate('/')}>Volver al inicio</Button>
            <Button onClick={() => navigate('/instalacion')}>Crear una instalación</Button>
          </div>
        </Panel>
      </div>
    );
  }

  if (!household || !system || !panel || !battery || !inverter || active.needsDesign) {
    return (
      <div className="stack wizard-page">
        <Panel tone="paper">
          <SectionTitle title="Todavía no hay una instalación lista" description="Guarda primero una vivienda y configura paneles, batería e inversor para poder reproducir los flujos de energía." />
          <div className="wizard-actions">
            <Button variant="quiet" onClick={() => navigate('/hogar')}>Configurar vivienda</Button>
            <Button onClick={() => navigate('/instalacion')}>Configurar sistema</Button>
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div className="stack wizard-page simulation-screen">
      <header className="screen-head">
        <h1>Así trabaja tu sistema</h1>
        <p>{system.name}: 24 horas desde las 08:00, con la batería al {Math.round(initialSoc * 100)} %.</p>
      </header>

      <Panel tone="paper" className="simulation-panel">
        <Field label="Hora en que viene la corriente" htmlFor="simulation-scenario">
          <select id="simulation-scenario" value={scenarioId} onChange={(event) => setScenarioId(event.target.value)}>
            {scenarioOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </Field>
        {frames.length > 0 && (
          <SimulationPlayer frames={frames} autoPlay baseTickMs={800} initialSpeed={4} />
        )}
        <div className="simulation-key">
          <span><i className="simulation-key__dot simulation-key__dot--pv" /> Paneles</span>
          <span><i className="simulation-key__dot simulation-key__dot--grid" /> Red</span>
          <span><i className="simulation-key__dot simulation-key__dot--battery" /> Batería</span>
          <span><i className="simulation-key__dot simulation-key__dot--load" /> Vivienda</span>
        </div>
      </Panel>

      <p className="field__hint">Es un solo horario de ejemplo. El resultado compara los 24 y, aparte, un apagón completo.</p>

      <div className="action-bar">
        <div className="action-bar__buttons">
          <Button variant="quiet" onClick={() => navigate(`/instalacion?id=${system.id}`)}>Cambiar equipos</Button>
          <Button icon="chevron" trailing onClick={() => navigate(`/resultado?id=${system.id}`)}>Ver resultado</Button>
        </div>
      </div>
    </div>
  );
}
