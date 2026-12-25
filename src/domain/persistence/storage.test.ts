import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PARAMS } from '../core/defaults';
import type { PowerStationSpec } from '../core/types';
import type { AppState } from './storage';
import { createQuickHouseholdProfile } from '../household/quickProfiles';
import { createInitialState, isSupportedStep, loadState, saveState } from './storage';

/**
 * Persistencia de la nueva arquitectura: hogares, instalaciones y fotos de
 * resultados son entidades separadas, y los datos antiguos (v1/v2) migran sin
 * perder los electrodomésticos del usuario.
 */

const KEY_V3 = 'calculadora-solar-cuba:v3';
const KEY_V4 = 'calculadora-solar-cuba:v4';
const KEY_V5 = 'calculadora-solar-cuba:v5';
const KEY_V6 = 'calculadora-solar-cuba:v6';
const KEY_V7 = 'calculadora-solar-cuba:v7';
const KEY_V8 = 'calculadora-solar-cuba:v8';
const KEY_V9 = 'calculadora-solar-cuba:v9';
const KEY_V10 = 'calculadora-solar-cuba:v10';
const KEY_V1 = 'calculadora-solar-cuba:v1';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  failSetItem = false;
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    if (this.failSetItem) {
      const error = new Error('QuotaExceededError');
      error.name = 'QuotaExceededError';
      throw error;
    }
    this.data.set(key, value);
  }
}

let storage: MemoryStorage;

function appliance(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    name: 'Equipo',
    category: 'Otros',
    icon: 'plug',
    quantity: 1,
    powerW: 150,
    hoursPerDay: 5,
    schedule: 'day',
    startHour: 8,
    priority: 'important',
    surgeFactor: 1,
    dutyCycle: 1,
    profile: 'constant',
    ...over,
  };
}

