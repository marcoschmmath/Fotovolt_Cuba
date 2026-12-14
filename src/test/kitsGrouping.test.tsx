// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { clearRecommendationCache } from '../screens/Recommendations';
import { AppProvider } from '../app/AppContext';
import { createInitialState, type AppState } from '../domain/persistence/storage';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../domain/household/types';
import { appliance } from './fixtures';

/** Pantalla «Kits recomendados»: una tarjeta por kit distinto, nunca el mismo kit repetido. */

const mock = vi.hoisted(() => ({ sameKit: false, normalUnavailable: false }));
vi.mock('../domain/recommender/recommend', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../domain/recommender/recommend')>();
  return {
    ...actual,
    // Con `sameKit`, todos los niveles devuelven el kit del primero (catálogo sin margen para crecer).
    createRecommendationSequence: (...args: Parameters<typeof actual.createRecommendationSequence>) => {
      const [household, catalog, params, _initialPrevious, requestedTiers] = args;
      const tiers = requestedTiers ?? ['essential', 'normal', 'blackout'] as const;
      let index = 0;
      const done: ReturnType<typeof actual.recommend>[] = [];
      return {
        next: () => {
          const tier = tiers[index++];
          if (!tier) return undefined;
          const result = mock.sameKit
            ? (() => {
                // Esta prueba simula de forma explícita un único kit idéntico
                // y válido para los tres niveles, sin alternativas adicionales.
                const single = actual.recommend(household, catalog, params, 'essential');
                return {
                  ...single,
                  tier,
                  compatibleKits: single.kit ? [single.kit] : [],
                };
              })()
            : actual.recommend(household, catalog, params, tier, { previous: actual.lastKit(done) });
          const displayed = mock.normalUnavailable && tier === 'normal'
            ? { ...result, kit: null, reason: 'No existe un kit con capacidad física superior en el catálogo.' }
            : result;
          done.push(displayed);
          return displayed;
        },
      };
    },
  };
});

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
  clearRecommendationCache();
  mock.sameKit = false;
  mock.normalUnavailable = false;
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
const stored = () => JSON.parse(window.localStorage.getItem(KEY)!) as { installations: Array<{ id: string; recommendationTier?: string }> };
const titles = () => [...host.querySelectorAll('.rec-kit h2, .rec-kit h3')]
  .map((heading) => heading.textContent).filter((text) => !text?.startsWith('Alternativa '));

