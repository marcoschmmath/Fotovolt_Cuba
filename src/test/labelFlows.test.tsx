// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { AppProvider } from '../app/AppContext';
import { PERIOD_DAYS } from '../domain/calculator/consumption';
import { createInitialState, type AppState } from '../domain/persistence/storage';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../domain/household/types';
import { fmt, fmtW } from '../ui/components';
import { appliance } from './fixtures';

/**
 * Consumo de la etiqueta en el equipo, sección «Leer la etiqueta» de Aprender
 * y enlaces rápidos que vuelven a la zona de origen.
 */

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
const buttons = (text: string) => [...host.querySelectorAll('button')].filter((b) => b.textContent?.trim() === text);
const button = (text: string) => buttons(text)[0]!;
const click = async (element: HTMLElement) => {
  act(() => element.click());
  await wait(40);
  await act(() => vi.dynamicImportSettled());
};
function setInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}
const fieldInput = (labelStart: string) => {
  const label = [...host.querySelectorAll('label')].find((item) => item.textContent?.trim().startsWith(labelStart))!;
  return (label.querySelector('input') ?? document.getElementById(label.htmlFor)) as HTMLInputElement;
};
const stored = () => JSON.parse(window.localStorage.getItem(KEY)!).households[0].appliances[0];
const openEditor = async () => click(host.querySelector<HTMLElement>('.gear-row__main')!);
const derived = () => host.querySelector('.editor__derived')?.textContent ?? '';
const from = (path: string) => `#/aprender?tema=etiquetas&desde=${encodeURIComponent(path)}`;

describe('consumo de la etiqueta en el perfil del equipo', () => {
  it('ofrece elegir entre potencia y consumo', async () => {
    await start(withHome(), '#/hogar?id=h1');
    await openEditor();
    expect(button('Potencia (W)').getAttribute('aria-pressed')).toBe('true');
    expect(button('Consumo (kWh)').getAttribute('aria-pressed')).toBe('false');
    expect(fieldInput('Potencia')).toBeTruthy();
  });

  it('al elegir «Consumo» propone la energía que ya tenía y la muestra en otros periodos', async () => {
    await start(withHome(), '#/hogar?id=h1');
    await openEditor();
    await click(button('Consumo (kWh)'));
    // 150 W × 24 h = 3,6 kWh al día = 1.314 kWh al año
    expect(fieldInput('Consumo de la etiqueta').value).toBe('1314');
    expect(derived()).toContain(`${fmt(3.6, 2)} kWh al día`);
    expect(button('Por año').getAttribute('aria-pressed')).toBe('true');
  });

  it('se escribe el consumo de la etiqueta sin convertir: 300 kWh al año', async () => {
    await start(withHome(), '#/hogar?id=h1');
    await openEditor();
    await click(button('Consumo (kWh)'));
    setInput(fieldInput('Consumo de la etiqueta'), '300');
    await wait(40);
    expect(derived()).toContain(`${fmt(300 / 365, 2)} kWh al día`);
    expect(derived()).toContain(`${fmt((300 / 365) * PERIOD_DAYS.month, 1)} kWh al mes`);
    expect(host.querySelector('.gear-row__main small')!.textContent).toContain('300 kWh por año');
    await wait(450);
    expect(stored().consumption).toEqual({ kwh: 300, per: 'year' });
  });

  it('cambiar el periodo cambia cómo se interpreta el número', async () => {
    await start(withHome(), '#/hogar?id=h1');
    await openEditor();
    await click(button('Consumo (kWh)'));
    setInput(fieldInput('Consumo de la etiqueta'), '25');
    await click(button('Por mes'));
    expect(derived()).toContain(`${fmt(25 / PERIOD_DAYS.month, 2)} kWh al día`);
    await wait(450);
    expect(stored().consumption).toEqual({ kwh: 25, per: 'month' });
  });

  it('avisa si la potencia deducida es exagerada (periodo o horas mal puestos)', async () => {
    await start(withHome(), '#/hogar?id=h1');
    await openEditor();
    await click(button('Consumo (kWh)'));
    setInput(fieldInput('Consumo de la etiqueta'), '500');
    await click(button('Por día'));
    expect(host.textContent).toContain('Potencia muy alta para un solo equipo');
  });

  it('volver a «Potencia» deja escrita la potencia deducida y quita la etiqueta', async () => {
    await start(withHome(), '#/hogar?id=h1');
    await openEditor();
    await click(button('Consumo (kWh)'));
    await click(button('Potencia (W)'));
    expect(fieldInput('Potencia').value).toBe('150');
    expect(host.querySelector('.editor__derived')).toBeNull();
    await wait(450);
    expect(stored().consumption).toBeUndefined();
  });
});

