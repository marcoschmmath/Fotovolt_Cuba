import type { AppState } from '../persistence/storage';
import { uid } from '../persistence/storage';
import { systemParams, type SystemConfiguration } from '../system/types';

export interface CustomKitSelection {
  panelId: string;
  panelCount: number;
  batteryId?: string;
  batteryCount?: number;
  inverterId?: string;
  /** Una estación integrada ocupa los espacios de batería e inversor. */
  powerStationId?: string;
}

type CatalogState = Pick<AppState, 'panels' | 'batteries' | 'inverters' | 'powerStations'>;

/**
 * Construye una instalación a partir de los modelos elegidos en el catálogo.
 * La función no modifica el estado ni inventa componentes que no existan.
 */
export function createCustomKitInstallation(
  catalog: CatalogState,
  householdProfileId: string,
  selection: CustomKitSelection,
  now = new Date().toISOString(),
): SystemConfiguration | null {
  const panel = catalog.panels.find((item) => item.id === selection.panelId);
  if (!panel || !Number.isInteger(selection.panelCount) || selection.panelCount < 1 || selection.panelCount > 30) {
    return null;
  }

  const powerStation = selection.powerStationId
    ? catalog.powerStations.find((item) => item.id === selection.powerStationId)
    : undefined;

  if (selection.powerStationId && !powerStation) return null;
  if (powerStation && (selection.batteryId || selection.inverterId)) return null;

  const battery = powerStation?.battery
    ?? catalog.batteries.find((item) => item.id === selection.batteryId);
  const inverter = powerStation?.inverter
    ?? catalog.inverters.find((item) => item.id === selection.inverterId);
  const batteryCount = powerStation ? 1 : selection.batteryCount ?? 1;

  if (
    !battery || !inverter ||
    !Number.isInteger(batteryCount) || batteryCount < 1 || batteryCount > 5
  ) return null;

  return {
    id: uid('inst'),
    householdProfileId,
    name: 'Kit personalizado',
    panelId: panel.id,
    panelCount: selection.panelCount,
    batteryId: battery.id,
    batteryCount,
    inverterId: inverter.id,
    ...(powerStation ? { powerStationId: powerStation.id } : {}),
    installationType: 'hybrid',
    params: systemParams(),
    origin: 'user',
    requireBlackout: false,
    createdAt: now,
    updatedAt: now,
  };
}
