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
    createRecommendationSequence: (...args: Parameters<typeof actual.createRecommendationSequence>) => {
      const [household, catalog, params] = args;
      const tiers = ['essential', 'normal', 'blackout'] as const;
      let index = 0;
      const done: ReturnType<typeof actual.recommend>[] = [];
      return {
        next: () => {
          const tier = tiers[index++];
          if (!tier) return undefined;
          const result = mock.sameKit
            ? { ...actual.recommend(household, catalog, params, 'essential'), tier }
            : actual.recommend(household, catalog, params, tier, { previous: actual.lastKit(done) });
          done.push(result);
          return result;
        },
      };
    },
  };
});

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

const KEY = 'calculadora-solar-cuba:v7';
let root: Root | null = null;
let host: HTMLElement;

const home: HouseholdProfile = {
  id: 'h1',
  name: 'Casa de prueba',
  appliances: [appliance({ id: 'a1', name: 'Nevera', powerW: 150, hoursPerDay: 24, schedule: 'both' })],
  cooking: { ...DEFAULT_COOKING },
  activities: defaultCookingActivities(),
  night: { essentialIds: ['a1'] },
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
const titles = () => [...host.querySelectorAll('.rec-kit h2, .rec-kit h3')]
  .map((heading) => heading.textContent).filter((text) => !text?.startsWith('Alternativa '));

describe('tarjetas de kits recomendados', () => {
  it('mantiene el nivel esencial bajo 1 kW cuando el hogar sólo tiene una nevera', async () => {
    await start(withHome(), '#/recomendar?hogar=h1');
    await wait(1500);

    expect(titles()).toEqual(['Lo imprescindible']);
    const feature = host.querySelector('.rec-kit--featured')!;
    expect(feature.textContent).toContain('Recomendación principal');
    expect(feature.textContent).toContain('Equipo de prueba');
    expect(feature.querySelectorAll('dt')).toHaveLength(3);
    expect(feature.querySelector('.rec-kit__spec strong')?.textContent).toMatch(/\b(?:600\s?W|1\s?kW)\b/);
    expect(feature.querySelector('.rec-kit__spec:nth-child(2) strong')?.textContent)
      .not.toMatch(/^[2-9]\s?kW/);
    expect(host.textContent).toContain('Alternativas de tamaño similar');
    expect(host.textContent).not.toContain('Otros niveles de cobertura');
    expect(host.textContent).not.toContain('Calculando');
  }, 30_000);

  it('si todos los niveles eligen el mismo kit, muestra una sola recomendación', async () => {
    mock.sameKit = true;
    await start(withHome(), '#/recomendar?hogar=h1');
    await wait(1500);
    expect(titles()).toEqual(['Tu kit recomendado']);
    expect(host.textContent).toContain('los tres niveles');
    const buttons = [...host.querySelectorAll('.rec-kit--featured button')];
    expect(buttons).toHaveLength(1);
  }, 30_000);

  it('el kit único se guarda con el nivel más completo (todo, aun sin corriente)', async () => {
    mock.sameKit = true;
    await start(withHome(), '#/recomendar?hogar=h1');
    await wait(1500);
    act(() => host.querySelector<HTMLElement>('.rec-kit--featured button')!.click());
    await wait(450);
    const [installation] = stored().installations;
    expect(installation.recommendationTier).toBe('blackout');
    expect(window.location.hash).toBe(`#/comprobar?id=${installation.id}&desde=%2Frecomendar%3Fhogar%3Dh1`);
  }, 30_000);
});
