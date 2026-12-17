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
  window.sessionStorage.clear();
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

async function selectFirstOfferCatalogItems() {
  for (const kind of ['panel', 'batería', 'inversor']) {
    const option = host.querySelector<HTMLButtonElement>(`button[aria-label^="Seleccionar ${kind}:"]`);
    if (!option) throw new Error(`No hay una opción de catálogo para ${kind}`);
    await click(option);
  }
}

describe('recursos y administración en Inicio', () => {
  it.each([['Explorar catálogo', '#/equipos'], ['Contactar al instalador', '#/contacto']])('«%s» abre %s', async (label, hash) => {
    await start(withHome());
    await click(button(label));
    expect(window.location.hash).toBe(hash);
  });

  it('deja la administración al final y permite duplicar una casa', async () => {
    await start(withHome());
    const summary = [...host.querySelectorAll('summary')].find((node) => node.textContent?.startsWith('Administrar viviendas guardadas'))!;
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
  it('primero introduce la oferta y luego parte de los equipos mínimos de la vivienda', async () => {
    const state = withHome();
    state.households[0] = {
      ...home,
      appliances: [
        appliance({ id: 'fridge', name: 'Nevera', priority: 'critical', powerW: 150 }),
        appliance({ id: 'tv', name: 'Televisión', priority: 'discretionary', powerW: 100 }),
      ],
      night: { essentialIds: ['fridge'] },
    };
    await start(state, '#/oferta');

    expect(host.textContent).toContain('¿Qué incluye la oferta?');
    expect(host.querySelector('#offer-household')).toBeNull();
    const panelSearch = host.querySelector<HTMLInputElement>('[aria-label="Buscar panel por marca o modelo"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(panelSearch, 'Trina');
      panelSearch.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click([...host.querySelectorAll<HTMLButtonElement>('button[aria-label^="Seleccionar panel:"]')].find((item) => item.textContent?.includes('Trina Solar'))!);
    await click(host.querySelector<HTMLButtonElement>('button[aria-label^="Seleccionar batería:"]')!);
    await click(host.querySelector<HTMLButtonElement>('button[aria-label^="Seleccionar inversor:"]')!);
    expect(host.textContent).toContain('TSM-500 NEG18RC.27');
    expect(host.textContent).toContain('500 W');
    await click(button('Continuar'));

    const picker = [...host.querySelectorAll<HTMLButtonElement>('.pick')];
    const fridge = picker.find((item) => item.textContent?.includes('Nevera'))!;
    const tv = picker.find((item) => item.textContent?.includes('Televisión'))!;
    expect(fridge.getAttribute('aria-pressed')).toBe('true');
    expect(tv.getAttribute('aria-pressed')).toBe('false');
    expect(host.textContent).toContain('Vivienda de referencia');
  });

  it('sin vivienda guardada propone los equipos esenciales como punto de partida', async () => {
    await start(createInitialState(), '#/oferta');
    await selectFirstOfferCatalogItems();
    await click(button('Continuar'));
    expect(host.textContent).toContain('Nevera');
    expect(host.textContent).toContain('Ventilador');
    expect(host.textContent).toContain('Bombillas LED');
    expect(host.querySelectorAll('.pick[aria-pressed="true"]').length).toBeGreaterThanOrEqual(4);
  });


  it('muestra una incompatibilidad de la oferta aunque falten otros datos', async () => {
    const state = withHome();
    state.households[0] = { ...home, appliances: home.appliances.map((item) => ({ ...item, voltage: 220 })) };
    await start(state, '#/oferta');
    await selectFirstOfferCatalogItems();
    await click([...host.querySelectorAll('button')].find((item) => item.textContent?.includes('Datos técnicos adicionales (opcional)'))!);
    const voltage = host.querySelector<HTMLSelectElement>('#offer-ac-voltage')!;
    act(() => {
      voltage.value = '110';
      voltage.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await click(button('Continuar'));
    expect(host.textContent).toContain('En tu casa');
    await click(button('Comprobar oferta'));
    expect(host.textContent).toContain('Incompatible');
    expect(host.textContent).toContain('Los equipos que funcionan con 220 V no se pueden usar con este inversor porque no tiene salida de 220 V.');
    expect(host.textContent).toContain('No verifica la recarga de la batería ni la autonomía para un segundo día');
  });

  it('cada oferta conserva sus equipos del catálogo y el detalle abre esa oferta', async () => {
    await start(withHome(), '#/oferta');
    const panelSearch = host.querySelector<HTMLInputElement>('[aria-label="Buscar panel por marca o modelo"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(panelSearch, 'Trina');
      panelSearch.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click([...host.querySelectorAll<HTMLButtonElement>('button[aria-label^="Seleccionar panel:"]')].find((item) => item.textContent?.includes('Trina'))!);
    await click(host.querySelector<HTMLButtonElement>('button[aria-label^="Seleccionar batería:"]')!);
    await click(host.querySelector<HTMLButtonElement>('button[aria-label^="Seleccionar inversor:"]')!);
    await click(button('Continuar'));
    await click(button('Comprobar oferta'));
    await click(button('Guardar'));
    await click(button('Inicio'));
    await click(host.querySelector<HTMLButtonElement>('[aria-label="Abrir menú"]')!);
    await click([...host.querySelectorAll<HTMLButtonElement>('.mobile-drawer__item')].find((item) => item.textContent?.includes('Revisar una oferta'))!);

    const secondPanelSearch = host.querySelector<HTMLInputElement>('[aria-label="Buscar panel por marca o modelo"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(secondPanelSearch, 'JA Solar');
      secondPanelSearch.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click([...host.querySelectorAll<HTMLButtonElement>('button[aria-label^="Seleccionar panel:"]')].find((item) => item.textContent?.includes('550'))!);
    await click(host.querySelector<HTMLButtonElement>('button[aria-label^="Seleccionar batería:"]')!);
    await click(host.querySelector<HTMLButtonElement>('button[aria-label^="Seleccionar inversor:"]')!);
    await click(button('Continuar'));
    await click(button('Comprobar oferta'));
    await click(button('Guardar y ver detalle'));
    await wait(450);

    const { installations, panels } = stored();
    expect(installations).toHaveLength(2);
    expect(installations.map((i) => panels.find((p) => p.id === i.panelId)?.powerW)).toEqual([500, 550]);
    expect(panels.some((item) => item.brand === 'Trina Solar' && item.model.includes('TSM-500'))).toBe(true);
    expect(panels.some((item) => item.brand === 'JA Solar' && item.powerW === 550)).toBe(true);
    expect(installations.every((item) => item.householdProfileId !== 'h1')).toBe(true);
    expect(stored().households.find((item) => item.id === 'h1')?.appliances).toHaveLength(1);
    expect(window.location.hash).toBe(`#/resultado?id=${installations[1].id}`);
  });
    await click(button('Continuar'));
    await click(button('Comprobar oferta'));
    await click(button('Guardar y ver detalle'));
    await wait(450);

    const { installations, panels } = stored();
    expect(installations).toHaveLength(2);
    expect(installations.map((i) => panels.find((p) => p.id === i.panelId)?.powerW)).toEqual([550, 300]);
    expect(installations.every((item) => item.householdProfileId !== 'h1')).toBe(true);
    expect(stored().households.find((item) => item.id === 'h1')?.appliances).toHaveLength(1);
    expect(window.location.hash).toBe(`#/resultado?id=${installations[1].id}`);
  });
});

describe('kits recomendados', () => {
  it('recupera el acceso directo «Ya tengo una oferta» desde Inicio', async () => {
    await start(withHome());
    expect(button('Ya tengo una oferta')).toBeTruthy();
    await click(button('Ya tengo una oferta'));
    expect(window.location.hash).toBe('#/oferta');
  });

  it('Inicio tiene una sola acción principal y reutiliza la vivienda guardada', async () => {
    await start(withHome());
    expect(host.querySelectorAll('.home-hero__cta')).toHaveLength(1);
    expect(button('Ver kits para esta vivienda')).toBeTruthy();
    await click(button('Ver kits para esta vivienda'));
    expect(window.location.hash).toBe('#/recomendar?hogar=h1');
  });

  it('propone un kit desde la casa guardada y lo evalúa con los consumos de su nivel', async () => {
    const state = withHome();
    state.households[0] = {
      ...home,
      appliances: [
        ...home.appliances,
        appliance({ id: 'a2', name: 'Bomba', voltage: 110, powerW: 250, hoursPerDay: 12, schedule: 'day', priority: 'critical' }),
      ],
      night: { essentialIds: ['a1'] },
    };
    await start(state, '#/recomendar?hogar=h1');
    await wait(1500);
    const main = host.querySelector('.rec-kit--featured')!;
    expect(main.textContent).toContain('Lo esencial');
    await click(main.querySelector<HTMLElement>('button')!);
    await wait(450);

    const [installation] = stored().installations;
    expect(installation.recommendationTier).toBe('essential');
    expect(window.location.hash).toBe(`#/comprobar?id=${installation.id}&desde=%2Frecomendar%3Fhogar%3Dh1`);
    expect(host.textContent).toContain('Ajusta los equipos de tu casa');
    expect(host.textContent).toContain('Ajusta los equipos de tu casa');
    expect(host.textContent).toContain('consumos medios');
    expect(host.textContent).toContain('110 V');
    expect(host.textContent).toContain('220 V');
    expect(host.textContent).toContain('Nevera');
    expect(button('Comprobar este kit')).toBeDefined();
    expect(stored().households[0].appliances).toHaveLength(2);
  }, 30_000);
});
