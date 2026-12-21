import { applianceVoltageRequirements, checkInverterCompatibility } from './inverter';
import { electricalDemand } from './loads';
import type { BatterySpec, DesignParams, InverterSpec, PanelSpec } from '../core/types';
import type { HouseholdProfile } from '../household/types';
import type { SystemConfiguration } from '../system/types';

export type ElectricalChangeKind = 'panel-count' | 'panel' | 'battery' | 'inverter';

export interface ElectricalAlternative {
  key: string;
  kind: ElectricalChangeKind;
  title: string;
  detail: string;
  provisional: boolean;
  changes: Pick<SystemConfiguration, 'panelId' | 'panelCount' | 'batteryId' | 'batteryCount' | 'inverterId'>;
}

export interface ElectricalAlternativeInput {
  household: HouseholdProfile;
  system: SystemConfiguration;
  panel: PanelSpec;
  battery: BatterySpec;
  inverter: InverterSpec;
  panels: readonly PanelSpec[];
  batteries: readonly BatterySpec[];
  inverters: readonly InverterSpec[];
  params: DesignParams;
  maxPanels?: number;
}

const MAX_BATTERIES = 5;

function isSelectableCatalogItem(item: { isDemo?: boolean; isReference?: boolean }): boolean {
  return !item.isDemo && !item.isReference;
}

function keyOf(changes: ElectricalAlternative['changes']): string {
  return [changes.panelId, changes.panelCount, changes.batteryId, changes.batteryCount, changes.inverterId].join('|');
}

/**
 * Finds one-component substitutions that pass the same electrical checker as
 * the current installation. It deliberately does not run energy simulations:
 * energy coverage is re-evaluated after the user applies a suggestion.
 */
