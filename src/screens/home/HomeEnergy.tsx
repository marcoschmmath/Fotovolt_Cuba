import { householdEnergySummary } from '../../domain/calculator/loads';
import { DEFAULT_PARAMS } from '../../domain/core/defaults';
import type { DesignParams } from '../../domain/core/types';
import type { HouseholdProfile } from '../../domain/household/types';
import { fmtKwh, plural } from '../../ui/components';

export default function HomeEnergy({ home, params = DEFAULT_PARAMS }: { home: HouseholdProfile; params?: DesignParams }) {
  const { dailyKwh } = householdEnergySummary(home, params);
  return `${home.appliances.length} ${plural(home.appliances.length, 'equipo')} · ${fmtKwh(dailyKwh)} al día`;
}
