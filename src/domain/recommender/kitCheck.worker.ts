import type { BatterySpec, InverterSpec, PanelSpec } from '../core/types';
import { applianceVoltageRequirements, checkInverterCompatibility } from '../calculator/inverter';
import { electricalDemand, householdEnergySummary } from '../calculator/loads';
import { evaluateSystem, hasUnservedEnergy } from '../simulator/scenarioGrid';
import type { HouseholdProfile } from '../household/types';
import type { SystemConfiguration } from '../system/types';
import { createRecommendationSequence, type Recommendation } from './recommend';
import { kitCheckRecommendationScope } from './kitCheckScope';
import type { CatalogInput } from './candidateGeneration';
import type { CubanProvince } from '../geography/provinces';

export interface KitCheckWorkerRequest {
  household: HouseholdProfile;
  system: SystemConfiguration;
  panel: PanelSpec;
  battery: BatterySpec;
  inverter: InverterSpec;
  catalog: CatalogInput;
  province: CubanProvince | null;
}

export type KitCheckWorkerResponse =
  | { type: 'passed'; dailyKwh: number; continuousW: number; peakW: number; blackoutPassed: boolean; blackoutRequired: boolean }
  | { type: 'searching'; reason: string }
  | { type: 'failed'; reason: string; recommendations: Recommendation[] }
  | { type: 'error'; message: string };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<KitCheckWorkerRequest>) => void) | null;
  postMessage: (message: KitCheckWorkerResponse) => void;
};

workerScope.onmessage = (event) => {
  try {
    const { household, system, panel, battery, inverter, catalog } = event.data;
    const recommendationScope = kitCheckRecommendationScope(system);
    const evaluation = evaluateSystem({ household, system, panel, battery, inverter });
    const outcome = evaluation.behaviors.usual;
    const technical = checkInverterCompatibility({
      inverter,
      battery,
      panel,
      panelCount: system.panelCount,
      batteryCount: system.batteryCount,
      ...electricalDemand(household, system.params),
      ...applianceVoltageRequirements(household.appliances),
      params: system.params,
    });

    const returnScenariosPass =
      outcome.balanceValid &&
      !hasUnservedEnergy(outcome.unservedKwhWorst) &&
      outcome.cookingMealsUnmetWorst === 0 &&
      outcome.energySustainable;
    const blackoutPass =
      outcome.blackout.balanceValid &&
      !hasUnservedEnergy(outcome.blackout.unservedKwh) &&
      outcome.blackout.cookingMealsUnmet === 0;
    // La prueba de 24 h es independiente de los identificadores antiguos.
    // Sólo es obligatoria cuando la persona la solicita expresamente.
    const blackoutRequired = recommendationScope.requireBlackout;
    const needsAlternative =
      !returnScenariosPass ||
      (blackoutRequired && !blackoutPass) ||
      technical.status === 'incompatible';
    const energy = householdEnergySummary(household, system.params);
    const demand = electricalDemand(household, system.params);

    if (!needsAlternative) {
      workerScope.postMessage({
        type: 'passed',
        dailyKwh: energy.dailyKwh,
        continuousW: demand.continuousW,
        peakW: demand.peakW,
        blackoutPassed: blackoutPass,
        blackoutRequired,
      });
      return;
    }

    const reasons = [
      !returnScenariosPass ? 'La energía o la potencia del kit no cubre todos los horarios de retorno de la corriente.' : '',
      blackoutRequired && !blackoutPass ? 'El kit no cubre todas las cargas estimadas durante 24 horas sin red.' : '',
      technical.status === 'incompatible' ? 'Hay una restricción eléctrica que necesita otra configuración.' : '',
    ].filter(Boolean);
    const reason = reasons.join(' ');
    workerScope.postMessage({ type: 'searching', reason });

    // La búsqueda conserva el nivel elegido y TODOS los equipos que el cliente
    // confirmó en /comprobar. No ofrece sustitutos de niveles inferiores
    // (por ejemplo, un inversor de 1 kW para una solicitud de 24 h con aires).
    // Sigue en el worker y cede el turno para mantener la UI fluida.
    const sequence = createRecommendationSequence(
      household,
      catalog,
      system.params,
      recommendationScope.tiers,
      blackoutRequired,
      { includeAllSelectedAppliances: recommendationScope.includeAllSelectedAppliances },
      event.data.province ?? undefined,
    );
    const recommendations: Recommendation[] = [];
    const next = () => {
      try {
        const result = sequence.next();
        if (result) recommendations.push(result);
        if (recommendations.length < recommendationScope.tiers.length) {
          setTimeout(next, 0);
          return;
        }
        workerScope.postMessage({ type: 'failed', reason, recommendations });
      } catch (error) {
        workerScope.postMessage({
          type: 'error',
          message: error instanceof Error ? error.message : 'Ocurrió un error al buscar una configuración alternativa.',
        });
      }
    };
    next();
  } catch (error) {
    workerScope.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : 'Ocurrió un error al evaluar este kit. Revisa los equipos y vuelve a intentarlo.',
    });
  }
};
