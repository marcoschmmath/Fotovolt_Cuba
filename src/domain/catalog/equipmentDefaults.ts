import type { AppState } from '../persistence/storage';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from './verifiedEquipment';
import { DEMO_BATTERIES, DEMO_INVERTERS, DEMO_PANELS } from './demoEquipment';
import { VERIFIED_POWER_STATIONS } from './powerStations';

/**
 * Prepara el catálogo local con fichas verificadas y equipos sintéticos de
 * demostración. Los sintéticos se marcan isDemo para que nunca se confundan
 * con inventario real y se puedan retirar antes del lanzamiento comercial.
 */
export function withCatalogEquipment(state: AppState): AppState {
  function merge<T extends { id: string; isDemo?: boolean; note?: string }>(stored: T[], defaults: readonly T[], copy: (item: T) => T): T[] {
    const byId = new Map(defaults.map((item) => [item.id, item]));
    let upgraded = false;
    const refreshed = stored.map((item) => {
      const template = byId.get(item.id);
      if (!template) return item;
      const merged = { ...item } as T;
      const mutable = merged as unknown as Record<string, unknown>;
      let itemUpgraded = false;
      // Una ficha que ahora tiene campos inventados para el test debe quedar
      // marcada como DEMO incluso en instalaciones que conservaban una copia
      // antigua del catálogo. Se preservan sus notas guardadas junto al aviso.
      if (template.isDemo === true && merged.isDemo !== true) {
        merged.isDemo = true;
        itemUpgraded = true;
      }
      if (template.isDemo === true && typeof template.note === 'string' &&
        template.note.includes('FICHA SINTÉTICA TEMPORAL')) {
        const currentNote = typeof merged.note === 'string' ? merged.note : '';
        if (!currentNote.includes('FICHA SINTÉTICA TEMPORAL')) {
          merged.note = [template.note, currentNote].filter(Boolean).join(' Nota previa: ');
          itemUpgraded = true;
        }
      }
      for (const [key, value] of Object.entries(template)) {
        const current = mutable[key];
        const missing = current === undefined || current === null || current === '' || current === 0 ||
          (Array.isArray(current) && current.length === 0);
        const hasDefault = value !== undefined && value !== null && value !== '' &&
          !(typeof value === 'number' && value === 0) &&
          !(Array.isArray(value) && value.length === 0);
        if (missing && hasDefault) {
          mutable[key] = value;
          itemUpgraded = true;
        }
      }
      if (!itemUpgraded) return item;
      upgraded = true;
      return copy(merged);
    });

    const seen = new Set(refreshed.map((item) => item.id));
    const missing = defaults.filter((item) => !seen.has(item.id)).map(copy);
    if (!upgraded && !missing.length) return stored;

    const base = upgraded ? refreshed : stored;
    const index = base.findIndex((item) => item.id.startsWith('ref-'));
    return index < 0 ? [...base, ...missing] : [...base.slice(0, index), ...missing, ...base.slice(index)];
  }
  return {
    ...state,
    panels: merge(state.panels, [...VERIFIED_PANELS, ...DEMO_PANELS], (panel) => ({ ...panel })),
    batteries: merge(state.batteries, [...VERIFIED_BATTERIES, ...DEMO_BATTERIES], (battery) => ({ ...battery })),
    inverters: merge(state.inverters, [...VERIFIED_INVERTERS, ...DEMO_INVERTERS], (inverter) => ({
      ...inverter, mppt: inverter.mppt.map((mppt) => ({ ...mppt })),
    })),
    powerStations: merge(state.powerStations, VERIFIED_POWER_STATIONS, (station) => ({
      ...station,
      battery: { ...station.battery },
      inverter: { ...station.inverter, mppt: station.inverter.mppt.map((mppt) => ({ ...mppt })) },
    })),
  };
}