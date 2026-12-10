import type { AppState } from '../persistence/storage';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from './verifiedEquipment';

export function withVerifiedEquipment(state: AppState): AppState {
  function merge<T extends { id: string }>(stored: T[], defaults: readonly T[], copy: (item: T) => T): T[] {
    const seen = new Set(stored.map((item) => item.id));
    // Conserva las ediciones y el orden del catálogo guardado; inserta las
    // fichas nuevas antes de las plantillas genéricas.
    const missing = defaults.filter((item) => !seen.has(item.id)).map(copy);
    if (!missing.length) return stored;
    const index = stored.findIndex((item) => item.id.startsWith('ref-'));
    return index < 0 ? [...stored, ...missing] : [...stored.slice(0, index), ...missing, ...stored.slice(index)];
  }
  return {
    ...state,
    panels: merge(state.panels, VERIFIED_PANELS, (panel) => ({ ...panel })),
    batteries: merge(state.batteries, VERIFIED_BATTERIES, (battery) => ({ ...battery })),
    inverters: merge(state.inverters, VERIFIED_INVERTERS, (inverter) => ({
      ...inverter, mppt: inverter.mppt.map((mppt) => ({ ...mppt })),
    })),
  };
}
