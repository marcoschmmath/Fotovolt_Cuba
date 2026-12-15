import { applianceVoltageRequirements, checkInverterBank, exceedsPvInputPower } from '../calculator/inverter';
import { batteryModuleDischargeW, effectiveMinSoc } from '../calculator/battery';
import { electricalDemand, householdEnergySummary } from '../calculator/loads';
import { checkBalancedArrayConfiguration } from '../calculator/pv';
import type { BatterySpec, DesignParams, InverterSpec, PanelSpec } from '../core/types';
import type { HouseholdProfile } from '../household/types';
import type { Kit } from './meets';

export const RECOMMENDER_LIMITS = { maxPanels: 30, maxBatteries: 5 };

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
    // El límite superior por potencia se obtiene directamente; no se recorre
    // una cantidad de paneles que ya sabemos que excede la entrada FV.
    const maxByInputPower = Math.floor(inverter.maxPvInputW / panel.powerW + 1e-9);
    const maxCount = Math.min(RECOMMENDER_LIMITS.maxPanels, maxByInputPower);
    const counts: number[] = [];
    // La validez de strings puede tener huecos (divisibilidad serie/paralelo),
    // por eso sí comprobamos las cantidades posibles, empezando por la mayor.
    for (let count = maxCount; count >= 1; count -= 1) {
      if (exceedsPvInputPower(inverter, panel.powerW * count)) continue;
      if (checkBalancedArrayConfiguration(panel, inverter, count, params).status === 'verified') counts.push(count);
    }
    counts.reverse(); // el buscador binario recibe cantidades válidas ascendentes
    inverterArrays.set(panel, counts);
    return counts;
  }

  return (household: HouseholdProfile, catalog: CatalogInput, priority: (kit: Kit) => number): Candidate[] => {
    if (!catalog.panels.length || !catalog.batteries.length || !catalog.inverters.length) return [];
    const demand = electricalDemand(household, params);
    const energy = householdEnergySummary(household, params);
    const voltageRequirements = applianceVoltageRequirements(household.appliances);
    const byPanel: Candidate[][] = catalog.panels.map(() => []);
    for (const inverter of catalog.inverters) {
      const banks: { battery: BatterySpec; batteryCount: number }[] = [];
      for (const battery of catalog.batteries) {
        // Filtro energético cerrado: el banco debe poder entregar la energía
        // nocturna AC tras DoD/SOC mínimo, eficiencia de batería e inversor.
        // No se intenta estimar aquí el aporte solar diurno: el simulador híbrido
        // decide la factibilidad de cada campo FV.
        const inverterEfficiency = inverter.efficiency > 0 ? inverter.efficiency : params.inverterEfficiency;
        const dischargeEfficiency = battery.dischargeEff > 0 ? battery.dischargeEff : params.batteryDischargeEff;
        const usableFraction = Math.max(0, 1 - effectiveMinSoc(params, battery));
        if (!(battery.nominalKwh > 0 && usableFraction > 0 && inverterEfficiency > 0 && dischargeEfficiency > 0)) continue;
        const requiredNightKwh = energy.nightKwh * Math.max(0, params.autonomyDays);
        const energyCount = requiredNightKwh > 0
          ? Math.ceil(requiredNightKwh / (usableFraction * dischargeEfficiency * inverterEfficiency * battery.nominalKwh) - 1e-10)
          : 1;

        // La cantidad también debe soportar la descarga continua (o el pico
        // conservador en fichas sin corriente continua explícita). Si el límite
        // del inversor es insuficiente, checkInverterBank lo descarta después:
        // añadir módulos no corrige ese límite propio del inversor.
        const requiredAcW = (battery.maxDischargeA ?? 0) > 0 ? demand.continuousW : demand.peakW;
        const requiredDcW = requiredAcW > 0
          ? requiredAcW / (dischargeEfficiency * inverterEfficiency)
          : 0;
        const moduleDischargeW = batteryModuleDischargeW(battery);
        const powerCount = requiredDcW > 0 && moduleDischargeW > 0
          ? Math.ceil(requiredDcW / moduleDischargeW - 1e-10)
          : 1;
        const batteryCount = Math.max(1, energyCount, powerCount);
        if (batteryCount > RECOMMENDER_LIMITS.maxBatteries) continue;

        // La fórmula fija el mínimo necesario, pero no el único banco candidato.
        // También exploramos bancos mayores hasta el límite residencial: pueden
        // mejorar autonomía/reserva aunque no sean imprescindibles para pasar el filtro.
        for (let count = batteryCount; count <= RECOMMENDER_LIMITS.maxBatteries; count += 1) {
          const diagnostics = checkInverterBank({ inverter, battery, batteryCount: count, ...demand, ...voltageRequirements, params });
          if (!diagnostics.some(({ level }) => level === 'error')) banks.push({ battery, batteryCount: count });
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
