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

  it('conserva el borrador de oferta sin guardarlo como instalación', async () => {
    await start('#/oferta');
    const panel = () => host.querySelector<HTMLInputElement>(`input[id="${[...host.querySelectorAll('label')].find((label) => label.textContent === 'Cantidad de paneles')!.htmlFor}"]`)!;
    const original = panel().value;
    act(() => {
      const input = panel();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '12');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    expect(panel().value).not.toBe(original);
    stop();
    await start('#/oferta');
    expect(panel().value).toBe('12');
    expect(JSON.parse(window.localStorage.getItem(KEY)!).installations).toEqual([]);
  });

  it('sin visitar Aprender el asistente empieza con 0 paneles', async () => {
    await start('#/instalacion?hogar=h1');
    expect(panelCount()).toBe('0');
  });
});