describe('enlaces rápidos a Aprender', () => {
  it('el editor enlaza con la sección de etiquetas en ambas modalidades', async () => {
    await start(withHome(), '#/hogar?id=h1');
    await openEditor();
    expect(button('¿Cómo encuentro o mido la potencia del equipo?')).toBeTruthy();
    await click(button('Consumo (kWh)'));
    expect(buttons('¿Cómo encuentro o mido la potencia del equipo?')).toHaveLength(0);
    expect(button('¿Cómo leo y convierto el consumo de la etiqueta?')).toBeTruthy();
  });

  it('desde el modo potencia abre la sección de etiquetas y recuerda a dónde volver', async () => {
    await start(withHome(), '#/hogar?id=h1');
    await openEditor();
    await click(button('¿Cómo encuentro o mido la potencia del equipo?'));
    expect(window.location.hash).toBe(from('/hogar?id=h1&paso=1'));
  });

  it('desde el modo consumo abre la misma sección y recuerda a dónde volver', async () => {
    await start(withHome(), '#/hogar?id=h1');
    await openEditor();
    await click(button('Consumo (kWh)'));
    await click(button('¿Cómo leo y convierto el consumo de la etiqueta?'));
    expect(window.location.hash).toBe(from('/hogar?id=h1&paso=1'));
  });

  it('cada paso de Mi casa enlaza con su tema y vuelve a su paso', async () => {
    await start(withHome(), '#/hogar?id=h1&paso=2');
    await click(button('Aprender: interpreta el funcionamiento'));
    expect(window.location.hash).toBe(`#/aprender?tema=uso&desde=${encodeURIComponent('/hogar?id=h1&paso=2')}`);
    act(() => root?.unmount());
    host.remove();
    await start(withHome(), '#/hogar?id=h1&paso=3');
    await click(button('Aprender: entiende la electricidad'));
    expect(window.location.hash).toBe(`#/aprender?tema=basico&desde=${encodeURIComponent('/hogar?id=h1&paso=3')}`);
  });

  it('Kits recomendados enlaza con baterías, inversor y paneles', async () => {
    await start(withHome(), '#/recomendar?hogar=h1');
    await click(button('Aprender: conoce tu kit solar'));
    expect(window.location.hash).toBe(`#/aprender?tema=sistema&desde=${encodeURIComponent('/recomendar?hogar=h1')}`);
  });
});

