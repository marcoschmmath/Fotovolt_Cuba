import type { BatterySpec, InverterSpec, PanelSpec, DesignParams } from '../core/types';
import { cookingActivities, type HouseholdProfile } from '../household/types';
import type { SystemConfiguration } from '../system/types';
import { batteryPack } from '../calculator/battery';
import { buildEnergySystemConfig, socFloorByInterval } from '../simulator/bridge';
import { simulate } from '../simulator/engine';
import { blackoutScenario, gridReturnScenarios } from '../simulator/gridScenarios';
import { COOKING_WINDOW_EXTENDED, GRID_ASSIST_UNVERIFIED, hasUnservedEnergy, POWER_ESTIMATE_UNVERIFIED, recoversInitialSoc } from '../simulator/scenarioGrid';

export interface Kit {
  panel: PanelSpec;
  panelCount: number;
  battery: BatterySpec;
  batteryCount: number;
  inverter: InverterSpec;
}

/**
 * Devuelve un comprobador «¿este kit cumple?» con salida en el primer
 * escenario que falla. Usa las mismas condiciones de partida que
 * `evaluateSystem` (08:00, SOC 30 % o el mínimo físico, cocina habitual).
 */
export function createRequirement(household: HouseholdProfile, params: DesignParams, requireBlackout: boolean) {
  const normal = gridReturnScenarios(params).map((scenario) => ({ available: scenario.available, blackout: false }));
  // El que falló la última vez se prueba primero: suele volver a fallar.
  const order = requireBlackout ? [{ available: blackoutScenario(params).available, blackout: true }, ...normal] : normal;
  const stats = { simulations: 0 };

  const check = (kit: Kit): 'verified' | 'partial' | 'fails' => {
    let powerUnverified = false;
    const system: SystemConfiguration = {
      id: 'candidato',
      householdProfileId: household.id,
      name: '',
      panelId: kit.panel.id,
      panelCount: kit.panelCount,
      batteryId: kit.battery.id,
      batteryCount: kit.batteryCount,
      inverterId: kit.inverter.id,
      installationType: 'hybrid',
      params,
      origin: 'user',
      createdAt: '',
      updatedAt: '',
    };
    const floor = socFloorByInterval(household, params, kit.battery, kit.batteryCount, kit.inverter);
    const startSoc = Math.min(1, Math.max(batteryPack(kit.battery, kit.batteryCount, params).minSoc, 0.3));
    for (let index = 0; index < order.length; index += 1) {
      const scenario = order[index];
      stats.simulations += 1;
      const { totals, valid, diagnostics } = simulate(
        buildEnergySystemConfig({ household, system, ...kit, gridAvailable: scenario.available }),
        {
          cooking: {
            activities: cookingActivities(household),
            mode: 'usual',
            substitution: household.cooking.substitution,
            hasFuel: household.cooking.fuelKind !== null && household.cooking.fuelConfirmed,
          },
          socFloorByInterval: floor,
          startHour: 8,
          startSoc,
        },
      );
      const covered = totals.demandKwh > 0 && !hasUnservedEnergy(totals.unservedKwh) && totals.cookingMealsUnmet === 0;
      // Un apagón total sólo exige cubrir el día; no recuperar la batería.
      const sustainable = scenario.blackout || recoversInitialSoc(totals.finalSoc, startSoc);
      if (!valid || !covered || !sustainable) {
        if (index > 0) order.unshift(...order.splice(index, 1));
        return 'fails';
      }
      powerUnverified ||= diagnostics.some((diagnostic) => [POWER_ESTIMATE_UNVERIFIED, GRID_ASSIST_UNVERIFIED, COOKING_WINDOW_EXTENDED].includes(diagnostic.code));
    }
    return powerUnverified ? 'partial' : 'verified';
  };

  return { check, meets: (kit: Kit) => check(kit) !== 'fails', stats };
}
