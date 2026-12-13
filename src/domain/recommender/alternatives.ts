import { applianceVoltageRequirements, checkInverterCompatibility } from '../calculator/inverter';
import { electricalDemand } from '../calculator/loads';
import type { DesignParams } from '../core/types';
import { householdForTier } from '../household/tiers';
import type { HouseholdProfile } from '../household/types';
import { kitKey } from './groups';
import { kitPrice } from './kitPrice';
import { assessBlackout, createRequirement, type Kit } from './meets';
import { assessBatteryBalance, electricalCandidates, eligibleCatalog, kitSize, type CatalogInput, type Recommendation, type RecommendedKit } from './recommend';

export type KitChoice = Pick<Recommendation, 'tier'> & { kit: RecommendedKit };

// Define qué tamaños merece la pena comparar, no qué kits son técnicamente válidos.
const MAX_SIZE_CHANGE = 0.25;
const MAX_OPTIONS = 6;
const models = ({ inverter, battery, panel }: Kit) => JSON.stringify([inverter.id, battery.id, panel.id]);
const relativeDifference = (value: number, baseline: number) => Math.abs(value - baseline) / baseline;

/** Candidatos del mismo nivel, más cercanos primero. Cede el turno cada pocas comprobaciones. */
export function* alternativeSearch(
  household: HouseholdProfile,
  catalog: CatalogInput,
  params: DesignParams,
  reference: KitChoice,
  omitted: ReadonlySet<string> = new Set(),
  omittedModels: ReadonlySet<string> = new Set(),
): Generator<void, KitChoice[]> {
  const { tier, kit: main } = reference;
  const profile = householdForTier(household, tier);
  const size = kitSize(main);
  const eligible = eligibleCatalog(catalog);
  const candidates = electricalCandidates(profile, {
    ...eligible,
    inverters: eligible.inverters.filter(({ ratedW }) =>
      (tier !== 'essential' || ratedW <= 1000) && relativeDifference(ratedW, size.inverterW) <= MAX_SIZE_CHANGE),
  }, params, () => 0);

  const ranked = candidates.flatMap(({ base, panelCounts }) => {
    const inverter = relativeDifference(base.inverter.ratedW, size.inverterW);
    const battery = relativeDifference(base.battery.nominalKwh * base.batteryCount, size.batteryKwh);
    if (battery > MAX_SIZE_CHANGE) return [];
    return panelCounts.flatMap((panelCount) => {
      const pv = relativeDifference(base.panel.powerW * panelCount, size.pvW);
      if (pv > MAX_SIZE_CHANGE) return [];
      const kit = { ...base, panelCount };
      const balance = assessBatteryBalance(profile, params, kit);
      return [{ kit, balance, distance: inverter + battery + pv }];
    });
  }).sort((a, b) => Number(b.balance.preferred) - Number(a.balance.preferred) || a.distance - b.distance);

  const { check } = createRequirement(profile, params, tier === 'blackout');
  const demand = electricalDemand(profile, params);
  const voltage = applianceVoltageRequirements(profile.appliances);
  const seen = new Set(omitted);
  const chosenModels = new Set([models(main), ...omittedModels]);
  const alternatives: KitChoice[] = [];
  let checks = 0;
  for (const { kit, balance } of ranked) {
    const key = kitKey(kit);
    const modelKey = models(kit);
    if (seen.has(key) || chosenModels.has(modelKey)) continue;
    seen.add(key);
    if (checks++ > 0 && (checks - 1) % 8 === 0) yield;
    const powerStatus = check(kit);
    if (powerStatus === 'fails') continue;
    const technical = checkInverterCompatibility({ ...kit, ...demand, ...voltage, params });
    if (technical.status === 'incompatible') continue;
    const status = technical.status === 'verified' && powerStatus === 'verified' ? 'verified' : 'partial';
    chosenModels.add(modelKey);
    alternatives.push({ tier, kit: {
      ...kit,
      status,
      equivalentBatteries: [],
      price: kitPrice(kit),
      batteryBalance: balance,
      blackoutAssessment: assessBlackout(profile, params, kit),
    } });
    if (alternatives.length === MAX_OPTIONS) break;
  }
  return alternatives;
}