describe('persistencia del estado y ofertas comerciales (v10)', () => {
  beforeEach(() => {
    storage = new MemoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  it('sin datos guardados devuelve un estado vacío y utilizable', () => {
    const state = loadState();
    expect(state.households).toEqual([]);
    expect(state.installations).toEqual([]);
    expect(state.activeHouseholdId).toBe('');
    expect(state.panels.length).toBeGreaterThan(0);
    expect(state.offers).toEqual([]);
  });

  it('conserva la identidad de la oferta cerrada al guardar y cargar una instalación', () => {
    const initial = createInitialState();
    const household = {
      ...createQuickHouseholdProfile('essential'),
      id: 'house-commercial',
      name: 'Casa con kit comercial',
    };
    const installation = {
      id: 'installation-commercial',
      householdProfileId: household.id,
      name: 'Kit cerrado del vendedor',
      panelId: initial.panels[0].id,
      panelCount: 2,
      batteryId: initial.batteries[0].id,
      batteryCount: 1,
      inverterId: initial.inverters[0].id,
      installationType: 'hybrid' as const,
      params: DEFAULT_PARAMS,
      origin: 'user' as const,
      commercialKitOfferId: 'vendor-package-offer-42',
      createdAt: '2026-12-21T00:00:00.000Z',
      updatedAt: '2026-12-21T00:00:00.000Z',
    };

    expect(saveState({
      ...initial,
      households: [household],
      installations: [installation as AppState['installations'][number]],
      activeHouseholdId: household.id,
      activeInstallationId: installation.id,
    })).toBe(true);
    expect(loadState().installations[0].commercialKitOfferId).toBe('vendor-package-offer-42');
  });

  it('guarda ofertas sin añadir precios a las fichas técnicas', () => {
    const initial = createInitialState();
    const panel = initial.panels[0];
    const offer = {
      id: 'offer-panel-camaguey', equipmentId: panel.id, seller: 'Vendedor Camagüey',
      price: 175, currency: 'USD' as const, date: '2026-12-21', provinces: ['camaguey' as const],
    };
    expect(saveState({ ...initial, offers: [offer] })).toBe(true);
    const loaded = loadState();
    expect(loaded.offers).toEqual([expect.objectContaining(offer)]);
    const loadedPanel = loaded.panels.find(({ id }) => id === panel.id)!;
    expect('price' in loadedPanel).toBe(false);
    expect('currency' in loadedPanel).toBe(false);
  });

  it('migra los precios v9 a ofertas sin inventar vendedor ni provincia', () => {
    storage.setItem(KEY_V9, JSON.stringify({
      version: 9, households: [], installations: [],
      panels: [{ id: 'legacy-priced-panel', brand: 'Panel', model: 'Legacy 500', powerW: 500, price: 145, currency: 'USD' }],
      batteries: [], inverters: [], powerStations: [],
    }));
    const loaded = loadState();
    expect(loaded.offers).toContainEqual(expect.objectContaining({
      equipmentId: 'legacy-priced-panel', seller: 'Vendedor por confirmar',
      price: 145, currency: 'USD', provinces: [],
    }));
    const panel = loaded.panels.find(({ id }) => id === 'legacy-priced-panel')!;
    expect('price' in panel).toBe(false);
    expect('currency' in panel).toBe(false);
  });

  it('conserva los A por módulo sin inventar una tensión o potencia de descarga', () => {
    const state = createInitialState();
    const currentOnly = { ...state.batteries[0], id: 'battery-current', nominalV: 51.2, maxDischargeW: 0, maxDischargeA: 100 };
    const legacy = JSON.parse(JSON.stringify(currentOnly, (key, value) => key === 'maxDischargeW' || key === 'maxDischargeA' ? undefined : value));
    saveState({ ...state, batteries: [currentOnly, { ...currentOnly, id: 'battery-no-voltage', nominalV: 0 }, { ...legacy, id: 'battery-no-limit' }] });
    const { batteries } = loadState();
    expect(batteries.find((b) => b.id === 'battery-current')).toMatchObject({ maxDischargeA: 100, nominalV: 51.2, maxDischargeW: 0 });
    expect(batteries.find((b) => b.id === 'battery-no-voltage')).toMatchObject({ maxDischargeA: 100, nominalV: 0, maxDischargeW: 0 });
    expect(batteries.find((b) => b.id === 'battery-no-limit')?.maxDischargeW).toBe(0);
  });

  it('migra un perfil antiguo (v2) a un hogar con sus electrodomésticos intactos', () => {
    storage.setItem(
      KEY_V1,
      JSON.stringify({
        version: 1,
        appliances: [appliance('n1'), appliance('t1', { powerW: 0 })],
        profiles: [
          { id: 'p1', name: 'Casa vieja', appliances: [appliance('n1'), appliance('t1', { powerW: 0 })], createdAt: '2026-01-01T00:00:00.000Z' },
        ],
        activeProfileId: 'p1',
        params: { ...DEFAULT_PARAMS, dod: 500, stepMinutes: 7 },
        gridInput: { hoursPerDay: 4, pattern: 'evening', startHour: 18, maxPowerW: 4200, voltage: 'both', allowExport: false, chargerPowerW: 1500 },
        panels: [],
        batteries: [],
        inverters: [],
      }),
    );
    const state = loadState();
    expect(state.households).toHaveLength(1);
    expect(state.households[0].name).toBe('Casa vieja');
    // El equipo inservible se descarta; el bueno se conserva.
    expect(state.households[0].appliances.map((a) => a.id)).toEqual(['n1']);
    expect(state.households[0].cooking.substitution).toBe('electric-first');
    expect(state.households[0].activities).toHaveLength(3);
    // Parámetros saneados: DoD recortado y paso restringido a los admitidos.
    expect(state.households[0].cooking.enabled).toBe(true);
    // Se crea una instalación para el hogar migrado, con el límite antiguo.
    expect(state.installations).toHaveLength(1);
    expect(state.installations[0].householdProfileId).toBe(state.households[0].id);
    expect(state.installations[0].params.stepMinutes).toBe(15);
    expect(state.installations[0].params.gridMaxPowerW).toBe(4200);
    expect(state.activeHouseholdId).toBe(state.households[0].id);
    expect(state.activeInstallationId).toBe(state.installations[0].id);
  });

  it('no da por disponible el combustible heredado si nunca fue confirmado', () => {
    storage.setItem(
      KEY_V3,
      JSON.stringify({
        version: 3,
        households: [{ id: 'h-legacy-gas', name: 'Casa antigua', appliances: [], cooking: { fuelKind: 'gas' } }],
        installations: [],
        panels: [],
        batteries: [],
        inverters: [],
      }),
    );
    const state = loadState();
    expect(state.households[0].cooking.hasAlternativeFuel).toBe(false);
  });

  it('conserva la disponibilidad de combustible confirmada explícitamente', () => {
    storage.setItem(
      KEY_V3,
      JSON.stringify({
        version: 3,
        households: [{ id: 'h-confirmed-gas', name: 'Casa con gas', appliances: [], cooking: { fuelKind: 'gas', fuelConfirmed: true } }],
        installations: [],
        panels: [],
        batteries: [],
        inverters: [],
      }),
    );
    const state = loadState();
    expect(state.households[0].cooking.hasAlternativeFuel).toBe(true);
  });

  it('asigna tensiones estimadas a hogares antiguos sin voltajes individuales', () => {
    storage.setItem(
      KEY_V6,
      JSON.stringify({
        version: 6,
        households: [{
          id: 'h-v6',
          name: 'Casa v6',
          voltage: 220,
          appliances: [
            appliance('ac-v6', { name: 'Aire acondicionado convencional', category: 'Climatización', btuPerHour: 12000 }),
            appliance('fan-v6', { name: 'Ventilador', category: 'Otros' }),
          ],
          cooking: { fuelKind: 'gas', fuelConfirmed: true },
        }],
        installations: [],
        panels: [],
        batteries: [],
        inverters: [],
      }),
    );
    const household = loadState().households[0];
    expect(household.appliances.map((item) => item.voltage)).toEqual([220, 110]);
    expect(household.cooking.hasAlternativeFuel).toBe(true);
    expect('voltage' in household).toBe(false);
  });

  it('migra varios perfiles antiguos a varios hogares', () => {
    storage.setItem(
      KEY_V1,
      JSON.stringify({
        version: 1,
        profiles: [
          { id: 'p1', name: 'Casa', appliances: [appliance('a')], createdAt: 'x' },
          { id: 'p2', name: 'Finca', appliances: [appliance('b')], createdAt: 'x' },
          null,
        ],
        activeProfileId: 'p2',
        panels: [],
        batteries: [],
        inverters: [],
      }),
    );
    const state = loadState();
    expect(state.households.map((h) => h.name)).toEqual(['Casa', 'Finca']);
    expect(state.activeHouseholdId).toBe('p2');
  });

  it('un hogar corrupto no arrastra a los válidos', () => {
    storage.setItem(
      KEY_V3,
      JSON.stringify({
        version: 3,
        households: [null, 42, { id: 'h1', name: 'Casa', appliances: [appliance('a')] }, { appliances: 'roto' }],
        installations: [],
        activeHouseholdId: 'h1',
      }),
    );
    const state = loadState();
    expect(state.households.map((h) => h.id)).toEqual(['h1']);
  });

  it('conserva múltiples instalaciones sobre el mismo hogar', () => {
    const household = { id: 'h1', name: 'Casa', appliances: [appliance('a')] };
    storage.setItem(
      KEY_V3,
      JSON.stringify({
        version: 3,
        households: [household],
        installations: [
          { id: 'i1', householdProfileId: 'h1', name: '5 kWh', panelId: state0().panels[0].id, panelCount: 4, batteryId: state0().batteries[0].id, batteryCount: 1, inverterId: state0().inverters[0].id, installationType: 'hybrid', params: DEFAULT_PARAMS, origin: 'user' },
          { id: 'i2', householdProfileId: 'h1', name: '10 kWh', panelId: state0().panels[0].id, panelCount: 8, batteryId: state0().batteries[0].id, batteryCount: 2, inverterId: state0().inverters[0].id, installationType: 'hybrid', params: DEFAULT_PARAMS, origin: 'user' },
          { id: 'i3', householdProfileId: 'no-existe', name: 'Huérfana', panelId: '', panelCount: 0, batteryId: '', batteryCount: 0, inverterId: '', installationType: 'hybrid', params: DEFAULT_PARAMS, origin: 'user' },
        ],
        activeHouseholdId: 'h1',
      }),
    );
    const state = loadState();
    expect(state.installations.map((i) => i.id)).toEqual(['i1', 'i2']);
    expect(state.activeInstallationId).toBe('i1');
  });

  it('las fotos de resultados sobreviven aunque el hogar se borre', () => {
    const household = { id: 'h1', name: 'Casa', appliances: [appliance('a')] };
    storage.setItem(
      KEY_V3,
      JSON.stringify({
        version: 3,
        households: [household],
        installations: [],
        simulations: [
          {
            id: 's1',
            createdAt: '2026-05-01T12:00:00.000Z',
            householdProfileId: 'h1',
            systemConfigurationId: 'i9',
            householdName: 'Casa',
            systemName: '5 kWh',
            householdKwhPerDay: 4.2,
            assumptions: { hsp: 4.5, dod: 0.8, minSoc: 0.15, inverterEfficiency: 0.92, chargerEfficiency: 0.95, gridImportLimitW: 3000 },
            metrics: { coverageMedian: 0.8, coverageWorst: 0.4, coverageBest: 0.95, unservedKwhWorst: 2, gridKwhMedian: 3, pvKwhMedian: 4, blackoutCoverage: 0.3, blackoutUnservedKwh: 3, cookingMealsUnmetWorst: 1, nightDeficitKwhWorst: 0.5, minSocWorst: 0.15 },
          },
        ],
        activeHouseholdId: 'h1',
      }),
    );
    const state = loadState();
    expect(state.simulations).toHaveLength(1);
    expect(state.simulations[0].metrics.coverageMedian).toBe(0.8);
  });

  it('restringe los pasos de simulación admitidos', () => {
    expect(isSupportedStep(15)).toBe(true);
    expect(isSupportedStep(7)).toBe(false);
    storage.setItem(
      KEY_V3,
      JSON.stringify({
        version: 3,
        households: [{ id: 'h1', name: 'Casa', appliances: [], activities: [] }],
        installations: [
          { id: 'i1', householdProfileId: 'h1', name: 'X', panelId: '', panelCount: 0, batteryId: '', batteryCount: 1, inverterId: '', installationType: 'hybrid', params: { ...DEFAULT_PARAMS, stepMinutes: 7 }, origin: 'user' },
        ],
      }),
    );
    expect(loadState().installations[0].params.stepMinutes).toBe(15);
  });

  it('migra v3 y descarta la configuración comercial y el PIN heredados', () => {
    storage.setItem(
      KEY_V3,
      JSON.stringify({
        version: 3,
        households: [],
        installations: [],
        simulations: [],
        panels: [],
        batteries: [],
        inverters: [],
        commercial: {
          businessName: 'Nombre antiguo editable',
          phone: '+5300000000',
          pin: '1234',
        },
      }),
    );

    const state = loadState();
    expect('commercial' in state).toBe(false);

    saveState(state);
    const saved = JSON.parse(storage.getItem(KEY_V10) as string);
    expect(saved.version).toBe(10);
    expect('commercial' in saved).toBe(false);
    expect(storage.getItem(KEY_V3)).toBeNull();
  });


  it('migra v7 a v9 sin inventar provincia y conserva los hogares', () => {
    storage.setItem(KEY_V7, JSON.stringify({
      version: 7,
      households: [{ id: 'h-v7', name: 'Casa v7', appliances: [] }],
      installations: [],
      panels: [],
      batteries: [],
      inverters: [],
    }));
    const state = loadState();
    expect(state.version).toBe(10);
    expect(state.province).toBeNull();
    expect(state.households[0].id).toBe('h-v7');
  });

  it('guarda y recupera la provincia como preferencia global', () => {
    const state = { ...createInitialState(), province: 'camaguey' as const };
    expect(saveState(state)).toBe(true);
    expect(loadState().province).toBe('camaguey');
  });

  it('migra v8 a v9 conservando la provincia y los equipos existentes', () => {
    const initial = createInitialState();
    storage.setItem(KEY_V8, JSON.stringify({
      ...initial,
      version: 8,
      province: 'camaguey',
      powerStations: undefined,
    }));
    const migrated = loadState();
    expect(migrated.version).toBe(10);
    expect(migrated.province).toBe('camaguey');
    expect(migrated.powerStations.map(({ id }) => id)).toEqual([
      'ecoflow-delta-2-us',
      'ecoflow-delta-2-max-us',
      'bluetti-apex-200-us',
      'ecoflow-delta-3-ultra-plus-us',
      'anker-solix-f3000-us',
      'dabbsson-3000l-us',
    ]);
    expect(migrated.panels.map(({ id }) => id)).toEqual(initial.panels.map(({ id }) => id));
    expect(migrated.panels[0]).toMatchObject({
      powerW: initial.panels[0].powerW,
      vmppV: initial.panels[0].vmppV,
      vocV: initial.panels[0].vocV,
      iscA: initial.panels[0].iscA,
    });
  });

  it('guarda una estación completa como unidad y restaura su referencia en la instalación', () => {
    const base = createInitialState();
    const station: PowerStationSpec = {
      id: 'station-persisted',
      brand: 'Demo',
      model: 'Station 2.4',
      battery: {
        id: 'station-persisted-battery',
        brand: 'Demo',
        model: 'Station 2.4 · batería integrada',
        nominalKwh: 2.4,
        nominalV: 51.2,
        capacityAh: 46.875,
        maxChargeW: 1200,
        maxDischargeW: 2400,
        maxDischargeA: 47,
        dod: 0.9,
        chargeEff: 0.95,
        dischargeEff: 0.95,
        chemistry: 'LiFePO4',
        isReference: false,
      },
      inverter: {
        id: 'station-persisted-inverter',
        brand: 'Demo',
        model: 'Station 2.4 · salida AC y MPPT integrados',
        ratedW: 1800,
        surgeW: 3600,
        surgeSeconds: 3,
        efficiency: 0.9,
        maxPvInputW: 1200,
        maxPvVoltageV: 150,
        mppt: [{ minVoltageV: 12, maxVoltageV: 150, maxCurrentA: 12, maxPowerW: 1200 }],
        batteryVoltageV: 51.2,
        maxChargeA: 25,
        maxPvChargeA: 20,
        maxDischargeA: 47,
        gridChargerW: 600,
        acVoltages: [110, 220],
        isReference: false,
      },
      sourceUrl: 'https://example.test/station',
      isReference: false,
    };
    const stationUnknownAc: PowerStationSpec = {
      ...station,
      id: 'station-persisted-unknown-ac',
      inverter: {
        ...station.inverter,
        id: 'station-persisted-unknown-ac-inverter',
        acVoltages: [],
        acOutputDescription: 'Salida AC no declarada',
      },
    };
    const household = { id: 'home-station', name: 'Casa estación', appliances: [] };
    const installation = {
      id: 'install-station',
      householdProfileId: household.id,
      name: 'Con estación',
      panelId: base.panels[0].id,
      panelCount: 2,
      batteryId: station.battery.id,
      batteryCount: 3,
      inverterId: station.inverter.id,
      powerStationId: station.id,
      installationType: 'hybrid' as const,
      params: DEFAULT_PARAMS,
      origin: 'user' as const,
      createdAt: '',
      updatedAt: '',
    };
    expect(saveState({
      ...base,
      households: [household as never],
      installations: [installation as AppState['installations'][number]],
      powerStations: [station, stationUnknownAc],
      offers: [{
        id: 'station-commercial-offer',
        equipmentId: station.id,
        seller: 'Vendedor de estaciones',
        price: 1100,
        currency: 'USD',
        date: '2026-12-21',
        provinces: ['camaguey'],
      }],
    })).toBe(true);
    const restored = loadState();
    const savedStation = restored.powerStations.find((item) => item.id === station.id);
    expect(savedStation?.battery.nominalKwh).toBe(2.4);
    expect(savedStation?.inverter.maxPvInputW).toBe(1200);
    expect(savedStation && 'price' in savedStation).toBe(false);
    const savedUnknownAc = restored.powerStations.find((item) => item.id === stationUnknownAc.id);
    expect(savedUnknownAc?.inverter.acVoltages).toEqual([]);
    expect(savedUnknownAc?.inverter.acOutputDescription).toBe('Salida AC no declarada');
    expect(restored.offers).toContainEqual(expect.objectContaining({
      equipmentId: station.id,
      seller: 'Vendedor de estaciones',
      price: 1100,
      currency: 'USD',
    }));
    expect(restored.installations[0]).toMatchObject({
      powerStationId: station.id,
      batteryId: station.battery.id,
      batteryCount: 1,
      inverterId: station.inverter.id,
    });
  });

  it('descarta una estación incompleta en vez de completar los límites con una plantilla', () => {
    const base = createInitialState();
    const state = {
      ...base,
      powerStations: [{
        id: 'station-incomplete',
        brand: 'Demo',
        model: 'Incomplete',
        battery: { ...base.batteries[0] },
        inverter: { ...base.inverters[0], mppt: [] },
      }],
    };
    expect(saveState(state as never)).toBe(true);
    expect(loadState().powerStations.some((item) => item.id === 'station-incomplete')).toBe(false);
  });

  it('guarda con la versión actual y tolera la cuota agotada', () => {
    storage.failSetItem = true;
    expect(saveState(createInitialState())).toBe(false);
    storage.failSetItem = false;
    expect(saveState(createInitialState())).toBe(true);
    expect(JSON.parse(storage.getItem(KEY_V10) as string).version).toBe(10);
  });

  it('no rompe con JSON inválido', () => {
    storage.setItem(KEY_V4, '{no es json');
    expect(() => loadState()).not.toThrow();
    expect(loadState().households).toEqual([]);
  });

  it('conserva todos los MPPT y tensiones AC de un inversor guardado (C7)', () => {
    const inverter = {
      ...createInitialState().inverters[0],
      id: 'inv-multi',
      mppt: [
        { maxVoltageV: 450, minVoltageV: 120, maxCurrentA: 18, maxPowerW: 6000 },
        { maxVoltageV: 450, minVoltageV: 120, maxCurrentA: 18, maxPowerW: 6000 },
      ],
      acVoltages: [110, 220],
      maxPvChargeA: 200,
      gridChargerA: 120,
      gridChargerW: 2000,
    };
    storage.setItem(KEY_V3, JSON.stringify({ version: 3, households: [], installations: [], inverters: [inverter] }));
    const restored = loadState().inverters.find((i) => i.id === 'inv-multi');
    expect(restored?.mppt).toHaveLength(2);
    expect(restored?.acVoltages).toEqual([110, 220]);
    expect(restored?.gridChargerW).toBe(2000);
    expect(restored?.maxPvChargeA).toBe(200);
    expect(restored?.gridChargerA).toBe(120);
  });

  it('conserva una salida AC desconocida en inversores provisionales', () => {
    const inverter = {
      ...createInitialState().inverters[0],
      id: 'inv-ac-unknown',
      acVoltages: [],
      acOutputDescription: 'Salida AC pendiente de verificar',
      isDemo: true,
    };
    storage.setItem(KEY_V3, JSON.stringify({
      version: 3, households: [], installations: [], inverters: [inverter],
    }));

    const restored = loadState().inverters.find((item) => item.id === inverter.id);
    expect(restored?.acVoltages).toEqual([]);
    expect(restored?.acOutputDescription).toBe('Salida AC pendiente de verificar');
    expect(restored?.isDemo).toBe(true);
  });

  it('elimina la capacidad de exportación de los datos antiguos', () => {
    storage.setItem(
      KEY_V1,
      JSON.stringify({
        version: 1,
        appliances: [appliance('a')],
        params: { ...DEFAULT_PARAMS, allowExport: true, gridChargePowerW: 1500 },
        panels: [],
        batteries: [],
        inverters: [],
      }),
    );
    const state = loadState();
    expect('allowExport' in (state.installations[0].params as object)).toBe(false);
    expect(state.households[0].cooking).toBeTruthy();
  });
});

function state0() {
  return createInitialState();
}

describe('consumo de la etiqueta en los equipos guardados', () => {
  beforeEach(() => {
    storage = new MemoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  const load = (appliances: unknown[]) => {
    storage.setItem(KEY_V4, JSON.stringify({ version: 4, households: [{ id: 'h1', name: 'Casa', appliances }], installations: [], activeHouseholdId: 'h1' }));
    return loadState().households[0].appliances;
  };

  it('migra una etiqueta v4 sin inventar potencia instantánea conocida', () => {
    const [kept] = load([appliance('a', { consumption: { kwh: 300, per: 'year' } })]);
    expect(kept.consumption).toEqual({ kwh: 300, per: 'year' });
    expect(kept.instantaneousPowerSource).toBe('unknown');
  });

  it('conserva una potencia instantánea conocida y su origen', () => {
    const [kept] = load([appliance('a', { powerW: 1200, instantaneousPowerSource: 'known' })]);
    expect(kept.powerW).toBe(1200);
    expect(kept.instantaneousPowerSource).toBe('known');
  });

  it('conserva un consumo válido tras guardar y cargar', () => {
    const [kept] = load([appliance('a', { consumption: { kwh: 300, per: 'year' } })]);
    expect(kept.consumption).toEqual({ kwh: 300, per: 'year' });
    expect(kept.powerW).toBe(150);
  });

  it('acepta los tres periodos', () => {
    const loaded = load(['day', 'month', 'year'].map((per) => appliance(per, { consumption: { kwh: 2, per } })));
    expect(loaded.map((item) => item.consumption?.per)).toEqual(['day', 'month', 'year']);
  });

  it('descarta un consumo no válido pero conserva el equipo con su potencia', () => {
    const loaded = load([
      appliance('a', { consumption: { kwh: 0, per: 'year' } }),
      appliance('b', { consumption: { kwh: -3, per: 'year' } }),
      appliance('c', { consumption: { kwh: 'mucho', per: 'year' } }),
      appliance('d', { consumption: { kwh: 10, per: 'siglo' } }),
      appliance('e', { consumption: 'texto' }),
    ]);
    expect(loaded).toHaveLength(5);
    for (const item of loaded) expect(item.consumption).toBeUndefined();
  });

  it('un equipo con potencia 0 pero con consumo válido no se pierde; sin consumo, sí', () => {
    const loaded = load([
      appliance('con', { powerW: 0, consumption: { kwh: 100, per: 'year' } }),
      appliance('sin', { powerW: 0 }),
    ]);
    expect(loaded.map((item) => item.id)).toEqual(['con']);
  });

  it('limita un consumo absurdo', () => {
    const [kept] = load([appliance('a', { consumption: { kwh: 1e12, per: 'year' } })]);
    expect(kept.consumption!.kwh).toBeLessThanOrEqual(1e5);
  });

  it('conserva el nuevo modelo de utilización y su asociación de cocina', () => {
    storage.setItem(KEY_V5, JSON.stringify({
      version: 5,
      households: [{ id: 'h1', name: 'Casa', appliances: [appliance('rice', {
        usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.25, durationMinutes: 21.4, powerW: 700 },
        cookingMealIds: ['lunch', 'dinner'],
      })] }],
      installations: [],
      activeHouseholdId: 'h1',
    }));
    const kept = loadState().households[0].appliances[0];
    expect(kept.usage).toEqual({ kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.25, durationMinutes: 21.4, powerW: 700 });
    expect(kept.cookingMealIds).toEqual(['lunch', 'dinner']);
  });

  it('elimina asociaciones obsoletas de cookingMealIds cuando existen actividades vigentes', () => {
    storage.setItem(KEY_V5, JSON.stringify({
      version: 5,
      households: [{
        id: 'h1',
        name: 'Casa',
        appliances: [appliance('rice', { cookingMealIds: ['obsolete'] })],
        activities: [{
          id: 'lunch',
          applianceIds: [],
          mealHour: 13,
          windowStartHour: 11,
          windowEndHour: 13.75,
          powerW: 900,
          durationMinutes: 60,
          essential: true,
          enabled: true,
        }],
      }],
      installations: [],
      activeHouseholdId: 'h1',
    }));
    const [kept] = loadState().households[0].appliances;
    expect(kept.cookingMealIds).toEqual([]);
  });

  it('los datos antiguos sin consumo siguen igual', () => {
    const [kept] = load([appliance('a')]);
    expect('consumption' in kept).toBe(false);
  });
});

describe('asociaciones comida ↔ equipo al cargar hogares anteriores', () => {
  beforeEach(() => {
    storage = new MemoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  const activity = (id: string, applianceIds: string[] = []) => ({
    id, applianceIds, mealHour: 13, windowStartHour: 11, windowEndHour: 14, powerW: 900, durationMinutes: 60, essential: true, enabled: true,
  });
  const load = (appliances: unknown[], activities: unknown[]) => {
    storage.setItem(KEY_V5, JSON.stringify({
      version: 5,
      households: [{ id: 'h1', name: 'Casa', appliances, activities }],
      installations: [],
      activeHouseholdId: 'h1',
    }));
    return loadState().households[0];
  };
  const idsOf = (home: ReturnType<typeof load>, meal: string) => home.activities.find((item) => item.id === meal)?.applianceIds;
  const mealsOf = (home: ReturnType<typeof load>, id: string) => home.appliances.find((item) => item.id === id)?.cookingMealIds;

  it('asociaciones sólo en el equipo: pasan a las comidas', () => {
    const home = load([appliance('rice', { cookingMealIds: ['lunch', 'dinner'] })], [activity('lunch'), activity('dinner')]);
    expect(idsOf(home, 'lunch')).toEqual(['rice']);
    expect(idsOf(home, 'dinner')).toEqual(['rice']);
    expect(mealsOf(home, 'rice')).toEqual(['lunch', 'dinner']);
  });

  it('asociaciones sólo en las comidas: pasan al equipo', () => {
    const home = load([appliance('rice')], [activity('lunch', ['rice']), activity('dinner')]);
    expect(mealsOf(home, 'rice')).toEqual(['lunch']);
  });

  it('perfil mixto: una asociación parcial en un lado no hace perder las del otro', () => {
    const home = load(
      [appliance('rice', { cookingMealIds: ['lunch', 'dinner'] }), appliance('kettle')],
      [activity('lunch', ['kettle']), activity('dinner')],
    );
    expect(idsOf(home, 'lunch')).toEqual(['kettle', 'rice']);
    expect(idsOf(home, 'dinner')).toEqual(['rice']);
    expect(mealsOf(home, 'rice')).toEqual(['lunch', 'dinner']);
    expect(mealsOf(home, 'kettle')).toEqual(['lunch']);
  });

  it('un equipo eliminado que sigue referenciado por una comida desaparece de ella', () => {
    const home = load([appliance('rice')], [activity('lunch', ['rice', 'fantasma'])]);
    expect(idsOf(home, 'lunch')).toEqual(['rice']);
  });

  it('una asociación de equipo a una comida que ya no existe se descarta', () => {
    const home = load([appliance('rice', { cookingMealIds: ['lunch', 'desaparecida'] })], [activity('lunch')]);
    expect(mealsOf(home, 'rice')).toEqual(['lunch']);
  });

  it('guardar, cargar y volver a guardar un hogar migrado no cambia nada', () => {
    load([appliance('rice', { cookingMealIds: ['lunch', 'dinner'] }), appliance('kettle')], [activity('lunch', ['kettle']), activity('dinner')]);
    const first = loadState();
    saveState(first);
    const second = loadState();
    saveState(second);
    const third = loadState();
    expect(second.households).toEqual(first.households);
    expect(third.households).toEqual(second.households);
  });
});