export function findElectricalAlternatives(input: ElectricalAlternativeInput): ElectricalAlternative[] {
  const {
    household, system, panel, battery, inverter, panels, batteries, inverters, params,
    maxPanels = 30,
  } = input;
  const demand = electricalDemand(household, params);
  const voltage = applianceVoltageRequirements(household.appliances);
  const provisionalCurrent = [panel, battery, inverter].some((item) => item.isDemo || item.isReference);
  const found = new Map<string, ElectricalAlternative>();

  const add = (
    kind: ElectricalChangeKind,
    nextPanel: PanelSpec,
    nextPanelCount: number,
    nextBattery: BatterySpec,
    nextBatteryCount: number,
    nextInverter: InverterSpec,
  ) => {
    const changes = {
      panelId: nextPanel.id,
      panelCount: nextPanelCount,
      batteryId: nextBattery.id,
      batteryCount: nextBatteryCount,
      inverterId: nextInverter.id,
    };
    const key = keyOf(changes);
    if (key === keyOf({
      panelId: system.panelId,
      panelCount: system.panelCount,
      batteryId: system.batteryId,
      batteryCount: system.batteryCount,
      inverterId: system.inverterId,
    }) || found.has(key)) return;
    const check = checkInverterCompatibility({
      panel: nextPanel,
      panelCount: nextPanelCount,
      battery: nextBattery,
      batteryCount: nextBatteryCount,
      inverter: nextInverter,
      ...demand,
      ...voltage,
      params,
    });
    // A missing field is not proof of compatibility. Offer only fully
    // checkable candidates; demo/reference data are shown as provisional.
    if (check.status !== 'verified') return;

    const provisional = provisionalCurrent ||
      [nextPanel, nextBattery, nextInverter].some((item) => item.isDemo || item.isReference);
    const installedWp = nextPanel.powerW * nextPanelCount;
    const title = kind === 'panel-count'
      ? `Ajustar a ${nextPanelCount} paneles`
      : kind === 'panel'
        ? `Cambiar a ${nextPanel.brand} ${nextPanel.model}`
        : kind === 'battery'
          ? `Cambiar a ${nextBattery.brand} ${nextBattery.model}`
          : `Cambiar a ${nextInverter.brand} ${nextInverter.model}`;
    const detail = kind === 'panel-count'
      ? `${nextPanelCount} × ${nextPanel.brand} ${nextPanel.model} · ${Math.round(installedWp).toLocaleString('es')} Wp. La distribución pasa los límites MPPT registrados.`
      : kind === 'panel'
        ? `${nextPanelCount} × ${nextPanel.brand} ${nextPanel.model} · ${Math.round(installedWp).toLocaleString('es')} Wp; conserva la batería y el inversor actuales.`
        : kind === 'battery'
          ? `${nextBatteryCount} × ${nextBattery.brand} ${nextBattery.model}; conserva los paneles y el inversor actuales.`
          : `${nextPanelCount} × ${nextPanel.brand} con ${nextInverter.brand} ${nextInverter.model}; conserva la batería actual.`;

    found.set(key, { key, kind, title, detail, provisional, changes });
  };

  // First try reconfiguring only the number of modules using the selected
  // panel/inverter. This is often the smallest correction for an MPPT issue.
  if (isSelectableCatalogItem(panel) && isSelectableCatalogItem(inverter) && isSelectableCatalogItem(battery)) {
    const counts = Array.from({ length: Math.max(0, maxPanels) }, (_, index) => index + 1)
      .filter((count) => count !== system.panelCount)
      .sort((a, b) =>
        Math.abs(a * panel.powerW - system.panelCount * panel.powerW) -
        Math.abs(b * panel.powerW - system.panelCount * panel.powerW),
      );
    for (const count of counts) {
      add('panel-count', panel, count, battery, system.batteryCount, inverter);
    }
  } else {
    // If an already selected item has provisional data, a same-equipment
    // wiring/count suggestion may still be useful, but it must be labelled.
    const counts = Array.from({ length: Math.max(0, maxPanels) }, (_, index) => index + 1)
      .filter((count) => count !== system.panelCount);
    for (const count of counts) add('panel-count', panel, count, battery, system.batteryCount, inverter);
  }

  // Replace the panel model; search module counts around the current array size.
  for (const candidate of panels) {
    if (candidate.id === panel.id || !isSelectableCatalogItem(candidate)) continue;
    const counts = Array.from({ length: Math.max(0, maxPanels) }, (_, index) => index + 1)
      .sort((a, b) =>
        Math.abs(a * candidate.powerW - system.panelCount * panel.powerW) -
        Math.abs(b * candidate.powerW - system.panelCount * panel.powerW),
      );
    for (const count of counts) add('panel', candidate, count, battery, system.batteryCount, inverter);
  }

  // Las partes internas de una estación no pueden sustituirse por separado.
  // En ese caso sólo proponemos cambios de paneles; para cambiar la estación
  // completa, el usuario vuelve al asistente y selecciona otra unidad.
  if (!system.powerStationId) {
    // Replace the inverter or battery without silently changing the other parts.
    for (const candidate of inverters) {
      if (candidate.id === inverter.id || !isSelectableCatalogItem(candidate)) continue;
      add('inverter', panel, system.panelCount, battery, system.batteryCount, candidate);
    }
    for (const candidate of batteries) {
      if (candidate.id === battery.id || !isSelectableCatalogItem(candidate)) continue;
      for (let count = 1; count <= MAX_BATTERIES; count += 1) {
        add('battery', panel, system.panelCount, candidate, count, inverter);
      }
    }
  }

  const rank: Record<ElectricalChangeKind, number> = {
    'panel-count': 0,
    panel: 1,
    inverter: 2,
    battery: 3,
  };
  const bestByKind = new Map<ElectricalChangeKind, ElectricalAlternative>();
  for (const alternative of found.values()) {
    if (!bestByKind.has(alternative.kind)) bestByKind.set(alternative.kind, alternative);
  }
  return [...bestByKind.values()].sort((a, b) => rank[a.kind] - rank[b.kind]);
}

export function compatibilityParameter(code: string): { equipment: string; parameter: string } {
  if (code === 'MPPT') return { equipment: 'Paneles e inversor', parameter: 'Distribución de strings y ventana de tensión/corriente de las entradas MPPT' };
  if (code === 'PV_INPUT') return { equipment: 'Paneles e inversor', parameter: 'Potencia fotovoltaica máxima admitida por el inversor' };
  if (code.startsWith('AC_OUTPUT_')) return { equipment: 'Inversor', parameter: 'Tensión de salida AC requerida por los equipos' };
  if (code === 'INV_RATED') return { equipment: 'Inversor', parameter: 'Potencia AC continua nominal' };
  if (code === 'INV_SURGE') return { equipment: 'Inversor', parameter: 'Potencia de sobrecarga/arranque' };
  if (code === 'INV_SURGE_DURATION') return { equipment: 'Inversor y equipos con motor', parameter: 'Duración de sobrecarga admitida' };
  if (code === 'BATT_VOLTAGE') return { equipment: 'Batería e inversor', parameter: 'Tensión nominal del banco DC' };
  if (code === 'INV_DISCHARGE_A') return { equipment: 'Inversor', parameter: 'Corriente máxima de descarga DC' };
  if (code === 'BATT_DISCHARGE_W') return { equipment: 'Batería', parameter: 'Potencia/corriente continua de descarga del BMS' };
  return { equipment: 'Sistema eléctrico', parameter: 'Límite eléctrico declarado por el fabricante' };
}
