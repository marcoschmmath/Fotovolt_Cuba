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

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

const KEY = 'calculadora-solar-cuba:v7';
let root: Root | null = null;
let host: HTMLElement;

const home: HouseholdProfile = {
  id: 'result-house',
  name: 'Casa de prueba',
  appliances: [appliance({ id: 'fridge', name: 'Nevera', powerW: 150, hoursPerDay: 24, schedule: 'both' })],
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
  act(() => root?.unmount());
  root = null;
  host.remove();
});

async function mountResult() {
  const state: AppState = { ...createInitialState(), households: [home], activeHouseholdId: home.id };
  const panel = state.panels[0];
  const battery = state.batteries[0];
  const inverter = state.inverters[0];
  state.installations = [{
    id: 'result-system',
    householdProfileId: home.id,
    name: 'Sistema de prueba',
    panelId: panel.id,
    panelCount: 4,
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
  it('mantiene el resumen visible y abre un solo análisis bajo demanda', async () => {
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
    expect(host.querySelector('.result-analysis__panel')).toBeNull();

    const power = [...host.querySelectorAll<HTMLButtonElement>('.result-analysis__option')]
      .find((button) => button.textContent?.includes('Potencia y demanda'))!;
    await click(power);
    expect(power.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('.result-analysis__panel')).not.toBeNull();
    expect(host.querySelectorAll('.result-analysis__panel .chart svg').length).toBeGreaterThan(0);
    expect(host.textContent).toContain('Red utilizada en este horario');
    expect(host.textContent).not.toContain('Demanda cubierta');
    expect(host.textContent).not.toContain('Energía no suministrada');

    const battery = [...host.querySelectorAll<HTMLButtonElement>('.result-analysis__option')]
      .find((button) => button.textContent?.includes('Carga de la batería'))!;
    await click(battery);
    expect(battery.getAttribute('aria-expanded')).toBe('true');
    expect(power.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelectorAll('.result-analysis__panel')).toHaveLength(1);

    await click(battery);
    expect(battery.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('.result-analysis__panel')).toBeNull();
  });
});
