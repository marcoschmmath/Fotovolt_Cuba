import { applianceVoltageRequirements, checkInverterBank, exceedsPvInputPower, meetsRecommendedContinuousReserve } from '../calculator/inverter';
import { batteryModuleDischargeW, effectiveMinSoc, maxBatteryCountForDailyConsumption } from '../calculator/battery';
import { electricalDemand, householdEnergySummary } from '../calculator/loads';
import { checkBalancedArrayConfiguration, createPvDailyYieldEstimator, type PvDailyYieldEstimator } from '../calculator/pv';
import type { BatterySpec, DesignParams, InverterSpec, PanelSpec, PowerStationSpec } from '../core/types';
import type { Offer } from '../catalog/offers';
import type { HouseholdProfile } from '../household/types';
import type { Kit } from './meets';
import { pvEnergySizing } from './pvSizing';

/** LÍMITE DE BÚSQUEDA/PRODUCTO: no equivale a máximos eléctricos universales. */
export const RECOMMENDER_LIMITS = { maxPanels: 30, maxBatteries: 5 };

export interface CatalogInput {
  panels: PanelSpec[];
  batteries: BatterySpec[];
  inverters: InverterSpec[];
  /** Estaciones todo-en-uno; cada una conserva su batería e inversor como pareja inseparable. */
  powerStations?: PowerStationSpec[];
  /** Ofertas comerciales correspondientes a la provincia elegida. */
  offers?: Offer[];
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
  const pvYields = new WeakMap<InverterSpec, WeakMap<PanelSpec, PvDailyYieldEstimator>>();

  // Una única precalculación solar por modelo panel/inversor para todos los
  // bancos que se exploren en esta búsqueda.
  function yieldFor(inverter: InverterSpec, panel: PanelSpec): PvDailyYieldEstimator {
    let byPanel = pvYields.get(inverter);
    if (!byPanel) {
      byPanel = new WeakMap();
      pvYields.set(inverter, byPanel);
    }
    let estimator = byPanel.get(panel);
    if (!estimator) {
      estimator = createPvDailyYieldEstimator(panel, inverter, params);
      byPanel.set(panel, estimator);
    }
    return estimator;
  }

