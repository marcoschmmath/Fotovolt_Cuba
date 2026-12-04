// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { AppProvider } from '../app/AppContext';
import { createInitialState, type AppState } from '../domain/persistence/storage';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../domain/household/types';
import { appliance } from './fixtures';

/** Recorridos de la interfaz: navegación, autoguardado y ofertas. */

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

const KEY = 'calculadora-solar-cuba:v4';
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

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '#/';
  window.scrollTo = () => {};
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
});

function start(state: AppState, hash = '#/') {
  window.localStorage.setItem(KEY, JSON.stringify(state));
  window.location.hash = hash;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(createElement(AppProvider, null, createElement(App))));
}

const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const stored = (): AppState => JSON.parse(window.localStorage.getItem(KEY)!);
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
const click = async (element: HTMLElement) => {
  act(() => element.click());
  await wait(30);
};
const withHome = (): AppState => ({ ...createInitialState(), households: [home], activeHouseholdId: 'h1' });

describe('navegación inferior', () => {
  it('«Mi casa» abre la casa guardada en lugar de crear otra', async () => {
    start(withHome());
    await click(button('Mi casa'));
    expect(window.location.hash).toBe('#/hogar?id=h1');
  });
});

describe('autoguardado de la casa', () => {
  it('conserva un cambio aunque se salga a mitad del recorrido', async () => {
    start(withHome(), '#/hogar?id=h1');
    await click(host.querySelector<HTMLElement>('[aria-label="Sumar: Cantidad de Nevera"]')!);
    await click(button('Inicio'));
    await wait(450);
    expect(stored().households).toHaveLength(1);
    expect(stored().households[0].appliances[0].quantity).toBe(2);
  });

  it('no crea una casa nueva sólo por mirar', async () => {
    start(createInitialState(), '#/hogar');
    await wait(450);
    expect(stored().households).toHaveLength(0);
  });
});

describe('explicación de potencia de equipos', () => {
  it('muestra el enlace a Aprender junto a ambas modalidades de consumo', async () => {
    start(withHome(), '#/hogar?id=h1&paso=1');
    await click([...host.querySelectorAll<HTMLButtonElement>('.gear-row__main')].find((b) => b.textContent?.includes('Nevera'))!);
    expect(button('¿Cómo encontrar o medir la potencia del equipo?')).toBeTruthy();
    await click(button('Etiqueta energética'));
    expect(button('¿Cómo encontrar o medir la potencia del equipo?')).toBeTruthy();
  });

  it('abre la explicación de potencia y conserva el contexto del equipo', async () => {
    start(withHome(), '#/hogar?id=h1&paso=1');
    await click([...host.querySelectorAll<HTMLButtonElement>('.gear-row__main')].find((b) => b.textContent?.includes('Nevera'))!);
    await click(button('¿Cómo encontrar o medir la potencia del equipo?'));
    expect(window.location.hash).toContain('#/aprender?tema=potencia&volver=');
    expect(decodeURIComponent(window.location.hash)).toContain('/hogar?id=h1&paso=1');
  });
});

describe('modalidad de etiqueta de equipos', () => {
  it('permite cambiar a etiqueta y navegar al tema conservando el hogar y el paso', async () => {
    start(withHome(), '#/hogar?id=h1&paso=1');
    await click([...host.querySelectorAll<HTMLButtonElement>('.gear-row__main')].find((b) => b.textContent?.includes('Nevera'))!);
    await click(button('Etiqueta energética'));
    expect(host.textContent).toContain('Consumo en la etiqueta');
    expect(host.textContent).toContain('Potencia instantánea conocida');
    await click(button('¿Cómo leer la etiqueta energética?'));
    expect(window.location.hash).toContain('#/aprender?tema=etiquetas&volver=');
    expect(decodeURIComponent(window.location.hash)).toContain('/hogar?id=h1&paso=1');
  });
});

describe('guardar ofertas', () => {
  it('cada oferta conserva sus equipos y el detalle abre esa oferta', async () => {
    start(withHome(), '#/oferta');
    await click(button('Comprobar esta oferta'));
    await click(button('Guardar'));
    await click(button('Inicio'));
    await click([...host.querySelectorAll<HTMLElement>('.menu-list button')].find((b) => b.textContent!.startsWith('Ya tengo una oferta'))!);

    const power = [...host.querySelectorAll<HTMLLabelElement>('label')].find((l) => l.textContent === 'Potencia por panel')!;
    const input = host.querySelector<HTMLInputElement>(`[id="${power.htmlFor}"]`)!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '300');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button('Comprobar esta oferta'));
    await click(button('Guardar y ver detalle'));
    await wait(450);

    const { installations, panels } = stored();
    expect(installations).toHaveLength(2);
    expect(installations.map((i) => panels.find((p) => p.id === i.panelId)?.powerW)).toEqual([550, 300]);
    expect(window.location.hash).toBe(`#/resultado?id=${installations[1].id}`);
  });
});

describe('kits recomendados', () => {
  it('propone un kit desde la casa guardada y lo evalúa con los consumos de su nivel', async () => {
    start(withHome(), '#/recomendar?hogar=h1');
    await wait(1500);
    const cards = host.querySelectorAll('section.block');
    expect(cards).toHaveLength(3);
    await click(cards[0].querySelector<HTMLElement>('button')!);
    await wait(450);

    const [installation] = stored().installations;
    expect(installation.recommendationTier).toBe('essential');
    expect(window.location.hash).toBe(`#/resultado?id=${installation.id}`);
    expect(host.textContent).toContain('Calculado sólo con');
  }, 30_000);
});