describe('Aprender abierto desde otra zona', () => {
  const dest = '/hogar?id=h1&paso=1';

  it('muestra primero el tema pedido, resaltado y con las lecciones abiertas', async () => {
    await start(withHome(), from(dest));
    const first = host.querySelector('section.learn-topic')!;
    expect(first.id).toBe('tema-etiquetas');
    expect(first.classList.contains('is-target')).toBe(true);
    expect(host.querySelectorAll('section.learn-topic')).toHaveLength(1);
    expect(first.querySelectorAll('.learn-article').length).toBeGreaterThan(0);
    expect(first.querySelector('[aria-labelledby="calc-etiqueta"]')).toBeTruthy();
  });

  it('otro tema pedido pasa al principio', async () => {
    await start(withHome(), `#/aprender?tema=uso&desde=${encodeURIComponent(dest)}`);
    const ids = [...host.querySelectorAll('section.learn-topic')].map((section) => section.id);
    expect(ids).toEqual(['tema-uso']);
    expect(host.textContent).toContain('Autonomía y reserva');
  });

  it('dice desde dónde se llegó y ofrece volver', async () => {
    await start(withHome(), from(dest));
    expect(host.querySelector('.learn-return')!.textContent).toContain('Mi casa');
    expect(buttons('Volver a Mi casa').length).toBe(2);
    expect(buttons('Diseñar mi sistema')).toHaveLength(0);
  });

  it('la flecha de volver de la barra superior devuelve a la zona de origen', async () => {
    await start(withHome(), from(dest));
    await click(host.querySelector<HTMLElement>('[aria-label="Volver"]')!);
    expect(window.location.hash).toBe('#/hogar?id=h1&paso=1');
    expect(host.textContent).toContain('¿Qué quieres mantener encendido?');
  });

  it('los botones «Volver a Mi casa» devuelven a la zona de origen', async () => {
    await start(withHome(), from(dest));
    await click(buttons('Volver a Mi casa')[1]);
    expect(window.location.hash).toBe('#/hogar?id=h1&paso=1');
  });

  it('desde Kits recomendados se vuelve a Kits recomendados', async () => {
    await start(withHome(), `#/aprender?tema=sistema&desde=${encodeURIComponent('/recomendar?hogar=h1')}`);
    expect(host.querySelector('.learn-return')!.textContent).toContain('Kits recomendados');
    await click(host.querySelector<HTMLElement>('[aria-label="Volver"]')!);
    expect(window.location.hash).toBe('#/recomendar?hogar=h1');
  });

  it('sin origen no hay aviso y la flecha vuelve a Inicio', async () => {
    await start(withHome(), '#/aprender?tema=uso');
    expect(host.querySelector('.learn-return')).toBeNull();
    expect(buttons('Diseñar mi sistema')).toHaveLength(1);
    await click(host.querySelector<HTMLElement>('[aria-label="Volver"]')!);
    expect(window.location.hash).toBe('#/');
  });

  it('un origen no válido se ignora', async () => {
    for (const bad of ['//evil.example', 'https://evil.example', '/aprender', '/desconocida']) {
      await start(withHome(), `#/aprender?tema=uso&desde=${encodeURIComponent(bad)}`);
      expect(host.querySelector('.learn-return'), bad).toBeNull();
      await click(host.querySelector<HTMLElement>('[aria-label="Volver"]')!);
      expect(window.location.hash, bad).toBe('#/');
      act(() => root?.unmount());
      host.remove();
    }
  });

  it('un tema desconocido no rompe la pantalla', async () => {
    await start(withHome(), '#/aprender?tema=inventado');
    expect(host.querySelectorAll('section.learn-topic')).toHaveLength(0);
    expect(host.querySelectorAll('.learn-index__item')).toHaveLength(4);
    expect(host.querySelector('.is-target')).toBeNull();
  });

  it('al abrir Aprender sin tema muestra el índice, sin cargar lecciones', async () => {
    await start(withHome(), '#/aprender');
    expect(host.querySelector('#tema-etiquetas')).toBeNull();
    expect(host.querySelectorAll('.learn-index__item')).toHaveLength(4);
    expect(host.textContent).toContain('Conoce el consumo de tu vivienda');
  });

  it('volver al índice conserva el punto de origen', async () => {
    await start(withHome(), from(dest));
    await click(button('Todos los temas'));
    expect(window.location.hash).toBe(`#/aprender?desde=${encodeURIComponent(dest)}`);
    expect(host.querySelector('.learn-return')!.textContent).toContain('Mi casa');
    expect(host.querySelectorAll('.learn-index__item')).toHaveLength(4);
    expect(host.querySelectorAll('section.learn-topic')).toHaveLength(0);
  });
});

describe('conversor de etiquetas', () => {
  const section = () => host.querySelector<HTMLElement>('section[aria-labelledby="calc-etiqueta"]')!;
  const result = () => section().querySelector('.learn-result strong')!.textContent;

  it('146 kWh al año con 5 h al día son 80 W', async () => {
    await start(withHome(), '#/aprender?tema=etiquetas');
    expect(result()).toBe(fmtW(80));
    expect(section().querySelector('.learn-result span')!.textContent).toContain(`${fmt(0.4, 2)} kWh al día`);
  });

  it('con 8 horas son 50 W', async () => {
    await start(withHome(), '#/aprender?tema=etiquetas');
    const hours = section().querySelector<HTMLInputElement>('input[type="range"]')!;
    setInput(hours, '8');
    expect(result()).toBe(fmtW(50));
  });

  it('cambiar el periodo reinterpreta el número: 146 kWh al mes son unos 4,8 kWh al día', async () => {
    await start(withHome(), '#/aprender?tema=etiquetas');
    await click([...section().querySelectorAll('button')].find((b) => b.textContent === 'Por mes')!);
    expect(section().querySelector('.learn-result span')!.textContent).toContain(`${fmt(146 / PERIOD_DAYS.month, 2)} kWh al día`);
  });

  it('se puede escribir otro consumo', async () => {
    await start(withHome(), '#/aprender?tema=etiquetas');
    setInput(section().querySelector<HTMLInputElement>('input[inputmode="decimal"], input[type="text"]')!, '365');
    expect(section().querySelector('.learn-result span')!.textContent).toContain(`${fmt(1, 2)} kWh al día`);
  });
});
