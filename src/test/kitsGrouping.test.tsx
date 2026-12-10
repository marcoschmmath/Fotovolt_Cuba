// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { AppProvider } from '../app/AppContext';
import { createInitialState, type AppState } from '../domain/persistence/storage';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../domain/household/types';
import { appliance } from './fixtures';

/** Pantalla «Kits recomendados»: una tarjeta por kit distinto, nunca el mismo kit repetido. */

const mock = vi.hoisted(() => ({ sameKit: false }));
vi.mock('../domain/recommender/recommend', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../domain/recommender/recommend')>();
  return {
    ...actual,
    // Con `sameKit`, todos los niveles devuelven el kit del primero (catálogo sin margen para crecer).
    recommend: (...args: Parameters<typeof actual.recommend>) => {
      const [household, catalog, params, tier, options] = args;
      return mock.sameKit
        ? { ...actual.recommend(household, catalog, params, 'essential'), tier }
        : actual.recommend(household, catalog, params, tier, options);
    },
  };
});

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

const KEY = 'calculadora-solar-cuba:v6';
let root: Root | null = null;
let host: HTMLElement;

const home: HouseholdProfile = {
  id: 'h1',
  name: 'Casa de prueba',
  appliances: [appliance({ id: 'a1', name: 'Nevera', powerW: 150, hoursPerDay: 24, schedule: 'both' })],
  cooking: { ...DEFAULT_COOKING },
  activities: defaultCookingActivities(),
  night: { essentialIds: ['a1'] },
  voltage: 'both',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const withHome = (): AppState => ({ ...createInitialState(), households: [home], activeHouseholdId: 'h1' });

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  mock.sameKit = false;
  window.localStorage.clear();
  window.location.hash = '#/';
  window.scrollTo = () => {};
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
});

async function start(state: AppState, hash: string) {
  window.localStorage.setItem(KEY, JSON.stringify(state));
  window.location.hash = hash;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(createElement(AppProvider, null, createElement(App)));
  });
  await act(() => vi.dynamicImportSettled());
}
const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const stored = () => JSON.parse(window.localStorage.getItem(KEY)!) as { installations: Array<{ id: string; recommendationTier?: string }> };
const titles = () => [...host.querySelectorAll('section.block')].map((card) => card.querySelector('h2')?.textContent);

describe('tarjetas de kits recomendados', () => {
  it('muestra un kit por nivel cuando son distintos', async () => {
    await start(withHome(), '#/recomendar?hogar=h1');
    await wait(1500);
    expect(titles()).toEqual(['Lo imprescindible', 'Casa normal', 'Todo, aun sin corriente']);
    expect(host.textContent).not.toContain('Calculando');
  }, 30_000);

  it('si todos los niveles eligen el mismo kit, muestra una sola recomendación', async () => {
    mock.sameKit = true;
    await start(withHome(), '#/recomendar?hogar=h1');
    await wait(1500);
    expect(titles()).toEqual(['Tu kit recomendado']);
    expect(host.textContent).toContain('los tres niveles');
    const buttons = [...host.querySelectorAll('section.block button')];
    expect(buttons).toHaveLength(1);
  }, 30_000);

  it('el kit único se guarda con el nivel más completo (todo, aun sin corriente)', async () => {
    mock.sameKit = true;
    await start(withHome(), '#/recomendar?hogar=h1');
    await wait(1500);
    act(() => host.querySelector<HTMLElement>('section.block button')!.click());
    await wait(450);
    const [installation] = stored().installations;
    expect(installation.recommendationTier).toBe('blackout');
    expect(window.location.hash).toBe(`#/resultado?id=${installation.id}`);
  }, 30_000);
});
