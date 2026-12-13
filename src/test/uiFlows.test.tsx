// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

async function start(state: AppState, hash = '#/') {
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
const stored = (): AppState => JSON.parse(window.localStorage.getItem(KEY)!);
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
const click = async (element: HTMLElement) => {
  act(() => element.click());
  await wait(30);
  await act(() => vi.dynamicImportSettled());
};
const withHome = (): AppState => ({ ...createInitialState(), households: [home], activeHouseholdId: 'h1' });

describe('recursos y administración en Inicio', () => {
  it.each([['Explorar catálogo', '#/equipos'], ['Contactar al instalador', '#/contacto']])('«%s» abre %s', async (label, hash) => {
    await start(withHome());
    await click(button(label));
    expect(window.location.hash).toBe(hash);
  });

  it('deja la administración al final y permite duplicar una casa', async () => {
    await start(withHome());
    const summary = [...host.querySelectorAll('summary')].find((node) => node.textContent === 'Administrar casas')!;
    const details = summary.closest('details')!;
    expect(details.previousElementSibling?.getAttribute('aria-labelledby')).toBe('home-commercial-title');
    expect(details.nextElementSibling).toBeNull();
    expect(details.open).toBe(false);
    await click(summary);
    expect(details.open).toBe(true);
    await click(button('Duplicar'));
    expect(details.textContent).toContain('Casa de prueba (copia)');
  });
});

describe('navegación inferior', () => {
  it('«Mi casa» abre la casa guardada en lugar de crear otra', async () => {
    await start(withHome());
    await click(button('Mi casa'));
    expect(window.location.hash).toBe('#/hogar?id=h1');
  });
});

describe('autoguardado de la casa', () => {
  it('conserva un cambio aunque se salga a mitad del recorrido', async () => {
    await start(withHome(), '#/hogar?id=h1');
    await click(host.querySelector<HTMLElement>('[aria-label="Sumar: Cantidad de Nevera"]')!);
    await click(button('Inicio'));
    await wait(450);
    expect(stored().households).toHaveLength(1);
    expect(stored().households[0].appliances[0].quantity).toBe(2);
  });

  it('no crea una casa nueva sólo por mirar', async () => {
    await start(createInitialState(), '#/hogar');
    await wait(450);
    expect(stored().households).toHaveLength(0);
  });
});

describe('guardar ofertas', () => {
  it('muestra una incompatibilidad de la oferta aunque falten otros datos', async () => {
    const state = withHome();
    state.households[0] = { ...home, appliances: home.appliances.map((item) => ({ ...item, voltage: 220 })) };
    await start(state, '#/oferta');
    await click([...host.querySelectorAll('button')].find((item) => item.textContent?.includes('Datos técnicos (opcional)'))!);
    const voltage = host.querySelector<HTMLSelectElement>('#offer-ac-voltage')!;
    act(() => {
      voltage.value = '110';
      voltage.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await click(button('Comprobar esta oferta'));
    expect(host.textContent).toContain('Incompatible');
    expect(host.textContent).toContain('Los equipos que funcionan con 220 V no se pueden usar con este inversor porque no tiene salida de 220 V.');
    expect(host.textContent).toContain('No verifica la recarga de la batería ni la autonomía para un segundo día');
  });

  it('cada oferta conserva sus equipos y el detalle abre esa oferta', async () => {
    await start(withHome(), '#/oferta');
    await click(button('Comprobar esta oferta'));
    await click(button('Guardar'));
    await click(button('Inicio'));
    await click(button('Ya tengo una oferta'));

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
  it('no ofrece kits si la vivienda todavía no tiene equipos', async () => {
    await start({ ...withHome(), households: [{ ...home, appliances: [] }] });
    expect(host.textContent).not.toContain('Recomiéndame un kit');
  });

  it('ofrece un kit justo después de los pasos y abre la recomendación de esa casa', async () => {
    await start(withHome());
    const workflow = host.querySelector('[aria-label="Tu simulación, paso a paso"]')!;
    const kit = button('Recomiéndame un kit');
    expect(workflow.nextElementSibling?.contains(kit)).toBe(true);
    await click(kit);
    expect(window.location.hash).toBe('#/recomendar?hogar=h1');
  });

  it('propone un kit desde la casa guardada y lo evalúa con los consumos de su nivel', async () => {
    await start(withHome(), '#/recomendar?hogar=h1');
    await wait(1500);
    const main = host.querySelector('.rec-kit--featured')!;
    expect(main.textContent).toContain('Lo imprescindible');
    await click(main.querySelector<HTMLElement>('button')!);
    await wait(450);

    const [installation] = stored().installations;
    expect(installation.recommendationTier).toBe('essential');
    expect(window.location.hash).toBe(`#/comprobar?id=${installation.id}&desde=%2Frecomendar%3Fhogar%3Dh1`);
    expect(host.textContent).toContain('Alcance evaluado: Lo imprescindible');
    expect(host.textContent).toContain('Electrodomésticos incluidos: Nevera.');
    expect(host.querySelector('.day-grid')).toBeNull();
    const hours = host.querySelector('select')!;
    expect(hours.value).toBe('3');
    await act(async () => {
      hours.value = '5';
      hours.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.textContent).toContain('Evaluación con 5 h de corriente al día.');
    const trace = () => host.querySelector('[aria-labelledby="result-trace-heading"]')!;
    expect(trace().querySelectorAll('svg[role="img"]')).toHaveLength(2);
    expect(trace().textContent).toContain('Hay corriente:');
    await click(button('Apagón de 24 h'));
    expect(trace().textContent).toContain('Sin red durante toda la simulación.');
    expect(trace().querySelectorAll('svg[role="img"]')).toHaveLength(2);
    await click(button('Abrir simulación animada'));
    expect(window.location.hash).toContain('escenario=blackout&red=5');
  }, 30_000);
});
