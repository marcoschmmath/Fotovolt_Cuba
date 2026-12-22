// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { AppProvider } from '../app/AppContext';
import { createInitialState, type AppState } from '../domain/persistence/storage';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../domain/household/types';
import { fmt, fmtW } from '../ui/components';
import { appliance } from './fixtures';

/** Recorridos de la pantalla «Aprender»: acceso, ejemplos interactivos y salida. */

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
const withHome = (): AppState => ({ ...createInitialState(), province: 'camaguey', households: [home], activeHouseholdId: 'h1' });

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
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
const click = async (element: HTMLElement) => {
  act(() => element.click());
  await wait(30);
  await act(() => vi.dynamicImportSettled());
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

const learnEntries = () => [...host.querySelectorAll('button')].filter((entry) => entry.textContent?.trim() === 'Aprender lo básico');

describe('acceso desde Inicio', () => {
  it('muestra la tarjeta «Aprender lo básico» (versión móvil y de escritorio)', async () => {
    await start(withHome());
    const promos = learnEntries();
    expect(promos).toHaveLength(1);
    expect(promos[0].textContent).toContain('Aprender lo básico');
  });

  it('también aparece sin ninguna casa guardada', async () => {
    await start(createInitialState());
    expect(learnEntries()).toHaveLength(1);
  });

  it('abre la pantalla Aprender', async () => {
    await start(withHome());
    await click(learnEntries()[0]);
    expect(window.location.hash).toBe('#/aprender');
  });
});

describe('pantalla Aprender', () => {
  it('muestra un índice breve sin cargar todas las lecciones', async () => {
    await start(withHome(), '#/aprender');
    expect(host.querySelector('h1')?.textContent).toBe('Entiende tu sistema solar, paso a paso');
    expect(host.querySelector('.topbar__page-title')?.textContent).toBe('Aprender');
    expect(host.querySelectorAll('.learn-index__item')).toHaveLength(4);
    expect(host.querySelectorAll('section.learn-topic')).toHaveLength(0);
    expect(host.querySelectorAll('.learn-article')).toHaveLength(2);
    expect(host.querySelector('.learn-next-step')).toBeTruthy();
  });

  it('al elegir un tema carga solo sus lecciones y conserva la ruta en el hash', async () => {
    await start(withHome(), '#/aprender');
    await click(host.querySelectorAll<HTMLButtonElement>('.learn-index__item')[1]);
    expect(window.location.hash).toBe('#/aprender?tema=basico');
    expect(host.querySelectorAll('section.learn-topic')).toHaveLength(1);
    expect(host.querySelector('#tema-basico')).toBeTruthy();
    expect(host.textContent).toContain('Potencia (W y kW)');
    expect(host.textContent).not.toContain('Consumo por año, por mes y por día');
  });

  it('el tema del sistema conserva la secuencia visual y sus calculadoras', async () => {
    await start(withHome(), '#/aprender?tema=sistema');
    expect(host.querySelectorAll('.learn-chain li')).toHaveLength(4);
    expect(section('calc-ah')).toBeTruthy();
    expect(section('calc-inversor')).toBeTruthy();
  });

  it('mantiene Aprender accesible sin añadirlo a la barra inferior', async () => {
    await start(withHome(), '#/aprender');
    expect(document.querySelector('.bottom-nav [aria-current="page"]')).toBeNull();
    expect([...document.querySelectorAll('.bottom-nav button')].map((button) => button.textContent?.trim()))
      .toEqual(['Inicio', 'Kits', 'Equipos', 'Instalador']);
    expect(host.querySelector('.topbar__nav')?.textContent).toContain('Aprender');
  });

  it('el botón «Volver» regresa al inicio', async () => {
    await start(withHome(), '#/aprender');
    await click(host.querySelector<HTMLElement>('[aria-label="Volver"]')!);
    expect(window.location.hash).toBe('#/');
  });

  it('incluye el aviso de seguridad', async () => {
    await start(withHome(), '#/aprender');
    expect(host.textContent).toContain('La seguridad es lo primero');
  });
});

describe('ejemplo: ¿cuánta energía gasta un equipo?', () => {
  it('parte de 100 W durante 5 h = 0,50 kWh', async () => {
    await start(withHome(), '#/aprender?tema=basico');
    expect(outcome('calc-energia').value).toBe(`${fmt(0.5, 2)} kWh`);
    expect(outcome('calc-energia').detail).toBe(`${fmt(500, 0)} Wh`);
  });

  it('se recalcula al mover la potencia y el tiempo', async () => {
    await start(withHome(), '#/aprender?tema=basico');
    const [power, hours] = ranges('calc-energia');
    setControl(power, '1000', 'input');
    expect(outcome('calc-energia').value).toBe(`${fmt(5, 2)} kWh`);
    setControl(hours, '0', 'input');
    expect(outcome('calc-energia').value).toBe(`${fmt(0, 2)} kWh`);
  });
});

describe('ejemplo: ¿cuánto dura una batería?', () => {
  it('parte de 1 kWh a 100 W = 10 h', async () => {
    await start(withHome(), '#/aprender?tema=uso');
    expect(outcome('calc-duracion').value).toBe(`${fmt(10, 1)} h`);
  });

  it('con el doble de potencia dura la mitad', async () => {
    await start(withHome(), '#/aprender?tema=uso');
    setControl(ranges('calc-duracion')[1], '200', 'input');
    expect(outcome('calc-duracion').value).toBe(`${fmt(5, 1)} h`);
  });

  it('con más energía dura más', async () => {
    await start(withHome(), '#/aprender?tema=uso');
    setControl(ranges('calc-duracion')[0], '5', 'input');
    expect(outcome('calc-duracion').value).toBe(`${fmt(50, 1)} h`);
  });
});

describe('ejemplo: mismos Ah, distinta energía', () => {
  it('parte de 100 Ah a 51,2 V = 5,12 kWh nominales', async () => {
    await start(withHome(), '#/aprender?tema=sistema');
    expect(outcome('calc-ah').value).toBe(`${fmt(5.12, 2)} kWh`);
    expect(outcome('calc-ah').detail).toContain(`${fmt(3.69, 2)} kWh`);
  });

  it('cambiar el voltaje cambia la energía aunque los Ah sean los mismos', async () => {
    await start(withHome(), '#/aprender?tema=sistema');
    const select = section('calc-ah').querySelector('select')!;
    setControl(select, '25.6', 'change');
    expect(outcome('calc-ah').value).toBe(`${fmt(2.56, 2)} kWh`);
    setControl(select, '12.8', 'change');
    expect(outcome('calc-ah').value).toBe(`${fmt(1.28, 2)} kWh`);
  });

  it('cambiar los Ah escala la energía', async () => {
    await start(withHome(), '#/aprender?tema=sistema');
    setControl(ranges('calc-ah')[0], '200', 'input');
    expect(outcome('calc-ah').value).toBe(`${fmt(10.24, 2)} kWh`);
  });

  it('el título no promete 100 Ah fijos', async () => {
    await start(withHome(), '#/aprender?tema=sistema');
    expect(section('calc-ah').querySelector('h3')?.textContent).not.toContain('100 Ah');
  });
});

describe('ejemplo: ¿qué puedo conectar a un inversor de 5 kW?', () => {
  it('parte con olla, hornilla y aire marcados: 3,70 kW dentro del límite', async () => {
    await start(withHome(), '#/aprender?tema=sistema');
    const checked = [...section('calc-inversor').querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].filter((box) => box.checked);
    expect(checked).toHaveLength(3);
    expect(outcome('calc-inversor').value).toBe(`${fmtW(4000)} / ${fmtW(5000)}`);
    expect(outcome('calc-inversor').detail).toContain('Dentro del límite nominal');
  });

  it('avisa cuando se supera el límite y vuelve a la normalidad al desmarcar', async () => {
    await start(withHome(), '#/aprender?tema=sistema');
    act(() => loadCheckbox('Calentador de agua').click());
    expect(outcome('calc-inversor').value).toBe(`${fmtW(7500)} / ${fmtW(5000)}`);
    expect(outcome('calc-inversor').detail).toContain('Supera el límite');
    act(() => loadCheckbox('Calentador de agua').click());
    expect(outcome('calc-inversor').detail).toContain('Dentro del límite');
  });

  it('con todo desmarcado la potencia es 0 W', async () => {
    await start(withHome(), '#/aprender?tema=sistema');
    for (const name of ['Olla Reina', 'Hornilla eléctrica', 'Aire acondicionado']) act(() => loadCheckbox(name).click());
    expect(outcome('calc-inversor').value).toBe(`${fmtW(0)} / ${fmtW(5000)}`);
  });
});

describe('botón «Diseñar mi sistema»', () => {
  it('continúa la casa guardada en lugar de crear otra', async () => {
    await start(withHome(), '#/aprender');
    await click(button('Diseñar mi sistema'));
    expect(window.location.hash).toBe('#/hogar?id=h1');
  });

  it('sin casas guardadas abre el asistente de casa y no crea nada por mirar', async () => {
    await start(createInitialState(), '#/aprender');
    await click(button('Diseñar mi sistema'));
    expect(window.location.hash).toBe('#/hogar');
    await wait(450);
    expect(JSON.parse(window.localStorage.getItem(KEY)!).households).toHaveLength(0);
  });
});
