import { applianceVoltageRequirements, checkInverterBank, exceedsPvInputPower } from '../calculator/inverter';
import { electricalDemand } from '../calculator/loads';
import { checkBalancedArrayConfiguration } from '../calculator/pv';
import type { BatterySpec, DesignParams, InverterSpec, PanelSpec } from '../core/types';
import type { HouseholdProfile } from '../household/types';
import type { Kit } from './meets';

export const RECOMMENDER_LIMITS = { maxPanels: 30, maxBatteries: 8 };

export interface CatalogInput {
  panels: PanelSpec[];
  batteries: BatterySpec[];
  inverters: InverterSpec[];
}

export interface Candidate {
  base: Omit<Kit, 'panelCount'>;
  /** Cantidades de paneles eléctricamente válidas, de menor a mayor. */
  panelCounts: readonly number[];
  /** Prioridad mínima posible del candidato (con su menor cantidad de paneles). */
  lowerBound: number;
}

/** Una búsqueda usa parámetros fijos y fichas sin mutaciones entre niveles. */
export function createCandidateGenerator(designParams: DesignParams) {
  const params = { ...designParams };
  const arrays = new WeakMap<InverterSpec, WeakMap<PanelSpec, readonly number[]>>();

  function validPanelCounts(inverter: InverterSpec, panel: PanelSpec): readonly number[] {
    let inverterArrays = arrays.get(inverter);
    if (!inverterArrays) {
      inverterArrays = new WeakMap();
      arrays.set(inverter, inverterArrays);
    }
    const cached = inverterArrays.get(panel);
    if (cached) return cached;
    const counts: number[] = [];
    for (let count = 1; count <= RECOMMENDER_LIMITS.maxPanels; count += 1) {
      if (exceedsPvInputPower(inverter, panel.powerW * count)) continue;
      if (checkBalancedArrayConfiguration(panel, inverter, count, params).status === 'verified') counts.push(count);
    }
    inverterArrays.set(panel, counts);
    return counts;
  }

  return (household: HouseholdProfile, catalog: CatalogInput, priority: (kit: Kit) => number): Candidate[] => {
    if (!catalog.panels.length || !catalog.batteries.length || !catalog.inverters.length) return [];
    const demand = electricalDemand(household, params);
    const voltageRequirements = applianceVoltageRequirements(household.appliances);
    const byPanel: Candidate[][] = catalog.panels.map(() => []);
    for (const inverter of catalog.inverters) {
      const banks: { battery: BatterySpec; batteryCount: number }[] = [];
      for (const battery of catalog.batteries) {
        for (let batteryCount = 1; batteryCount <= RECOMMENDER_LIMITS.maxBatteries; batteryCount += 1) {
          const diagnostics = checkInverterBank({ inverter, battery, batteryCount, ...demand, ...voltageRequirements, params });
          if (!diagnostics.some(({ level }) => level === 'error')) banks.push({ battery, batteryCount });
        }
      }
      if (!banks.length) continue;
      catalog.panels.forEach((panel, index) => {
        const panelCounts = validPanelCounts(inverter, panel);
        if (!panelCounts.length) return;
        for (const bank of banks) {
          const base = { panel, inverter, ...bank };
          byPanel[index].push({ base, panelCounts, lowerBound: priority({ ...base, panelCount: panelCounts[0] }) });
        }
      });
    }
    // El orden previo (panel → inversor → banco) es el desempate de la ordenación estable.
    return byPanel.flat().sort((a, b) => a.lowerBound - b.lowerBound);
  };
}

export function electricalCandidates(
  household: HouseholdProfile,
  catalog: CatalogInput,
  params: DesignParams,
  priority: (kit: Kit) => number,
): Candidate[] {
  return createCandidateGenerator(params)(household, catalog, priority);
}
