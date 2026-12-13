import type { AppState } from '../persistence/storage';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from './verifiedEquipment';
import { DEMO_BATTERIES, DEMO_INVERTERS, DEMO_PANELS } from './demoEquipment';

/**
 * Prepara el catálogo local con fichas verificadas y equipos sintéticos de
 * demostración. Los sintéticos se marcan isDemo para que nunca se confundan
 * con inventario real y se puedan retirar antes del lanzamiento comercial.
 */
export function withCatalogEquipment(state: AppState): AppState {
  function merge<T extends { id: string }>(stored: T[], defaults: readonly T[], copy: (item: T) => T): T[] {
    const seen = new Set(stored.map((item) => item.id));
    const missing = defaults.filter((item) => !seen.has(item.id)).map(copy);
    if (!missing.length) return stored;
    const index = stored.findIndex((item) => item.id.startsWith('ref-'));
    return index < 0 ? [...stored, ...missing] : [...stored.slice(0, index), ...missing, ...stored.slice(index)];
  }
  return {
    ...state,
    panels: merge(state.panels, [...VERIFIED_PANELS, ...DEMO_PANELS], (panel) => ({ ...panel })),
    batteries: merge(state.batteries, [...VERIFIED_BATTERIES, ...DEMO_BATTERIES], (battery) => ({ ...battery })),
    inverters: merge(state.inverters, [...VERIFIED_INVERTERS, ...DEMO_INVERTERS], (inverter) => ({
      ...inverter, mppt: inverter.mppt.map((mppt) => ({ ...mppt })),
    })),
  };
}