describe('tarjetas de kits recomendados', () => {
  it('muestra las coberturas sin imponer topes de potencia por nivel', async () => {
    await start(withHome(), '#/recomendar?hogar=h1');
    await wait(1500);

    expect(titles().length).toBeGreaterThanOrEqual(2);
    expect(titles().every((title) => title.startsWith('Kit '))).toBe(true);
    const statuses = [...host.querySelectorAll('.rec-kit__subtitle')].map((item) => item.textContent);
    expect(statuses).toContain('Lo esencial · Equipo de prueba');
    expect(statuses.some((status) => status?.includes('Rutina diaria'))).toBe(true);
    expect(statuses.some((status) => status?.includes('Cobertura completa'))).toBe(true);
    const feature = host.querySelector('.rec-kit--featured')!;
    expect(feature.textContent).toContain(
      host.querySelector('#rec-kit-compatible-title') ? 'Opción' : 'Recomendado',
    );
    expect(feature.textContent).toContain('Equipo de prueba');
    expect(feature.querySelectorAll('dt')).toHaveLength(3);
    expect(feature.textContent).not.toContain('Prueba de 24 h');
    expect(feature.textContent).not.toContain('Equilibrio energético');
    expect(feature.querySelector('details')).toBeNull();
    expect(feature.querySelector('.rec-kit__spec:nth-child(2) strong')?.textContent)
      .toMatch(/\d/);
    expect(host.textContent).toContain('Otros modelos');
    expect(host.textContent).toContain('Otros niveles de respaldo');
    expect(host.textContent).not.toContain('Buscando una combinación');
    const kitCards = [...host.querySelectorAll<HTMLElement>('.rec-kit')];
    const kitKeys = kitCards.map((card) => card.dataset.kitKey);
    expect(new Set(kitKeys).size).toBe(kitKeys.length);
    // Puede repetirse el mismo modelo de inversor o batería con más unidades;
    // lo que no debe duplicarse es la configuración completa del kit.
  }, 30_000);


  it('«Más comodidad» mantiene visible el kit esencial y ofrece una configuración físicamente mayor', async () => {
    await start(withHome(), '#/recomendar?perfil=comfort');
    await wait(5000);

    const comfort = host.querySelector<HTMLElement>('.rec-kit--featured')!;
    expect(comfort.querySelector('.rec-kit__subtitle')?.textContent).toContain('Más comodidad');
    const essential = [...host.querySelectorAll<HTMLElement>('.rec-kit')]
      .find((card) => card.querySelector('.rec-kit__subtitle')?.textContent?.includes('Lo esencial'));
    expect(essential).toBeDefined();
    expect(comfort.dataset.kitKey).not.toBe(essential!.dataset.kitKey);

    act(() => comfort.querySelector<HTMLElement>('button')!.click());
    await wait(450);
    const [installation] = stored().installations;
    expect(installation.recommendationTier).toBe('normal');
    expect(stored().installations).toHaveLength(1);
  }, 30_000);

  it('no presenta el kit esencial como si cubriera «Más comodidad» cuando ese nivel no tiene solución', async () => {
    mock.normalUnavailable = true;
    await start(withHome(), '#/recomendar?perfil=comfort');
    await wait(5000);

    expect(host.querySelector('.rec-kit--featured')).toBeNull();
    expect(host.textContent).toContain('No encontramos un kit para más comodidad');
    expect(host.textContent).toContain('Niveles inferiores disponibles');
    const essential = [...host.querySelectorAll<HTMLElement>('.rec-kit')]
      .find((card) => card.querySelector('.rec-kit__subtitle')?.textContent?.includes('Lo esencial'));
    expect(essential).toBeDefined();
    expect(essential!.querySelector('.rec-kit__recommended')).toBeNull();
  }, 30_000);

  it('al terminar la comprobación abre automáticamente una pantalla de resultado', async () => {
    await start(withHome(), '#/recomendar?perfil=comfort');
    await wait(5000);

    const main = host.querySelector<HTMLElement>('.rec-kit--featured')!;
    expect(main.querySelector('.rec-kit__subtitle')?.textContent).toContain('Más comodidad');
    act(() => main.querySelector<HTMLButtonElement>('button')!.click());
    await wait(450);
    expect(window.location.hash).toMatch(/^#\/comprobar\?id=/);

    const checkButton = [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('Comprobar este kit'));
    expect(checkButton).toBeDefined();
    expect(host.querySelector('.kit-check-result-screen')).toBeNull();
    expect(host.textContent).toContain('Ajusta los equipos de tu casa');

    // Happy DOM no ejecuta módulos Worker: simulamos la respuesta terminal.
    vi.stubGlobal('Worker', class {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      postMessage() {
        this.onmessage?.({
          data: { type: 'passed', dailyKwh: 2.4, continuousW: 2200, peakW: 2800, blackoutPassed: false, blackoutRequired: false },
        } as MessageEvent);
      }
      terminate() {}
    });
    try {
      act(() => checkButton!.click());
      await act(async () => vi.dynamicImportSettled());
      await wait(50);
      expect(window.location.hash).toMatch(/^#\/resultado-kit\?id=/);
      expect(host.querySelector('.kit-check')).toBeNull();
      expect(host.querySelector('.kit-check-result-screen')).not.toBeNull();
      expect(host.textContent).toContain('¡Tu kit está listo para tu hogar!');
      expect(host.textContent).toContain('¡Tu kit cubre el consumo estimado de tu hogar!');
      expect(host.textContent).not.toContain('La comprobación orientativa ha terminado.');
      expect(host.querySelector('.kit-check-contact__actions')).not.toBeNull();
      expect(host.querySelector('.kit-check-contact__actions')?.textContent).toContain('Contactar por WhatsApp');
      expect(host.querySelector('.kit-check-contact__actions')?.textContent).toContain('Llamar al instalador');
      expect(host.textContent).toContain('Consumo diario');
      expect(host.textContent).toContain('Potencia simultánea');
      expect(host.textContent).toContain('2.20 kW');
      expect(host.textContent).toContain('Pico de diseño con arranques');
      expect(host.textContent).toContain('Si deseas más autonomía durante apagones prolongados');
      expect(host.textContent).not.toContain('prueba adicional');
      expect(host.querySelectorAll('.kit-check-equipment')).toHaveLength(3);
      expect(host.querySelector('.kit-check-equipment__value')?.textContent).toBeTruthy();
      expect(host.querySelector('.kit-check-contact__identity img')?.getAttribute('src')).toContain('images/chavez-mark.webp');
      expect(host.textContent).toContain('Instalemos tu sistema solar');
      expect(host.querySelector('.kit-check-result-navigation__heading')?.textContent).toContain('Tu siguiente paso');

      const detailedResults = [...host.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.textContent?.includes('Ver gráficas y detalles del sistema'));
      expect(detailedResults).toBeDefined();
      act(() => detailedResults!.click());
      await act(async () => vi.dynamicImportSettled());
      await wait(500);
      expect(window.location.hash).toMatch(/^#\/resultado\?id=/);
      expect(host.textContent).toContain('DETALLE DEL RESULTADO');
      expect(host.querySelector('.workflow-progress')).toBeNull();
      expect(host.textContent).toContain('Condiciones de la simulación');
      expect(host.textContent).not.toContain('Potencia que pide la casa y aporte del inversor');

      const powerTab = [...host.querySelectorAll<HTMLButtonElement>('.result-flow__steps button')]
        .find((button) => button.textContent?.includes('Potencia'));
      expect(powerTab).toBeDefined();
      act(() => powerTab!.click());
      expect(host.textContent).toContain('Potencia que pide la casa y aporte del inversor');
      expect(host.textContent).not.toContain('Carga de la batería');

      const loadsTab = [...host.querySelectorAll<HTMLButtonElement>('.result-flow__steps button')]
        .find((button) => button.textContent?.includes('Consumos'));
      expect(loadsTab).toBeDefined();
      act(() => loadsTab!.click());
      expect(host.textContent).toContain('Picos de funcionamiento y arranque');
      expect(host.textContent).toContain('Pico de diseño con arranques coincidentes:');
      expect(host.textContent).not.toContain('Potencia que pide la casa y aporte del inversor');

      const batteryTab = [...host.querySelectorAll<HTMLButtonElement>('.result-flow__steps button')]
        .find((button) => button.textContent?.includes('Batería'));
      expect(batteryTab).toBeDefined();
      act(() => batteryTab!.click());
      expect(host.textContent).toContain('Carga de la batería');
      expect(host.textContent).not.toContain('Picos de funcionamiento y arranque');
    } finally {
      vi.unstubAllGlobals();
    }
  }, 45_000);

  it('muestra una pantalla de diagnóstico independiente cuando el kit no cumple', async () => {
    await start(withHome(), '#/recomendar?perfil=comfort');
    await wait(5000);
    const main = host.querySelector<HTMLElement>('.rec-kit--featured')!;
    act(() => main.querySelector<HTMLButtonElement>('button')!.click());
    await wait(450);

    const checkButton = [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('Comprobar este kit'));
    vi.stubGlobal('Worker', class {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      postMessage() {
        this.onmessage?.({
          data: {
            type: 'failed',
            reason: 'La potencia simultánea supera la capacidad del inversor.',
            recommendations: [],
          },
        } as MessageEvent);
      }
      terminate() {}
    });
    try {
      act(() => checkButton!.click());
      await wait(100);
      expect(window.location.hash).toMatch(/^#\/resultado-kit\?id=/);
      expect(host.textContent).toContain('La configuración seleccionada no cubre todas las necesidades del nivel elegido.');
      expect(host.textContent).toContain('potencia simultánea supera');
      expect(host.querySelector('.kit-check')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 45_000);

  it('continúa en la comprobación desde Inicio para un kit creado por el recomendador', async () => {
    await start(withHome(), '#/recomendar?perfil=comfort');
    await wait(5000);

    const main = host.querySelector<HTMLElement>('.rec-kit--featured')!;
    expect(main.querySelector('.rec-kit__subtitle')?.textContent).toContain('Más comodidad');
    act(() => main.querySelector<HTMLButtonElement>('button')!.click());
    await wait(450);
    const [, query = ''] = window.location.hash.split('?');
    const installationId = new URLSearchParams(query).get('id');
    expect(installationId).toBeTruthy();

    await act(async () => {
      window.location.hash = '#/';
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(host.querySelector('.home-hero__cta')?.textContent).toContain('Comprobar mi kit');
    act(() => host.querySelector<HTMLButtonElement>('.home-hero__cta')!.click());
    expect(window.location.hash).toBe(`#/comprobar?id=${installationId}`);
  }, 45_000);

  it('el perfil «Lo esencial» conserva su tarjeta recomendada', async () => {
    await start(withHome(), '#/recomendar?perfil=essential');
    await wait(3500);
    const essential = host.querySelector('.rec-kit--featured')!;
    expect(essential.querySelector('.rec-kit__subtitle')?.textContent).toContain('Lo esencial');
    expect(essential.textContent).toContain('Inversor');
    expect(essential.textContent).not.toContain('10 kW');
  }, 30_000);

  it('al volver desde Aprender conserva el perfil rápido', async () => {
    await start(withHome(), '#/recomendar?perfil=essential');
    await act(() => host.querySelector<HTMLButtonElement>('.rec-kit-learn-link')!.click());
    expect(window.location.hash).toBe(
      '#/aprender?tema=sistema&desde=%2Frecomendar%3Fperfil%3Dessential',
    );
  }, 30_000);

  it('si todos los niveles eligen el mismo kit, muestra una sola recomendación', async () => {
    mock.sameKit = true;
    await start(withHome(), '#/recomendar?hogar=h1');
    await wait(1500);
    expect(host.querySelector('.rec-kit--featured h3')?.textContent).toMatch(/^Kit /);
    
    const buttons = [...host.querySelectorAll('.rec-kit--featured button')];
    expect(buttons).toHaveLength(1);
  }, 30_000);

  it('el kit único se guarda con el nivel más completo (todo, aun sin corriente)', async () => {
    mock.sameKit = true;
    await start(withHome(), '#/recomendar?hogar=h1');
    await wait(1500);
    act(() => host.querySelector<HTMLElement>('.rec-kit--featured button')!.click());
    await wait(450);
    const [installation] = stored().installations;
    expect(installation.recommendationTier).toBe('blackout');
    expect(window.location.hash).toBe(`#/comprobar?id=${installation.id}&desde=%2Frecomendar%3Fhogar%3Dh1`);
  }, 30_000);
});
