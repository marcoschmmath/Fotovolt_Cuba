// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { AppProvider } from '../app/AppContext';
import { createInitialState, type AppState } from '../domain/persistence/storage';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../domain/household/types';
import { appliance } from './fixtures';

/** El asistente de sistema sigue como se dejó tras visitar «Aprender» desde sus enlaces rápidos. */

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
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.location.hash = '#/';
  window.scrollTo = () => {};
});
afterEach(() => {
  stop();
});

function stop() {
  act(() => root?.unmount());
  root = null;
  host?.remove();
}
async function start(hash: string) {
  window.localStorage.setItem(KEY, JSON.stringify(withHome()));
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
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
async function chooseOfferItem(kind: 'inversor' | 'batería' | 'panel', query: string, match: string) {
  const input = host.querySelector<HTMLInputElement>(`[aria-label="Buscar ${kind} por marca o modelo"]`)!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, query);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const item = [...host.querySelectorAll<HTMLButtonElement>(`button[aria-label^="Seleccionar ${kind}:"]`)]
    .find((candidate) => candidate.textContent?.includes(match))!;
  await click(item);
}
async function reachOfferPanelStep() {
  await chooseOfferItem('inversor', 'DEMO', 'Híbrido de prueba 3 kW / 48 V');
  await click(button('Continuar a batería'));
  await chooseOfferItem('batería', 'DEMO', 'Batería de prueba 4,8 kWh / 48 V');
  await click(button('Continuar a paneles'));
  await chooseOfferItem('panel', 'JA Solar', 'JAM72S30-550');
}
const click = async (element: HTMLElement) => {
  act(() => element.click());
  await wait(40);
  await act(() => vi.dynamicImportSettled());
};
const panelCount = () => {
  const label = [...host.querySelectorAll('label')].find((item) => item.textContent === 'Cantidad de paneles')!;
  return (document.getElementById(label.htmlFor) as HTMLInputElement).value;
};

describe('asistente de sistema y enlaces rápidos a Aprender', () => {
  const sumar = () => host.querySelector<HTMLElement>('[aria-label="Sumar: Cantidad de paneles"]')!;

  it('cada equipo enlaza con baterías, inversor y paneles y recuerda volver a Mi sistema', async () => {
    for (const label of ['¿Cómo interpretar la potencia de los paneles?', '¿Qué significan Wh y kWh en una batería?', '¿Cómo interpretar potencia nominal y pico?']) {
      await start('#/instalacion?hogar=h1');
      await click(button(label));
      expect(window.location.hash, label).toBe(`#/aprender?tema=sistema&desde=${encodeURIComponent('/instalacion?hogar=h1')}`);
      stop();
    }
  });

  it('al volver desde Aprender recupera lo que se había configurado', async () => {
    await start('#/instalacion?hogar=h1');
    for (let index = 0; index < 3; index += 1) await click(sumar());
    expect(panelCount()).toBe('3');
    await click(button('¿Cómo interpretar la potencia de los paneles?'));
    expect(host.querySelector('.learn-return')!.textContent).toContain('Mi sistema');
    await click([...host.querySelectorAll('button')].find((b) => b.textContent === 'Volver a Mi sistema')!);
    expect(window.location.hash).toBe('#/instalacion?hogar=h1');
    expect(panelCount()).toBe('3');
  });

  it('la flecha de volver de la barra superior también lo recupera', async () => {
    await start('#/instalacion?hogar=h1');
    await click(sumar());
    await click(sumar());
    await click(button('¿Cómo interpretar potencia nominal y pico?'));
    await click(host.querySelector<HTMLElement>('[aria-label="Volver"]')!);
    expect(panelCount()).toBe('2');
  });

  it('conserva los cambios del sistema al remontar la página, incluso al volver de Aprender', async () => {
    await start('#/instalacion?hogar=h1');
    await click(sumar());
    await click(button('¿Cómo interpretar la potencia de los paneles?'));
    await click(host.querySelector<HTMLElement>('[aria-label="Volver"]')!);
    expect(panelCount()).toBe('1');
    stop();
    await start('#/instalacion?hogar=h1');
    expect(panelCount()).toBe('1');
  });

  it('conserva un borrador de sistema aunque no se abra Aprender', async () => {
    await start('#/instalacion?hogar=h1');
    await click(sumar());
    stop();
    await start('#/instalacion?hogar=h1');
    expect(panelCount()).toBe('1');
  });

  it('conserva el paso y el borrador de paneles al cerrar y reabrir una oferta', async () => {
    await start('#/oferta');
    await reachOfferPanelStep();
    const panel = () => {
      const label = [...host.querySelectorAll('label')].find((item) => item.textContent === 'Cantidad de paneles')!;
      return document.getElementById(label.htmlFor) as HTMLInputElement;
    };
    const original = panel().value;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(panel(), '12');
      panel().dispatchEvent(new Event('input', { bubbles: true }));
      panel().blur();
    });
    expect(panel().value).not.toBe(original);
    stop();
    await start('#/oferta');
    expect(host.textContent).toContain('¿Qué paneles incluye?');
    expect(panel().value).toBe('12');
    expect(JSON.parse(window.localStorage.getItem(KEY)!).installations).toEqual([]);
  });

  it('al cambiar el inversor desde la revisión vuelve directamente y conserva batería y paneles', async () => {
    await start('#/oferta');
    await reachOfferPanelStep();
    await click(button('Revisar compatibilidad'));

    expect(host.textContent).toContain('Revisemos los equipos');
    expect(host.textContent).toContain('Batería de prueba 4,8 kWh / 48 V');
    expect(host.textContent).toContain('JAM72S30-550');

    await click(button('Cambiar inversor'));
    expect(host.textContent).toContain('¿Qué equipo principal te ofrecen?');
    await chooseOfferItem('inversor', 'Híbrido de prueba 1 kW / 24 V', 'Híbrido de prueba 1 kW / 24 V');

    expect(button('Volver a revisar compatibilidad')).toBeTruthy();
    await click(button('Volver a revisar compatibilidad'));

    // No obliga a repetir la batería ni los paneles y vuelve a calcular los límites.
    expect(host.textContent).toContain('Revisemos los equipos');
    expect(host.textContent).toContain('Híbrido de prueba 1 kW / 24 V');
    expect(host.textContent).toContain('Batería de prueba 4,8 kWh / 48 V');
    expect(host.textContent).toContain('JAM72S30-550');
    expect(host.textContent).toContain('Incompatible');
    expect(host.textContent).toContain('No continúes con esta combinación');
    expect(host.textContent).not.toContain('¿Qué batería incluye?');
    expect(host.textContent).not.toContain('¿Qué paneles incluye?');
  });

  it('sin visitar Aprender el asistente empieza con 0 paneles', async () => {
    await start('#/instalacion?hogar=h1');
    expect(panelCount()).toBe('0');
  });
});
