// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { AppProvider } from '../app/AppContext';
import { createInitialState, type AppState } from '../domain/persistence/storage';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../domain/household/types';
import { systemParams } from '../domain/system/types';
import { appliance } from './fixtures';
import { OFFERS } from '../domain/catalog/showcase';

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

const KEY = 'calculadora-solar-cuba:v7';
const originalOffersLength = OFFERS.length;
let root: Root | null = null;
let host: HTMLElement;

const home: HouseholdProfile = {
  id: 'result-house',
  name: 'Casa de prueba',
  appliances: [appliance({ id: 'fridge', name: 'Nevera', powerW: 150, hoursPerDay: 24, schedule: 'both', voltage: 110 })],
  cooking: { ...DEFAULT_COOKING },
  activities: defaultCookingActivities(),
  night: { essentialIds: ['fridge'] },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '#/';
  window.scrollTo = () => {};
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  OFFERS.splice(originalOffersLength);
  act(() => root?.unmount());
  root = null;
  host.remove();
});

async function mountResult(options: { incompatibleMppt?: boolean } = {}) {
  const state: AppState = { ...createInitialState(), households: [home], activeHouseholdId: home.id };
  if (options.incompatibleMppt) {
    // La prueba ahora declara explícitamente la provincia y las ofertas de
    // sus equipos de fixture, igual que exige el flujo real de alternativas.
    state.province = 'la-habana';
    state.panels[0] = {
      ...state.panels[0],
      id: 'test-panel-550',
      brand: 'Panel de prueba',
      model: '550 W',
      powerW: 550,
      vmppV: 41,
      vocV: 50,
      imppA: 13,
      iscA: 14,
      tempCoeffVoc: -0.0028,
      tempCoeffPmpp: -0.0035,
      noct: 45,
      isDemo: false,
      isReference: false,
    };
    state.inverters[0] = {
      ...state.inverters[0],
      id: 'test-inverter-mppt-5k',
      brand: 'Inversor de prueba',
      model: '5 kW · MPPT 180 V',
      ratedW: 5000,
      surgeW: 10000,
      surgeSeconds: 5,
      maxPvInputW: 6500,
      maxPvVoltageV: 500,
      mppt: [{ minVoltageV: 145, maxVoltageV: 425, maxCurrentA: 25, maxPowerW: 6500 }],
      batteryVoltageV: 48,
      maxChargeA: 120,
      maxPvChargeA: 120,
      maxDischargeA: 150,
      gridChargerW: 2500,
      gridChargerA: 50,
      acVoltages: [110, 220],
      efficiency: 0.96,
      isDemo: false,
      isReference: false,
    };
    state.batteries[0] = {
      ...state.batteries[0],
      id: 'test-battery-48v',
      nominalV: 48,
      maxDischargeA: 150,
      maxDischargeW: 5000,
      maxChargeW: 5000,
      isDemo: false,
      isReference: false,
    };
    for (const equipmentId of ['test-panel-550', 'test-inverter-mppt-5k', 'test-battery-48v']) {
      OFFERS.push({
        equipmentId,
        seller: 'Fixture de compatibilidad',
        currency: 'USD',
        date: '2026-12-22',
        provinces: ['la-habana'],
      });
    }
  }
  const panel = state.panels[0];
  const battery = state.batteries[0];
  const inverter = state.inverters[0];
  state.installations = [{
    id: 'result-system',
    householdProfileId: home.id,
    name: 'Sistema de prueba',
    panelId: panel.id,
    panelCount: options.incompatibleMppt ? 3 : 4,
    batteryId: battery.id,
    batteryCount: 1,
    inverterId: inverter.id,
    installationType: 'hybrid',
    params: systemParams(),
    origin: 'user',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }];
  state.activeInstallationId = 'result-system';
  window.localStorage.setItem(KEY, JSON.stringify(state));
  window.location.hash = '#/resultado?id=result-system';
  await act(async () => {
    root!.render(createElement(AppProvider, null, createElement(App)));
  });
  await act(async () => { await vi.dynamicImportSettled(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
}

async function click(element: HTMLElement) {
  await act(async () => { element.click(); });
}

describe('resultado del sistema: análisis progresivo', () => {
  it('bloquea todos los análisis ante una incompatibilidad MPPT y ofrece un cambio comprobado', async () => {
    await mountResult({ incompatibleMppt: true });

    expect(host.textContent).toContain('COMPATIBILIDAD ELÉCTRICA');
    expect(host.textContent).toContain('Esta combinación de equipos no es compatible');
    expect(host.textContent).toContain('Distribución de strings y ventana de tensión/corriente de las entradas MPPT');
    expect(host.textContent).toContain('Ajustar a 5 paneles');
    expect(host.textContent).not.toContain('Condiciones de la simulación');
    expect(host.textContent).not.toContain('¿Qué quieres entender?');
    expect(host.querySelector('.result-analysis__panel')).toBeNull();
    expect(host.querySelector('.chart svg')).toBeNull();

    const apply = [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('Aplicar cambio y volver a comprobar'));
    expect(apply).toBeDefined();
    await click(apply!);

    expect(host.textContent).not.toContain('Esta combinación de equipos no es compatible');
    expect(host.textContent).toContain('Condiciones de la simulación');
  });

  it('mantiene el resumen visible y abre cada análisis en una vista independiente', async () => {
    await mountResult();

    expect(host.querySelector('.result-flow__steps')).toBeNull();
    expect(host.querySelector('.result-flow__footer')).toBeNull();
    expect(host.textContent).toContain('Cobertura en el peor caso');
    expect(host.textContent).toContain('Energía solar aprovechada');
    expect(host.textContent).toContain('Red utilizada · caso mediano');
    expect(host.textContent).not.toContain('Energía no suministrada');
    expect(host.querySelector('.result-scope-card__details')?.getAttribute('open')).toBeNull();
    expect(host.textContent).toContain('Condiciones de la simulación');
    expect(host.textContent).toContain('Potencia y demanda');
    expect(host.textContent).toContain('Carga de la batería');
    expect(host.textContent).toContain('Picos y arranques');
    expect(host.textContent).toContain('ALCANCE DE LA EVALUACIÓN');
    expect(host.textContent).toContain('Ver equipos evaluados');
    expect(host.querySelector('.result-review-card')).toBeNull();
    expect(host.textContent).not.toContain('Revisión técnica pendiente');
    expect(host.textContent).not.toContain('Falta confirmar el funcionamiento combinado con la red');
    expect(host.textContent).toContain('¿Conoces el consumo exacto de tus equipos?');
    expect(host.textContent).toContain('Introducir consumos exactos');
    expect(host.querySelector('.result-analysis__panel')).toBeNull();

    const power = [...host.querySelectorAll<HTMLButtonElement>('.result-analysis__option')]
      .find((button) => button.textContent?.includes('Potencia y demanda'))!;
    await click(power);
    expect(window.location.hash).toBe('#/resultado?id=result-system&analisis=power');
    await vi.waitFor(() => expect(host.querySelector('.result-analysis-screen h1')?.textContent).toBe('Potencia y demanda'));
    expect(host.querySelector('.result-overview')).toBeNull();
    expect(host.querySelectorAll('.result-analysis-screen .chart svg').length).toBeGreaterThan(0);
    expect(host.textContent).toContain('Red utilizada en este horario');

    const battery = [...host.querySelectorAll<HTMLButtonElement>('.result-analysis-screen__tabs button')]
      .find((button) => button.textContent?.includes('Carga de la batería'))!;
    await click(battery);
    expect(window.location.hash).toBe('#/resultado?id=result-system&analisis=battery');
    await vi.waitFor(() => expect(host.querySelector('.result-analysis-screen h1')?.textContent).toBe('Carga de la batería'));

    const back = [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('Volver al resultado'))!;
    await click(back);
    expect(window.location.hash).toBe('#/resultado?id=result-system');
    await vi.waitFor(() => expect(host.querySelector('.result-overview')).not.toBeNull());

    const refine = [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('Introducir consumos exactos'))!;
    await click(refine);
    expect(window.location.hash).toBe('#/hogar?id=result-house');
  });
});
