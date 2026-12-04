// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { AppProvider } from '../app/AppContext';
import { createInitialState, type AppState } from '../domain/persistence/storage';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../domain/household/types';
import { LESSONS } from '../screens/learn/lessons';
import { fmt, fmtW } from '../ui/components';
import { appliance } from './fixtures';

/** Recorridos de la pantalla «Aprender»: acceso, ejemplos interactivos y salida. */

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
const withHome = (): AppState => ({ ...createInitialState(), households: [home], activeHouseholdId: 'h1' });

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
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
const click = async (element: HTMLElement) => {
  act(() => element.click());
  await wait(30);
};

/** Cambia un control controlado por React (el setter nativo evita que React ignore el cambio). */
function setControl(element: HTMLInputElement | HTMLSelectElement, value: string, eventName: 'input' | 'change') {
  const proto = element instanceof window.HTMLSelectElement ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  act(() => {
    setter.call(element, value);
    element.dispatchEvent(new window.Event(eventName, { bubbles: true }));
  });
}

const section = (id: string) => host.querySelector<HTMLElement>(`section[aria-labelledby="${id}"]`)!;
const ranges = (id: string) => [...section(id).querySelectorAll<HTMLInputElement>('input[type="range"]')];
const outcome = (id: string) => {
  const box = section(id).querySelector('.learn-result')!;
  return { value: box.querySelector('strong')!.textContent, detail: box.querySelector('span')?.textContent ?? '' };
};
const loadCheckbox = (name: string) =>
  [...section('calc-inversor').querySelectorAll<HTMLLabelElement>('label')].find((label) => label.textContent?.includes(name))!.querySelector<HTMLInputElement>('input')!;

describe('acceso desde Inicio', () => {
  it('muestra la tarjeta «Aprende lo básico» (versión móvil y de escritorio)', () => {
    start(withHome());
    const promos = [...host.querySelectorAll('.learn-promo')];
    expect(promos).toHaveLength(2);
    expect(promos.some((promo) => promo.classList.contains('learn-promo--phone'))).toBe(true);
    expect(promos.some((promo) => promo.classList.contains('learn-promo--desktop'))).toBe(true);
    for (const promo of promos) expect(promo.textContent).toContain('Aprende lo básico');
  });

  it('también aparece sin ninguna casa guardada', () => {
    start(createInitialState());
    expect(host.querySelectorAll('.learn-promo')).toHaveLength(2);
  });

  it('abre la pantalla Aprender', async () => {
    start(withHome());
    await click(host.querySelector<HTMLElement>('.learn-promo--phone')!);
    expect(window.location.hash).toBe('#/aprender');
  });
});

describe('pantalla Aprender', () => {
  it('muestra el título, el recorrido de la energía y todas las lecciones', () => {
    start(withHome(), '#/aprender');
    expect(host.querySelector('h1')?.textContent).toBe('La electricidad, sin complicaciones');
    expect(host.querySelectorAll('.learn-chain li')).toHaveLength(4);
    expect(host.querySelector('.topbar__page-title')?.textContent).toBe('Aprender');
    expect(host.querySelectorAll('details.lesson')).toHaveLength(LESSONS.length);
    for (const lesson of LESSONS) expect(host.textContent).toContain(lesson.title);
  });

  it('mantiene «Inicio» marcado en la barra inferior', () => {
    start(withHome(), '#/aprender');
    const current = host.querySelector('.bottom-nav [aria-current="page"]');
    expect(current?.textContent).toContain('Inicio');
  });

  it('el botón «Volver» regresa al inicio', async () => {
    start(withHome(), '#/aprender');
    await click(host.querySelector<HTMLElement>('[aria-label="Volver"]')!);
    expect(window.location.hash).toBe('#/');
  });

  it('incluye el aviso de seguridad', () => {
    start(withHome(), '#/aprender');
    expect(host.textContent).toContain('La seguridad es lo primero');
  });
});

describe('conversor de etiquetas energéticas', () => {
  it('convierte 365 kWh/año en 1 kWh/día', () => {
    start(withHome(), '#/aprender?tema=etiquetas');
    expect(outcome('calc-etiqueta').value).toBe(`${fmt(1, 3)} kWh/día`);
  });

  it('convierte 30 kWh/mes en aproximadamente 0,986 kWh/día', () => {
    start(withHome(), '#/aprender?tema=etiquetas');
    const sectionElement = section('calc-etiqueta');
    setControl(sectionElement.querySelector<HTMLInputElement>('input[name="label-value"]')!, '30', 'input');
    setControl(sectionElement.querySelector<HTMLSelectElement>('select[name="label-period"]')!, 'month', 'change');
    expect(outcome('calc-etiqueta').value).toBe(`${fmt(30 / (365 / 12), 3)} kWh/día`);
  });
});

describe('navegación contextual', () => {
  it('el botón Volver conserva el hogar y el paso original', async () => {
    const volver = '/hogar?id=h1&paso=2';
    start(withHome(), `#/aprender?tema=etiquetas&volver=${encodeURIComponent(volver)}`);
    await click(host.querySelector<HTMLElement>('[aria-label="Volver"]')!);
    expect(window.location.hash).toBe(`#${volver}`);
  });

  it('rechaza volver fuera de las rutas conocidas', async () => {
    start(withHome(), '#/aprender?tema=etiquetas&volver=https%3A%2F%2Fexample.com');
    await click(host.querySelector<HTMLElement>('[aria-label="Volver"]')!);
    expect(window.location.hash).toBe('#/');
  });
});

