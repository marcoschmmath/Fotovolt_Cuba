import type { BatterySpec, InverterSpec, PanelSpec, PowerStationSpec, DesignParams } from '../core/types';
import type { HouseholdProfile } from '../household/types';
import type { SystemConfiguration } from '../system/types';
import {
  COOKING_WINDOW_EXTENDED,
  GRID_ASSIST_UNVERIFIED,
  POWER_ESTIMATE_UNVERIFIED,
  createScenarioEvaluator,
  hasUnservedEnergy,
  recoversInitialSoc,
} from '../simulator/scenarioGrid';
import { BLACKOUT_SCENARIO_ID, blackoutScenario, gridReturnScenarios, type GridReturnScenario } from '../simulator/gridScenarios';

export interface Kit {
  panel: PanelSpec;
  panelCount: number;
  battery: BatterySpec;
  batteryCount: number;
  inverter: InverterSpec;
  /** Pareja batería/inversor integrada; no admite piezas externas adicionales. */
  powerStation?: PowerStationSpec;
}

const kitKey = (kit: Kit) =>
  [kit.panel.id, kit.panelCount, kit.battery.id, kit.batteryCount, kit.inverter.id, kit.powerStation?.id ?? ''].join('|');


/**
 * Devuelve un comprobador «¿este kit cumple?» con salida en el primer
 * escenario que falla. Comparte el MISMO evaluador que `evaluateSystem`, de
 * modo que la recomendación y la pantalla de resultados usan exactamente la
 * misma hora/SOC inicial, reserva, cocina y motor de simulación.
 *
 * Para aceptar un kit se deben superar TODOS los 24 horarios de retorno de
 * red (3 h disponibles, con inicio cada hora), no una mediana ni una muestra.
 * El día completo sin red se añade sólo cuando la opción de autonomía lo exige.
 */
export function createRequirement(household: HouseholdProfile, params: DesignParams, requireBlackout: boolean) {
  const returnScenarios = gridReturnScenarios(params);
  // Los 24 horarios de retorno son siempre el criterio base. La prueba
  // continua de 24 h sólo se añade aquí cuando se solicita expresamente.
  const order: GridReturnScenario[] = requireBlackout
    ? [...returnScenarios, blackoutScenario(params)]
    : [...returnScenarios];
  const stats = { simulations: 0 };
  const cache = new Map<string, 'verified' | 'partial' | 'fails'>();

  const check = (kit: Kit): 'verified' | 'partial' | 'fails' => {
    const key = kitKey(kit);
    const cached = cache.get(key);
    if (cached) return cached;

    const system: SystemConfiguration = {
      id: 'candidato',
      householdProfileId: household.id,
      name: '',
      panelId: kit.panel.id,
      panelCount: kit.panelCount,
      batteryId: kit.battery.id,
      batteryCount: kit.batteryCount,
      inverterId: kit.inverter.id,
      ...(kit.powerStation ? { powerStationId: kit.powerStation.id } : {}),
      installationType: 'hybrid',
      params,
      origin: 'user',
      createdAt: '',
      updatedAt: '',
    };
    const evaluator = createScenarioEvaluator({ household, system, ...kit });
    let powerUnverified = false;

    for (let index = 0; index < order.length; index += 1) {
      const scenario = order[index];
      stats.simulations += 1;
      const result = evaluator.simulate(scenario, 'usual');
      const { totals, valid, diagnostics } = result;
      // No se permite compensar un horario deficitario con otro de mayor
      // cobertura: cada horario debe cubrir la demanda y todas las comidas.
      const covered = totals.demandKwh > 0 &&
        !hasUnservedEnergy(totals.unservedKwh) &&
        totals.cookingMealsUnmet === 0;
      // Un apagón total exige cubrir la demanda; no se exige recuperar el SOC sin red.
      const sustainable = scenario.id === BLACKOUT_SCENARIO_ID ||
        recoversInitialSoc(totals.finalSoc, evaluator.initialSoc);

      if (!valid || !covered || !sustainable) {
        if (index > 0) order.unshift(...order.splice(index, 1));
        cache.set(key, 'fails');
        return 'fails';
      }
      powerUnverified ||= diagnostics.some((diagnostic) =>
        [POWER_ESTIMATE_UNVERIFIED, GRID_ASSIST_UNVERIFIED, COOKING_WINDOW_EXTENDED].includes(diagnostic.code),
      );
    }

    const status = powerUnverified ? 'partial' : 'verified';
    cache.set(key, status);
    return status;
  };

  return { check, meets: (kit: Kit) => check(kit) !== 'fails', stats };
}
