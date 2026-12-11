import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { useMemo, useState } from 'react';
import { cookingActivities } from '../domain/household/types';
import { useApp } from '../app/AppContext';
import { resolveInstallation } from '../app/useCalculation';
import { buildEnergySystemConfig, socFloorByInterval } from '../domain/simulator/bridge';
import { simulate } from '../domain/simulator/engine';
import { gridReturnScenarios, scenarioById } from '../domain/simulator/gridScenarios';
import { batteryPack } from '../domain/calculator/battery';
import { Button, Panel, SectionTitle } from '../ui/components';
import { SimulationPlayer } from '../ui/simulation/SimulationPlayer';
import { toEnergyFlowFrames } from '../ui/simulation/energyFlowAdapter';

function SimulationScreen({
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
          activities: cookingActivities(household),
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
    <div className="simulation-screen">
      <header className="simulation-heading">
        <span className="eyebrow">03 / Simulación · Día estimado</span>
        <h1>Así trabaja tu sistema</h1>
      </header>
      <div className="simulation-scenario">
        <label htmlFor="simulation-scenario">La corriente viene</label>
        <select id="simulation-scenario" value={scenarioId} onChange={(event) => setScenarioId(event.target.value)}>
          {scenarioOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </div>

      {frames.length > 0 && (
        <SimulationPlayer frames={frames} autoPlay baseTickMs={800} initialSpeed={4}>
          <p>
            {system.name}: 24 horas desde las 08:00, con la batería al {Math.round(initialSoc * 100)} %. Es un solo
            horario de ejemplo; el resultado compara los 24 y, aparte, un apagón completo.
          </p>
          <div className="simulation-links">
            <Button variant="quiet" onClick={() => navigate(`/instalacion?id=${system.id}`)}>Cambiar equipos</Button>
            <Button onClick={() => navigate(`/resultado?id=${system.id}`)}>Ver resultado</Button>
          </div>
        </SimulationPlayer>
      )}
    </div>
  );
}

export function Simulation(props: Parameters<typeof SimulationScreen>[0]) {
  return <EquipmentBoundary><SimulationScreen {...props} /></EquipmentBoundary>;
}