describe('ejemplo: ¿cuánta energía gasta un equipo?', () => {
  it('parte de 100 W durante 5 h = 0,50 kWh', () => {
    start(withHome(), '#/aprender');
    expect(outcome('calc-energia').value).toBe(`${fmt(0.5, 2)} kWh`);
    expect(outcome('calc-energia').detail).toBe(`${fmt(500, 0)} Wh`);
  });

  it('se recalcula al mover la potencia y el tiempo', () => {
    start(withHome(), '#/aprender');
    const [power, hours] = ranges('calc-energia');
    setControl(power, '1000', 'input');
    expect(outcome('calc-energia').value).toBe(`${fmt(5, 2)} kWh`);
    setControl(hours, '0', 'input');
    expect(outcome('calc-energia').value).toBe(`${fmt(0, 2)} kWh`);
  });
});

describe('ejemplo: ¿cuánto dura una batería?', () => {
  it('parte de 1 kWh a 100 W = 10 h', () => {
    start(withHome(), '#/aprender');
    expect(outcome('calc-duracion').value).toBe(`${fmt(10, 1)} h`);
  });

  it('con el doble de potencia dura la mitad', () => {
    start(withHome(), '#/aprender');
    setControl(ranges('calc-duracion')[1], '200', 'input');
    expect(outcome('calc-duracion').value).toBe(`${fmt(5, 1)} h`);
  });

  it('con más energía dura más', () => {
    start(withHome(), '#/aprender');
    setControl(ranges('calc-duracion')[0], '5', 'input');
    expect(outcome('calc-duracion').value).toBe(`${fmt(50, 1)} h`);
  });
});

describe('ejemplo: mismos Ah, distinta energía', () => {
  it('parte de 100 Ah a 51,2 V = 5,12 kWh nominales', () => {
    start(withHome(), '#/aprender');
    expect(outcome('calc-ah').value).toBe(`${fmt(5.12, 2)} kWh`);
    expect(outcome('calc-ah').detail).toContain(`${fmt(3.69, 2)} kWh`);
  });

  it('cambiar el voltaje cambia la energía aunque los Ah sean los mismos', () => {
    start(withHome(), '#/aprender');
    const select = section('calc-ah').querySelector('select')!;
    setControl(select, '25.6', 'change');
    expect(outcome('calc-ah').value).toBe(`${fmt(2.56, 2)} kWh`);
    setControl(select, '12.8', 'change');
    expect(outcome('calc-ah').value).toBe(`${fmt(1.28, 2)} kWh`);
  });

  it('cambiar los Ah escala la energía', () => {
    start(withHome(), '#/aprender');
    setControl(ranges('calc-ah')[0], '200', 'input');
    expect(outcome('calc-ah').value).toBe(`${fmt(10.24, 2)} kWh`);
  });

  it('el título no promete 100 Ah fijos', () => {
    start(withHome(), '#/aprender');
    expect(section('calc-ah').querySelector('h2')?.textContent).not.toContain('100 Ah');
  });
});

describe('ejemplo: ¿qué puedo conectar a un inversor de 5 kW?', () => {
  it('parte con olla, hornilla y aire marcados: 3,70 kW dentro del límite', () => {
    start(withHome(), '#/aprender');
    const checked = [...section('calc-inversor').querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].filter((box) => box.checked);
    expect(checked).toHaveLength(3);
    expect(outcome('calc-inversor').value).toBe(`${fmtW(3700)} / ${fmtW(5000)}`);
    expect(outcome('calc-inversor').detail).toContain('Dentro del límite nominal');
  });

  it('avisa cuando se supera el límite y vuelve a la normalidad al desmarcar', () => {
    start(withHome(), '#/aprender');
    act(() => loadCheckbox('Calentador de agua').click());
    expect(outcome('calc-inversor').value).toBe(`${fmtW(5200)} / ${fmtW(5000)}`);
    expect(outcome('calc-inversor').detail).toContain('Supera el límite');
    act(() => loadCheckbox('Calentador de agua').click());
    expect(outcome('calc-inversor').detail).toContain('Dentro del límite');
  });

  it('con todo desmarcado la potencia es 0 W', () => {
    start(withHome(), '#/aprender');
    for (const name of ['Olla Reina', 'Hornilla eléctrica', 'Aire acondicionado']) act(() => loadCheckbox(name).click());
    expect(outcome('calc-inversor').value).toBe(`${fmtW(0)} / ${fmtW(5000)}`);
  });
});

describe('botón «Diseñar mi sistema»', () => {
  it('continúa la casa guardada en lugar de crear otra', async () => {
    start(withHome(), '#/aprender');
    await click(button('Diseñar mi sistema'));
    expect(window.location.hash).toBe('#/hogar?id=h1');
  });

  it('sin casas guardadas abre el asistente de casa y no crea nada por mirar', async () => {
    start(createInitialState(), '#/aprender');
    await click(button('Diseñar mi sistema'));
    expect(window.location.hash).toBe('#/hogar');
    await wait(450);
    expect(JSON.parse(window.localStorage.getItem(KEY)!).households).toHaveLength(0);
  });
});