  function validPanelCounts(inverter: InverterSpec, panel: PanelSpec): readonly number[] {
    let inverterArrays = arrays.get(inverter);
    if (!inverterArrays) {
      inverterArrays = new WeakMap();
      arrays.set(inverter, inverterArrays);
    }
    const cached = inverterArrays.get(panel);
    if (cached) return cached;
    // RESTRICCIÓN FÍSICA DE CATÁLOGO: el campo no puede exceder maxPvInputW.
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
    const powerStations = catalog.powerStations ?? [];
    if (!catalog.panels.length) return [];

    // Pares ordinarios: cualquier batería suelta con cualquier inversor suelto.
    // Pares integrados: sólo la batería y el inversor que pertenecen a ESA estación.
    // Nunca se introducen las partes internas en el producto cartesiano ordinario.
    const equipmentPairs: Array<{
      battery: BatterySpec;
      inverter: InverterSpec;
      powerStation?: PowerStationSpec;
    }> = [
      ...catalog.inverters.flatMap((inverter) =>
        catalog.batteries.map((battery) => ({ battery, inverter })),
      ),
      ...powerStations.map((powerStation) => ({
        battery: powerStation.battery,
        inverter: powerStation.inverter,
        powerStation,
      })),
    ];
    if (!equipmentPairs.length) return [];

    const demand = electricalDemand(household, params);
    const energy = householdEnergySummary(household, params);
    const voltageRequirements = applianceVoltageRequirements(household.appliances);
    const byPanel: Candidate[][] = catalog.panels.map(() => []);

    for (const { battery, inverter, powerStation } of equipmentPairs) {
      const banks: Array<{ battery: BatterySpec; batteryCount: number; powerStation?: PowerStationSpec }> = [];
      // El mínimo energético usa la noche de diseño, cuando no existe
      // aporte solar directo. Por separado, el límite superior compara la
      // capacidad útil AC con el CONSUMO TOTAL diario (no sólo el nocturno).
      const inverterEfficiency = inverter.efficiency > 0 ? inverter.efficiency : params.inverterEfficiency;
      const dischargeEfficiency = battery.dischargeEff > 0 ? battery.dischargeEff : params.batteryDischargeEff;
      const usableFraction = Math.max(0, 1 - effectiveMinSoc(params, battery));
      if (!(battery.nominalKwh > 0 && usableFraction > 0 && inverterEfficiency > 0 && dischargeEfficiency > 0)) continue;
      // HEURÍSTICA DE DIMENSIONAMIENTO: traduce la autonomía nocturna solicitada
      // en capacidad de batería. No es un límite físico del módulo.
      const requiredNightKwh = energy.nightKwh * Math.max(0, params.autonomyDays);
      const energyCount = requiredNightKwh > 0
        ? Math.ceil(requiredNightKwh / (usableFraction * dischargeEfficiency * inverterEfficiency * battery.nominalKwh) - 1e-10)
        : 1;

      // RESTRICCIÓN FÍSICA: la suma de los límites continuos del BMS debe
      // soportar la descarga DC exigida; checkInverterBank verifica además el inversor.
      // En fichas antiguas sin corriente continua explícita se conserva un proxy conservador.
      const requiredAcW = (battery.maxDischargeA ?? 0) > 0 ? demand.continuousW : demand.peakW;
      const requiredDcW = requiredAcW > 0
        ? requiredAcW / (dischargeEfficiency * inverterEfficiency)
        : 0;
      const moduleDischargeW = batteryModuleDischargeW(battery);
      const powerCount = requiredDcW > 0 && moduleDischargeW > 0
        ? Math.ceil(requiredDcW / moduleDischargeW - 1e-10)
        : 1;
      const batteryCount = Math.max(1, energyCount, powerCount);

      if (powerStation) {
        // REGLA DE PRODUCTO: la batería integrada es fija. No se puede quitar
        // capacidad ni ampliarla con módulos externos, así que la cota comercial
        // de "máximo una jornada" para bancos modulares no se aplica aquí.
        // Sí debe bastar UNA estación para cubrir la reserva nocturna calculada.
        if (batteryCount !== 1) continue;
        const diagnostics = checkInverterBank({
          inverter, battery, batteryCount: 1, ...demand, ...voltageRequirements, params,
        });
        if (
          !diagnostics.some(({ level }) => level === 'error') &&
          meetsRecommendedContinuousReserve(inverter, demand.continuousW)
        ) banks.push({ battery, batteryCount: 1, powerStation });
      } else {
        // HEURÍSTICA COMERCIAL: limitar la capacidad total AC útil del banco
        // modular a una jornada. No es una restricción física y no se aplica a
        // una estación todo-en-uno cuya capacidad viene fijada de fábrica.
        const maximumUsefulCount = Math.min(
          RECOMMENDER_LIMITS.maxBatteries,
          maxBatteryCountForDailyConsumption(energy.dailyKwh, battery, inverterEfficiency, params),
        );
        if (batteryCount > maximumUsefulCount) continue;
        // Las baterías externas siguen formando bancos estándar de hasta 5 módulos.
        for (let count = batteryCount; count <= maximumUsefulCount; count += 1) {
          const diagnostics = checkInverterBank({
            inverter, battery, batteryCount: count, ...demand, ...voltageRequirements, params,
          });
          if (
            !diagnostics.some(({ level }) => level === 'error') &&
            meetsRecommendedContinuousReserve(inverter, demand.continuousW)
          ) banks.push({ battery, batteryCount: count });
        }
      }

      if (!banks.length) continue;
      catalog.panels.forEach((panel, index) => {
        const electricallyValidCounts = validPanelCounts(inverter, panel);
        if (!electricallyValidCounts.length) return;
        for (const bank of banks) {
          // HEURÍSTICA DE DIMENSIONAMIENTO: el suelo DC se obtiene integrando la misma
          // potencia FV conservadora del simulador; no añade simulaciones de cargas.
          const energyFloor = pvEnergySizing(energy, panel, bank.battery, inverter, params, yieldFor(inverter, panel)).minimumPanelCount;
          const panelCounts = electricallyValidCounts.filter((count) => count >= energyFloor);
          if (!panelCounts.length) continue;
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
