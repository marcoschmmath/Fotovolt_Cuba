import { useApp } from '../../app/AppContext';
import { EquipmentBoundary } from '../../app/EquipmentBoundary';
import { useEvaluation } from '../../app/useCalculation';
import { systemVerdict } from '../../app/verdict';
import { applianceVoltageRequirements, checkInverterCompatibility } from '../../domain/calculator/inverter';
import { electricalDemand } from '../../domain/calculator/loads';
import type { HouseholdProfile } from '../../domain/household/types';
import type { SystemConfiguration } from '../../domain/system/types';

function Verdict({ home, installation, fallback }: {
  home: HouseholdProfile;
  installation: SystemConfiguration;
  fallback: string;
}) {
  const { state } = useApp();
  const { evaluation, active } = useEvaluation(state, installation.id);
  if (!evaluation || !active.panel || !active.battery || !active.inverter) return fallback;
  const check = checkInverterCompatibility({
    inverter: active.inverter, battery: active.battery, panel: active.panel,
    panelCount: installation.panelCount, batteryCount: installation.batteryCount,
    ...electricalDemand(active.household ?? home, installation.params),
    ...applianceVoltageRequirements((active.household ?? home).appliances), params: installation.params,
  });
  return `${systemVerdict(evaluation.behaviors.usual, check.status, installation.requireBlackout === true).title}.`;
}

export default function HomeVerdict(props: Parameters<typeof Verdict>[0]) {
  return <EquipmentBoundary fallback={props.fallback}><Verdict {...props} /></EquipmentBoundary>;
}
