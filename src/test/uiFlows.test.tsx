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

const KEY = 'calculadora-solar-cuba:v10';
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
const withHome = (): AppState => ({ ...createInitialState(), province: 'camaguey', households: [home], activeHouseholdId: 'h1' });

async function setSearch(kind: 'panel' | 'batería' | 'inversor', query: string) {
  const input = host.querySelector<HTMLInputElement>(`[aria-label="Buscar ${kind} por marca o modelo"]`)!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, query);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function chooseOfferCatalogItem(kind: 'panel' | 'batería' | 'inversor', query: string, match: string) {
  await setSearch(kind, query);
  const item = [...host.querySelectorAll<HTMLButtonElement>(`button[aria-label^="Seleccionar ${kind}:"]`)]
    .find((candidate) => candidate.textContent?.includes(match));
  if (!item) throw new Error(`No se encontró ${kind}: ${match}`);
  await click(item);
}

async function selectOfferModels(panelQuery = 'JA Solar', panelMatch = 'JAM72S30-550') {
  await chooseOfferCatalogItem('inversor', 'DEMO', 'Híbrido de prueba 3 kW / 48 V');
  await click(button('Continuar a batería'));
  await chooseOfferCatalogItem('batería', 'DEMO', 'Batería de prueba 4,8 kWh / 48 V');
  await click(button('Continuar a paneles'));
  await chooseOfferCatalogItem('panel', panelQuery, panelMatch);
  await click(button('Revisar compatibilidad'));
  await click(button('Continuar a tu casa'));
}
describe('recursos y administración en Inicio', () => {
  it.each([['Explorar catálogo', '#/equipos'], ['Contactar al instalador', '#/contacto']])('«%s» abre %s', async (label, hash) => {
    await start(withHome());
    await click(button(label));
    expect(window.location.hash).toBe(hash);
  });

  it('administra las viviendas desde el menú lateral y permite duplicar una casa', async () => {
    await start(withHome());
    expect(host.querySelector('[aria-label="Administrar viviendas"]')).toBeNull();
    await click(host.querySelector<HTMLButtonElement>('[aria-label="Abrir menú"]')!);
    const manager = host.querySelector<HTMLElement>('[aria-label="Administrar viviendas"]');
    expect(manager).not.toBeNull();
    expect(manager?.textContent).toContain('Administrar viviendas guardadas (1)');
    expect(manager?.textContent).toContain('Casa de prueba');
    await click(button('Duplicar'));
    expect(manager?.textContent).toContain('Casa de prueba (copia)');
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
  it('selecciona inversor, batería y paneles en pantallas separadas antes de la vivienda', async () => {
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
    expect(host.querySelector('main.app__body--offer')).toBeTruthy();
    expect(host.textContent).toContain('¿Qué equipo principal te ofrecen?');
    expect(host.querySelector('.stepper')?.getAttribute('aria-label')).toBe('Paso 1 de 5');
    expect(host.querySelector('[aria-label="Buscar batería por marca o modelo"]')).toBeNull();

    await chooseOfferCatalogItem('inversor', 'DEMO', 'Híbrido de prueba 3 kW / 48 V');
    await click(button('Continuar a batería'));
    expect(host.textContent).toContain('¿Qué batería incluye?');
    expect(host.querySelector('[aria-label="Buscar panel por marca o modelo"]')).toBeNull();

    await chooseOfferCatalogItem('batería', 'DEMO', 'Batería de prueba 4,8 kWh / 48 V');
    await click(button('Continuar a paneles'));
    expect(host.textContent).toContain('¿Qué paneles incluye?');

    await chooseOfferCatalogItem('panel', 'JA Solar', 'JAM72S30-550');
    await click(button('Revisar compatibilidad'));
    expect(host.textContent).toContain('Compatibilidad eléctrica');
    await click(button('Continuar a tu casa'));
    const picker = [...host.querySelectorAll<HTMLButtonElement>('.pick')];
    expect(picker.find((item) => item.textContent?.includes('Nevera'))?.getAttribute('aria-pressed')).toBe('true');
    expect(picker.find((item) => item.textContent?.includes('Televisión'))?.getAttribute('aria-pressed')).toBe('false');
    expect(host.textContent).toContain('Vivienda de referencia');
  });

  it('permite introducir manualmente un equipo que no aparece en el catálogo', async () => {
    await start(withHome(), '#/oferta');
    await click(button('No aparece: introducir inversor manualmente'));
    expect(host.textContent).toContain('Entrada manual');
    expect(host.querySelector('input[placeholder="Ej.: Deye"]')).toBeTruthy();
    expect(host.querySelector('input[placeholder="Modelo o referencia"]')).toBeTruthy();
    expect([...host.querySelectorAll('label')].some((label) => label.textContent === 'Potencia continua')).toBe(true);
  });

  it('sin vivienda guardada propone los equipos esenciales como punto de partida', async () => {
    await start(createInitialState(), '#/oferta');
    await selectOfferModels();
    expect(host.textContent).toContain('Nevera');
    expect(host.textContent).toContain('Ventilador');
    expect(host.textContent).toContain('Bombillas LED');
    expect(host.querySelectorAll('.pick[aria-pressed="true"]').length).toBeGreaterThanOrEqual(4);
  });

  it('detiene el recorrido antes de pedir la vivienda si inversor y batería tienen tensiones incompatibles', async () => {
    await start(withHome(), '#/oferta');
    await chooseOfferCatalogItem('inversor', 'DEMO', 'Híbrido de prueba 3 kW / 48 V');
    await click(button('Continuar a batería'));
    await chooseOfferCatalogItem('batería', 'DEMO', 'Batería de prueba 4,8 kWh / 48 V');
    await click(button('Continuar a paneles'));
    expect(host.textContent).toContain('¿Qué paneles incluye?');
  });
});
