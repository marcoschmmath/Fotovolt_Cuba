// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

const KEY = 'calculadora-solar-cuba:v6';
let root: Root | null = null;
let host: HTMLElement;

const equipment = (name: string, id: string, over: Partial<Appliance> = {}): Appliance => ({
  ...templateToAppliance(APPLIANCE_TEMPLATES.find((item) => item.name === name)!, id),
  ...over,
});

function homeWith(appliances: Appliance[], mealMap: Record<string, string[]> = {}): AppState {
  const activities = defaultCookingActivities().map((activity) => ({ ...activity, applianceIds: mealMap[activity.id] ?? [] }));
  const home: HouseholdProfile = {
    id: 'h1', name: 'Casa de prueba',
    appliances: appliances.map((item) => ({ ...item, cookingMealIds: Object.entries(mealMap).filter(([, ids]) => ids.includes(item.id)).map(([meal]) => meal) })),
    cooking: { ...DEFAULT_COOKING }, activities, night: { essentialIds: [] }, voltage: 'both',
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

function start(state: AppState, hash: string) {
  window.localStorage.setItem(KEY, JSON.stringify(state));
  window.location.hash = hash;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(createElement(AppProvider, null, createElement(App))));
}
const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const openEditor = async () => {
  act(() => host.querySelector<HTMLElement>('.gear-row__main')!.click());
  await wait(40);
};
const hasField = (labelStart: string) => [...host.querySelectorAll('label')].some((item) => item.textContent?.trim().startsWith(labelStart));

describe('horario del equipo', () => {
  it('un equipo sin modelo de uso conserva el selector de franja «Cuándo lo usas»', async () => {
    start(homeWith([{ ...equipment('Nevera', 'a1'), usage: undefined }]), '#/hogar?id=h1');
    await openEditor();
    expect(host.textContent).toContain('Cuándo lo usas');
  });

  it('los equipos con modelo de uso no muestran un selector que no hace nada', async () => {
    for (const name of ['Cafetera', 'Lavadora', 'Ventilador', 'Nevera']) {
      start(homeWith([equipment(name, 'a1')]), '#/hogar?id=h1');
      await openEditor();
      expect(host.textContent, name).not.toContain('Cuándo lo usas');
      act(() => root?.unmount());
      host.remove();
    }
  });

  it('por uso y ciclo semanal piden la hora de uso', async () => {
    for (const name of ['Cafetera', 'Lavadora']) {
      start(homeWith([equipment(name, 'a1')]), '#/hogar?id=h1');
      await openEditor();
      expect(hasField('Hora de uso'), name).toBe(true);
      act(() => root?.unmount());
      host.remove();
    }
  });

  it('si el equipo está asociado a una comida, la hora la fija la comida', async () => {
    start(homeWith([equipment('Arrocera familiar', 'rice')], { lunch: ['rice'] }), '#/hogar?id=h1');
    await openEditor();
    expect(hasField('Hora de uso')).toBe(false);
    expect(host.textContent).toContain('La hora de uso la fijan las comidas');
  });
});

describe('comidas con equipos asociados', () => {
  it('muestran la potencia, la duración y la energía resueltas de sus equipos', () => {
    start(homeWith([equipment('Arrocera familiar', 'rice')], { lunch: ['rice'] }), '#/hogar?id=h1&paso=2');
    expect(host.textContent).toContain('Con estos equipos: hasta');
    expect(host.textContent).toContain('21 min');
  });

  it('un ciclo semanal asociado avisa de que reparte su consumo medio', () => {
    start(homeWith([equipment('Freidora de aire', 'fryer')], { lunch: ['fryer'] }), '#/hogar?id=h1&paso=2');
    expect(host.textContent).toContain('reparte su consumo medio del día');
  });
});
