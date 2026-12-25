import type { AppState } from '../persistence/storage';
import type { BatterySpec, InverterSpec, PanelSpec, PowerStationSpec } from '../core/types';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from './verifiedEquipment';
import { DEMO_BATTERIES, DEMO_INVERTERS, DEMO_PANELS } from './demoEquipment';
import { POWER_STATIONS } from './powerStations';
import { EXTRA_EQUIPMENT, type ShowcaseKind } from './showcase';

// Los modelos provisionales del escaparate también deben participar en las
// pruebas técnicas. Se conservan sus valores provisionales y se marcan DEMO:
// el recomendador puede simularlos, pero nunca tratarlos como fichas verificadas.
function provisionalEquipment<T>(kind: ShowcaseKind): T[] {
  return EXTRA_EQUIPMENT
    .filter((item) => item.kind === kind)
    .map((item) => {
      const { kind: _kind, ...spec } = item;
      void _kind;
      if (kind !== 'inverter') return { ...spec, isDemo: true };

      // La ficha descriptiva puede indicar 110 V o split-phase 120/240 V,
      // aunque el escaparate no siempre tenga un array normalizado.
      const description = 'acOutputDescription' in item ? item.acOutputDescription ?? '' : '';
      const normalized = description.toLowerCase();
      const acVoltages = Array.isArray((spec as { acVoltages?: unknown }).acVoltages)
        ? (spec as { acVoltages: Array<110 | 220> }).acVoltages
        : /trif[aá]sica/.test(normalized)
          ? []
          : [
              ...(normalized.includes('110') || normalized.includes('120') ? [110 as const] : []),
              ...(normalized.includes('220') || normalized.includes('230') || normalized.includes('240') ? [220 as const] : []),
            ];
      return { ...spec, acVoltages, acOutputDescription: description, isDemo: true };
    }) as unknown as T[];
}

const PROVISIONAL_PANELS = provisionalEquipment<PanelSpec>('panel');
const PROVISIONAL_BATTERIES = provisionalEquipment<BatterySpec>('battery');
const PROVISIONAL_INVERTERS = provisionalEquipment<InverterSpec>('inverter');
const PROVISIONAL_POWER_STATIONS = provisionalEquipment<PowerStationSpec>('powerStation');

/**
 * Prepara el catálogo técnico con fichas verificadas, equipos DEMO y modelos
 * provisionales del escaparate. Estos últimos se marcan isDemo para que puedan
 * probar el recomendador sin confundirse con fichas verificadas.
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
    panels: merge(state.panels, [...VERIFIED_PANELS, ...DEMO_PANELS, ...PROVISIONAL_PANELS], (panel) => ({ ...panel })),
    batteries: merge(state.batteries, [...VERIFIED_BATTERIES, ...DEMO_BATTERIES, ...PROVISIONAL_BATTERIES], (battery) => ({ ...battery })),
    inverters: merge(state.inverters, [...VERIFIED_INVERTERS, ...DEMO_INVERTERS, ...PROVISIONAL_INVERTERS], (inverter) => ({
      ...inverter, mppt: inverter.mppt.map((mppt) => ({ ...mppt })),
    })),
    powerStations: merge(state.powerStations, [...POWER_STATIONS, ...PROVISIONAL_POWER_STATIONS], (station) => ({
      ...station,
      battery: { ...station.battery },
      inverter: { ...station.inverter, mppt: station.inverter.mppt.map((mppt) => ({ ...mppt })) },
    })),
  };
}