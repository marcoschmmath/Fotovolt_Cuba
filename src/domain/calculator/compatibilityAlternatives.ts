import { applianceVoltageRequirements, checkInverterCompatibility } from './inverter';
import { electricalDemand } from './loads';
import type { BatterySpec, DesignParams, InverterSpec, PanelSpec, PowerStationSpec } from '../core/types';
import type { HouseholdProfile } from '../household/types';
import type { SystemConfiguration } from '../system/types';

export type ElectricalChangeKind = 'panel-count' | 'panel' | 'powerStation' | 'battery' | 'inverter';

export interface ElectricalAlternative {
  key: string;
  kind: ElectricalChangeKind;
  title: string;
  detail: string;
  provisional: boolean;
  changes: Pick<SystemConfiguration, 'panelId' | 'panelCount' | 'batteryId' | 'batteryCount' | 'inverterId' | 'powerStationId'>;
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
  /** Estaciones completas disponibles en la provincia seleccionada. */
  powerStations?: readonly PowerStationSpec[];
  params: DesignParams;
  maxPanels?: number;
}

const MAX_BATTERIES = 5;

function isSelectableCatalogItem(item: { isDemo?: boolean; isReference?: boolean; note?: string }): boolean {
  const isAdvertisedProvisionalListing = item.note?.includes('DATOS PROVISIONALES PARA PRUEBAS:') === true;
  return !item.isReference && (!item.isDemo || isAdvertisedProvisionalListing);
}

function keyOf(changes: ElectricalAlternative['changes']): string {
  return [changes.panelId, changes.panelCount, changes.batteryId, changes.batteryCount, changes.inverterId, changes.powerStationId ?? ''].join('|');
}

/**
 * Finds one-component substitutions that pass the same electrical checker as
 * the current installation. It deliberately does not run energy simulations:
 * energy coverage is re-evaluated after the user applies a suggestion.
 */
export function findElectricalAlternatives(input: ElectricalAlternativeInput): ElectricalAlternative[] {
  const {
    household, system, panel, battery, inverter, panels, batteries, inverters, params,
    powerStations = [],
    maxPanels = 30,
  } = input;
  const demand = electricalDemand(household, params);
  const voltage = applianceVoltageRequirements(household.appliances);
  const panelIds = new Set(panels.map((item) => item.id));
  const batteryIds = new Set(batteries.map((item) => item.id));
  const inverterIds = new Set(inverters.map((item) => item.id));
  const powerStationIds = new Set(powerStations.map((item) => item.id));
  const currentPowerStation = powerStations.find((item) => item.id === system.powerStationId);
  const provisionalCurrent = [panel, battery, inverter].some((item) => item.isDemo || item.isReference) ||
    currentPowerStation?.provisionalSpecs === true;
  const found = new Map<string, ElectricalAlternative>();

  const add = (
    kind: ElectricalChangeKind,
    nextPanel: PanelSpec,
    nextPanelCount: number,
    nextBattery: BatterySpec,
    nextBatteryCount: number,
    nextInverter: InverterSpec,
  ) => {
    // Todas las piezas que permanecen en la sustitución deben tener oferta
    // en la provincia seleccionada. Una estación se valida como producto único.
    const supportingEquipmentIsLocal = system.powerStationId
      ? powerStationIds.has(system.powerStationId)
      : batteryIds.has(nextBattery.id) && inverterIds.has(nextInverter.id);
    if (!panelIds.has(nextPanel.id) || !supportingEquipmentIsLocal) return;

    const changes = {
      panelId: nextPanel.id,
      panelCount: nextPanelCount,
      batteryId: nextBattery.id,
      batteryCount: nextBatteryCount,
      inverterId: nextInverter.id,
      powerStationId: system.powerStationId,
    };
    const key = keyOf(changes);
    if (key === keyOf({
      panelId: system.panelId,
      panelCount: system.panelCount,
      batteryId: system.batteryId,
      batteryCount: system.batteryCount,
      inverterId: system.inverterId,
      powerStationId: system.powerStationId,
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

  // Una estación se propone como unidad completa: no se pueden reemplazar
  // por separado ni su batería ni su inversor/controlador solar.
  if (panelIds.has(panel.id)) {
    for (const candidate of powerStations) {
      if (candidate.id === system.powerStationId || !isSelectableCatalogItem(candidate)) continue;
      const check = checkInverterCompatibility({
        panel,
        panelCount: system.panelCount,
        battery: candidate.battery,
        batteryCount: 1,
        inverter: candidate.inverter,
        ...demand,
        ...voltage,
        params,
      });
      if (!check.compatible) continue;

      const changes = {
        panelId: panel.id,
        panelCount: system.panelCount,
        batteryId: candidate.battery.id,
        batteryCount: 1,
        inverterId: candidate.inverter.id,
        powerStationId: candidate.id,
      };
      const key = keyOf(changes);
      if (key === keyOf({
        panelId: system.panelId,
        panelCount: system.panelCount,
        batteryId: system.batteryId,
        batteryCount: system.batteryCount,
        inverterId: system.inverterId,
        powerStationId: system.powerStationId,
      }) || found.has(key)) continue;

      const provisional = provisionalCurrent || candidate.isDemo === true ||
        candidate.provisionalSpecs === true || check.status !== 'verified';
      found.set(key, {
        key,
        kind: 'powerStation',
        title: `Cambiar a estación de energía ${candidate.brand} ${candidate.model}`,
        detail: `1 estación integrada · ${candidate.battery.nominalKwh.toLocaleString('es')} kWh · ${candidate.inverter.ratedW.toLocaleString('es')} W AC. Se conserva el campo de paneles; batería, inversor y controlador solar se sustituyen como una sola unidad.`,
        provisional,
        changes,
      });
    }
  }

  // Las partes internas de una estación no pueden sustituirse por separado.
  // Sólo los sistemas modulares admiten intercambios de batería/inversor sueltos.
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
    powerStation: 2,
    inverter: 3,
    battery: 4,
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
