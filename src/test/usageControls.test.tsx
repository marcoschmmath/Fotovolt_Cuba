// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { AppProvider } from '../app/AppContext';
import { APPLIANCE_TEMPLATES, templateToAppliance } from '../domain/catalog/appliances';
import { createInitialState, type AppState } from '../domain/persistence/storage';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../domain/household/types';
import type { Appliance } from '../domain/core/types';

/** Controles de horario del equipo y valores resueltos de las comidas: lo que se ve es lo que se simula. */

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

const KEY = 'calculadora-solar-cuba:v7';
let root: Root | null = null;
let host: HTMLElement;

const equipment = (name: string, id: string, over: Partial<Appliance> = {}): Appliance => ({
  ...templateToAppliance(APPLIANCE_TEMPLATES.find((item) => item.name === name)!, id),
  voltage: 110,
  ...over,
});

function homeWith(appliances: Appliance[], mealMap: Record<string, string[]> = {}): AppState {
  const activities = defaultCookingActivities().map((activity) => ({ ...activity, applianceIds: mealMap[activity.id] ?? [] }));
  const home: HouseholdProfile = {
    id: 'h1', name: 'Casa de prueba',
    appliances: appliances.map((item) => ({ ...item, cookingMealIds: Object.entries(mealMap).filter(([, ids]) => ids.includes(item.id)).map(([meal]) => meal) })),
    cooking: { ...DEFAULT_COOKING }, activities, night: { essentialIds: [] },
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  };
  return { ...createInitialState(), households: [home], activeHouseholdId: 'h1' };
}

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
const openEditor = async () => {
  act(() => host.querySelector<HTMLElement>('.gear-row__main')!.click());
  await wait(40);
  await act(() => vi.dynamicImportSettled());
};
const hasField = (labelStart: string) => [...host.querySelectorAll('label')].some((item) => item.textContent?.trim().startsWith(labelStart));

describe('voltaje obligatorio por equipo', () => {
  it('exige elegir 110 V o 220 V antes de continuar', async () => {
    await start(homeWith([equipment('Nevera', 'a1', { voltage: null })]), '#/hogar?id=h1');
    await openEditor();
    expect(host.textContent).toContain('Voltaje de alimentación (obligatorio)');
    const blocked = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === 'Indica el voltaje de cada equipo');
    expect(blocked?.hasAttribute('disabled')).toBe(true);
    const voltage220 = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === '220 V');
    expect(voltage220).toBeDefined();
    act(() => voltage220!.click());
    await wait(40);
    const next = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === 'Continuar');
    expect(next?.hasAttribute('disabled')).toBe(false);
  });
});

describe('horario del equipo', () => {
  it('un equipo sin modelo de uso conserva el selector de franja «Cuándo lo usas»', async () => {
    await start(homeWith([{ ...equipment('Nevera', 'a1'), usage: undefined }]), '#/hogar?id=h1');
    await openEditor();
    expect(host.textContent).toContain('Cuándo lo usas');
  });

  it('los equipos con modelo de uso no muestran un selector que no hace nada', async () => {
    for (const name of ['Cafetera', 'Lavadora', 'Ventilador', 'Nevera']) {
      await start(homeWith([equipment(name, 'a1')]), '#/hogar?id=h1');
      await openEditor();
      expect(host.textContent, name).not.toContain('Cuándo lo usas');
      act(() => root?.unmount());
      host.remove();
    }
  });

  it('por uso y ciclo semanal piden la hora de uso', async () => {
    for (const name of ['Cafetera', 'Lavadora']) {
      await start(homeWith([equipment(name, 'a1')]), '#/hogar?id=h1');
      await openEditor();
      expect(hasField('Hora de uso'), name).toBe(true);
      act(() => root?.unmount());
      host.remove();
    }
  });

  it('sin usos adicionales, la comida fija el horario del equipo', async () => {
    await start(homeWith([equipment('Arrocera familiar', 'rice')], { lunch: ['rice'], dinner: ['rice'] }), '#/hogar?id=h1');
    await openEditor();
    expect(hasField('Hora de uso')).toBe(false);
    expect(host.textContent).toContain('La hora de uso la fijan las comidas');
  });

  it('permite ajustar la hora del uso que no está ligado a la comida', async () => {
    await start(homeWith([equipment('Arrocera familiar', 'rice')], { lunch: ['rice'] }), '#/hogar?id=h1');
    await openEditor();
    expect(hasField('Hora de los usos adicionales')).toBe(true);
  });
});

describe('comidas con equipos asociados', () => {
  it('muestran la potencia, la duración y la energía resueltas de sus equipos', async () => {
    await start(homeWith([equipment('Arrocera familiar', 'rice')], { lunch: ['rice'] }), '#/hogar?id=h1&paso=2');
    // Un uso va a la comida y el otro conserva el horario del equipo.
    expect(host.textContent).toContain('Con estos equipos: hasta 875 W durante unos 25 min (288 Wh por comida).');
  });

  it('un ciclo semanal asociado avisa de que reparte su consumo medio', async () => {
    await start(homeWith([equipment('Freidora de aire', 'fryer')], { lunch: ['fryer'] }), '#/hogar?id=h1&paso=2');
    expect(host.textContent).toContain('reparte su consumo medio del día');
  });
});
