// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { clearRecommendationCache } from '../screens/Recommendations';
import { AppProvider } from '../app/AppContext';
import { KitCard } from '../screens/recommendations/KitCard';
import { CommercialKitCard } from '../screens/recommendations/CommercialKitCard';
import { COMMERCIAL_KITS } from '../domain/catalog/commercialKits';
import { POWER_STATIONS } from '../domain/catalog/powerStations';
import type { RecommendedKit } from '../domain/recommender/recommend';
import { createInitialState, type AppState } from '../domain/persistence/storage';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../domain/household/types';
import { appliance } from './fixtures';

/** Pantalla «Kits recomendados»: una tarjeta por kit distinto, nunca el mismo kit repetido. */

const mock = vi.hoisted(() => ({ sameKit: false, noKit: false, commercialOffer: false }));
vi.mock('../domain/catalog/showcase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../domain/catalog/showcase')>();
  const [verified, demo, stations] = await Promise.all([
    import('../domain/catalog/verifiedEquipment'),
    import('../domain/catalog/demoEquipment'),
    import('../domain/catalog/powerStations'),
  ]);
  // Las pruebas del recomendador simulan disponibilidad provincial del catálogo
  // técnico; no agregan ofertas inventadas al escaparate de producción.
  const availableIds = [
    ...verified.VERIFIED_PANELS,
    ...verified.VERIFIED_BATTERIES,
    ...verified.VERIFIED_INVERTERS,
    ...demo.DEMO_PANELS,
    ...demo.DEMO_BATTERIES,
    ...demo.DEMO_INVERTERS,
    ...stations.POWER_STATIONS,
  ].map(({ id }) => id);
  return {
    ...actual,
    equipmentIdsWithOffersInProvince: () => new Set(availableIds),
  };
});

vi.mock('../domain/recommender/recommend', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../domain/recommender/recommend')>();
  const commercialCatalog = await import('../domain/catalog/commercialKits');
  return {
    ...actual,
    // Con `sameKit`, la búsqueda única devuelve siempre la misma configuración.
    createRecommendationSequence: (...args: Parameters<typeof actual.createRecommendationSequence>) => {
      const [household, catalog, params, requestedTiers] = args;
      const tiers = requestedTiers ?? ['essential', 'normal', 'blackout'] as const;
      let index = 0;
      let single: ReturnType<typeof actual.recommend> | undefined;
      return {
        next: () => {
          const tier = tiers[index++];
          if (!tier) return undefined;
          if (mock.sameKit && !single) single = actual.recommend(household, catalog, params, 'essential');
          const certifiedKit = single!.kit ? {
            ...single!.kit,
            blackoutAssessment: {
              passed: true, coverage: 1, unservedKwh: 0, cookingMealsUnmet: 0,
              balanceValid: true, initialSoc: 1, finalSoc: 1, minSoc: 0.2,
            },
          } : null;
          const result = mock.sameKit
            ? { ...single!, tier, kit: certifiedKit, compatibleKits: certifiedKit ? [certifiedKit] : [] }
            : actual.recommend(household, catalog, params, tier);
          const withCommercialOffer = mock.commercialOffer && tier === 'essential' && result.kit
            ? {
                ...result,
                commercialKits: [{
                  offer: { ...commercialCatalog.COMMERCIAL_KITS[0], provinces: ['camaguey' as const] },
                  kit: { ...result.kit, status: 'partial' as const },
                  tier,
                }],
              }
            : result;
          return mock.noKit
            ? { ...withCommercialOffer, kit: null, compatibleKits: [], reason: 'No existe un kit compatible con los equipos seleccionados en el catálogo.' }
            : withCommercialOffer;
        },
      };
    },
  };
});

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
  clearRecommendationCache();
  mock.sameKit = false;
  mock.noKit = false;
  mock.commercialOffer = false;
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
async function waitFor(predicate: () => boolean, timeout = 20_000) {
  for (let elapsed = 0; elapsed < timeout; elapsed += 250) {
    if (predicate()) return;
    await wait(250);
  }
  throw new Error('La recomendación no terminó dentro del tiempo esperado.');
}
const stored = () => JSON.parse(window.localStorage.getItem(KEY)!) as { installations: Array<{ id: string; recommendationTier?: string; requireBlackout?: boolean; commercialKitOfferId?: string }> };
const titles = () => [...host.querySelectorAll('.rec-kit h2, .rec-kit h3')]
  .map((heading) => heading.textContent).filter((text) => !text?.startsWith('Alternativa '));

describe('tarjetas de kits recomendados', () => {
  it('muestra kits para los equipos seleccionados sin etiquetas de niveles', async () => {
    await start(withHome(), '#/recomendar?hogar=h1&perfil=whole');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);

    expect(titles().length).toBeGreaterThanOrEqual(1);
    expect(titles().every((title) => title.startsWith('Kit ') || title.startsWith('Estación de energía '))).toBe(true);
    const statuses = [...host.querySelectorAll('.rec-kit__subtitle')].map((item) => item.textContent);
    expect(statuses.every((status) => !status?.includes('Lo esencial') && !status?.includes('Más comodidad'))).toBe(true);
    const feature = host.querySelector('.rec-kit--featured')!;
    expect(feature.textContent).toContain(
      host.querySelector('#rec-kit-compatible-title') ? 'Opción' : 'Recomendado',
    );
    expect(feature.textContent).toContain('Equipo de prueba');
    expect(feature.querySelectorAll('dt')).toHaveLength(3);
    expect(feature.textContent).not.toContain('Más comodidad');
    expect(feature.textContent).not.toContain('Equilibrio energético');
    expect(feature.querySelector('details')).toBeNull();
    expect(feature.querySelector('.rec-kit__spec:nth-child(2) strong')?.textContent)
      .toMatch(/\d/);
    expect(host.textContent).toContain('Otros modelos');
    expect(host.textContent).not.toContain('Buscando una combinación');
    expect(host.textContent).not.toContain('Buscando una combinación');
    const kitCards = [...host.querySelectorAll<HTMLElement>('.rec-kit')];
    const kitKeys = kitCards.map((card) => card.dataset.kitKey);
    expect(new Set(kitKeys).size).toBe(kitKeys.length);
    // Puede repetirse el mismo modelo de inversor o batería con más unidades;
    // lo que no debe duplicarse es la configuración completa del kit.
  }, 30_000);


  it('ignora parámetros de perfiles antiguos y guarda el kit sin nivel de consumo', async () => {
    await start(withHome(), '#/recomendar?perfil=comfort');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);

    const comfort = host.querySelector<HTMLElement>('.rec-kit--featured')!;
    expect(comfort.querySelector('.rec-kit__subtitle')?.textContent).toBe('Equipo de prueba');
    const cards = [...host.querySelectorAll<HTMLElement>('.rec-kit')];
    expect(cards.length).toBeGreaterThanOrEqual(1);
    expect(cards.every((card) => card.dataset.kitKey)).toBe(true);

    act(() => comfort.querySelector<HTMLElement>('button')!.click());
    await wait(450);
    const [installation] = stored().installations;
    expect(installation.recommendationTier).toBeUndefined();
    expect(stored().installations).toHaveLength(1);
  }, 30_000);

  it('explica cuando el catálogo no tiene una configuración para la selección actual', async () => {
    mock.noKit = true;
    await start(withHome(), '#/recomendar?hogar=h1');
    await waitFor(() => host.textContent?.includes('No encontramos una configuración para los equipos seleccionados') ?? false);

    expect(host.querySelector('.rec-kit--featured')).toBeNull();
    expect(host.textContent).toContain('No existe un kit compatible con los equipos seleccionados');
    expect(host.textContent).not.toContain('Niveles inferiores disponibles');
  }, 30_000);

  it('al terminar la comprobación abre automáticamente una pantalla de resultado', async () => {
    await start(withHome(), '#/recomendar?perfil=comfort');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);

    const main = host.querySelector<HTMLElement>('.rec-kit--featured')!;
    expect(main.querySelector('.rec-kit__subtitle')?.textContent).toBe('Equipo de prueba');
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
      await waitFor(() => host.querySelector('.kit-check-result-screen') !== null);
      expect(host.textContent).toContain('¡Tu kit es compatible con los equipos seleccionados!');
      expect(host.textContent).toContain('¡Tu kit cubre el consumo estimado de tu hogar!');
      expect(host.textContent).not.toContain('La comprobación orientativa ha terminado.');
      expect(host.querySelector('.kit-check-contact__actions')).not.toBeNull();
      expect(host.querySelector('.kit-check-contact__actions')?.textContent).toContain('Contactar por WhatsApp');
      expect(host.querySelector('.kit-check-contact__actions')?.textContent).toContain('Llamar al instalador');
      expect(host.textContent).toContain('Consumo diario');
      expect(host.textContent).toContain('Potencia simultánea');
      expect(host.textContent).toContain('2.20 kW');
      expect(host.textContent).toContain('Pico de diseño con arranques');
      const resultInfoButton = [...host.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.getAttribute('aria-label') === 'Más información sobre este resultado');
      expect(resultInfoButton).toBeDefined();
      act(() => resultInfoButton!.click());
      expect(host.textContent).toContain('Si necesitas más autonomía durante apagones prolongados');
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
      expect(host.textContent).toContain('RESULTADO DEL SISTEMA');
      expect(host.querySelector('.workflow-progress')).toBeNull();
      expect(host.textContent).toContain('Condiciones de la simulación');
      expect(host.textContent).not.toContain('Potencia que pide la casa y aporte del inversor');
      expect(host.querySelector('.result-flow__steps')).toBeNull();
      expect(host.querySelector('.result-flow__footer')).toBeNull();
      expect(host.querySelector('.result-analysis__panel')).toBeNull();

      const powerSection = [...host.querySelectorAll<HTMLButtonElement>('.result-analysis__option')]
        .find((button) => button.textContent?.includes('Potencia y demanda'));
      expect(powerSection).toBeDefined();
      act(() => {
        powerSection!.click();
        // Happy DOM no siempre emite hashchange al asignar location.hash.
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      });
      expect(window.location.hash).toContain('&analisis=power');
      await waitFor(() => host.querySelector('.result-analysis-screen h1')?.textContent === 'Potencia y demanda');
      expect(host.querySelector('.result-analysis__option')).toBeNull();

      act(() => {
        host.querySelector<HTMLButtonElement>('[aria-label="Volver"]')!.click();
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      });
      await waitFor(() => host.querySelector('.result-analysis__option') !== null);
      const loadsSection = [...host.querySelectorAll<HTMLButtonElement>('.result-analysis__option')]
        .find((button) => button.textContent?.includes('Picos y arranques'));
      expect(loadsSection).toBeDefined();
      act(() => {
        loadsSection!.click();
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      });
      expect(window.location.hash).toContain('&analisis=loads');
      await waitFor(() => host.querySelector('.result-analysis-screen h1')?.textContent === 'Picos y arranques');
      expect(host.textContent).toContain('Con márgenes de arranque');
      expect(host.querySelector('.result-analysis__option')).toBeNull();

      const batterySection = [...host.querySelectorAll<HTMLButtonElement>('.result-analysis-screen__tabs button')]
        .find((button) => button.textContent?.includes('Carga de la batería'));
      expect(batterySection).toBeDefined();
      act(() => {
        batterySection!.click();
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      });
      expect(window.location.hash).toContain('&analisis=battery');
      await waitFor(() => host.querySelector('.result-analysis-screen h1')?.textContent === 'Carga de la batería');
      expect(host.querySelector('.result-analysis__option')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 45_000);

  it('muestra una pantalla de diagnóstico independiente cuando el kit no cumple', async () => {
    await start(withHome(), '#/recomendar?perfil=comfort');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);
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
      expect(host.textContent).toContain('La configuración seleccionada no cubre todos los equipos que marcaste.');
      expect(host.textContent).toContain('potencia simultánea supera');
      expect(host.querySelector('.kit-check')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 45_000);

  it('continúa en la comprobación desde Inicio para un kit creado por el recomendador', async () => {
    await start(withHome(), '#/recomendar?perfil=comfort');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);

    const main = host.querySelector<HTMLElement>('.rec-kit--featured')!;
    expect(main.querySelector('.rec-kit__subtitle')?.textContent).toBe('Equipo de prueba');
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

  it('muestra las recomendaciones adicionales seguidas, sin un acordeón exterior', async () => {
    await start(withHome(), '#/recomendar?perfil=essential');
    await waitFor(() => host.querySelectorAll('.rec-kit').length >= 3, 45_000);

    const cards = [...host.querySelectorAll<HTMLElement>('.rec-kit')];
    const keys = cards.map((card) => card.dataset.kitKey);
    expect(new Set(keys).size).toBeGreaterThanOrEqual(3);
    expect(host.querySelector('.rec-kit-more')).toBeNull();
    expect(host.textContent).not.toContain('Otras recomendaciones');
    expect(host.textContent).toContain('Otros modelos');
  }, 45_000);

  it('no muestra controles para cambiar entre perfiles de consumo', async () => {
    await start(withHome(), '#/recomendar?hogar=h1');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);
    expect(host.querySelector('.rec-change-level')).toBeNull();
    expect(host.textContent).not.toContain('Más comodidad');
    expect(host.textContent).not.toContain('Lo esencial');
  }, 45_000);

  it('presenta una estación con título e icono propios, sin fingir que son piezas sueltas', async () => {
    const station = POWER_STATIONS.find((item) => item.id === 'ecoflow-delta-2-max-us')!;
    const initial = createInitialState();
    const kit: RecommendedKit = {
      panel: initial.panels[0],
      panelCount: 2,
      battery: station.battery,
      batteryCount: 1,
      inverter: station.inverter,
      powerStation: station,
      status: 'partial',
      equivalentBatteries: [],
    };
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(createElement(KitCard, { kit, onSelect: () => {} }));
    });

    const card = host.querySelector<HTMLElement>('.rec-kit--power-station')!;
    expect(card.dataset.kitType).toBe('power-station');
    expect(card.querySelector('h3')?.textContent).toContain('Estación de energía EcoFlow');
    expect(card.querySelector('[data-icon="power-station"]')).not.toBeNull();
    expect(card.querySelector('[data-icon="solar-panel"]')).not.toBeNull();
    expect(card.querySelector('[data-icon="battery"]')).toBeNull();
    expect(card.querySelector('[data-icon="inverter"]')).toBeNull();
    expect(card.textContent).toContain('Capacidad integrada');
  });

  it('permite seleccionar un paquete comercial completo y conserva su identidad al comprobarlo', async () => {
    mock.commercialOffer = true;
    await start(withHome(), '#/recomendar?perfil=essential');
    await waitFor(() => host.querySelector('.commercial-kit-card button') !== null);

    const card = host.querySelector<HTMLElement>('.commercial-kit-card')!;
    expect(card.textContent).toContain('Paquete cerrado');
    expect(card.textContent).toContain('Precio total del paquete');
    act(() => card.querySelector<HTMLButtonElement>('button')!.click());
    await wait(450);

    expect(window.location.hash).toMatch(/^#\/comprobar\?id=/);
    expect(stored().installations.some((item) => item.commercialKitOfferId === COMMERCIAL_KITS[0].id)).toBe(true);
    expect(host.textContent).toContain('PAQUETE CERRADO DEL VENDEDOR');
    expect(host.textContent).toContain(COMMERCIAL_KITS[0].name);
  }, 45_000);

  it('la tarjeta de un kit comercial ejecuta la acción de comprobar el paquete', async () => {
    const offer = {
      ...COMMERCIAL_KITS[0],
      price: { amount: 1450, currency: 'USD' as const },
      provinces: ['la-habana' as const],
    };
    let selected = false;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(createElement(CommercialKitCard, {
        offer,
        status: 'verified',
        onSelect: () => { selected = true; },
      }));
    });
    expect(host.textContent).toContain('Precio total del paquete');
    expect(host.textContent).toContain('La Habana');
    act(() => host.querySelector<HTMLButtonElement>('button')!.click());
    expect(selected).toBe(true);
  });

  it('mantiene una estación como un único equipo dentro de un kit comercial cerrado', async () => {
    const station = POWER_STATIONS.find((item) => item.id === 'ecoflow-delta-2-max-us')!;
    const offer = {
      ...COMMERCIAL_KITS[0],
      description: 'Paquete cerrado que incluye una estación portátil y paneles.',
      kit: {
        ...COMMERCIAL_KITS[0].kit,
        battery: station.battery,
        batteryCount: 1,
        inverter: station.inverter,
        powerStation: station,
      },
    };
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(createElement(CommercialKitCard, {
        offer,
        status: 'partial',
        tierLabel: 'Lo esencial',
        onSelect: () => {},
      }));
    });

    const parts = host.querySelector('.commercial-kit-card__parts')!;
    expect(parts.textContent).toContain('Estación de energía');
    expect(parts.textContent).toContain(station.model);
    expect(parts.textContent).not.toContain('Inversor');
    expect(parts.textContent).not.toContain('Baterías');
    expect(parts.textContent).toContain('Paneles');
  });

  it('muestra una tarjeta calculada para todos los equipos guardados en la vivienda', async () => {
    await start(withHome(), '#/recomendar?hogar=h1');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);
    const featured = host.querySelector('.rec-kit--featured')!;
    expect(featured.querySelector('.rec-kit__subtitle')?.textContent).toBe('Equipo de prueba');
    expect(featured.textContent).toMatch(/Salida AC|Inversores · 1/);
  }, 30_000);

  it('la prueba de 24 horas es opcional y no se hereda de parámetros antiguos', async () => {
    mock.sameKit = true;
    await start(withHome(), '#/recomendar?hogar=h1&perfil=whole');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);

    act(() => host.querySelector<HTMLElement>('.rec-kit--featured button')!.click());
    await wait(450);

    const checkbox = host.querySelector<HTMLInputElement>('.kit-check-autonomy input');
    expect(checkbox?.checked).toBe(false);
    expect(checkbox?.disabled).toBe(false);
    expect(host.textContent).toContain('Exigir una prueba de 24 horas continuas sin red');
    expect(stored().installations[0].requireBlackout).toBe(false);
  }, 30_000);

  it('al volver desde Aprender conserva el perfil rápido', async () => {
    await start(withHome(), '#/recomendar?perfil=essential');
    await act(() => host.querySelector<HTMLButtonElement>('.rec-kit-learn-link')!.click());
    expect(window.location.hash).toBe(
      '#/aprender?tema=sistema&desde=%2Frecomendar%3Fhogar%3Dh1',
    );
  }, 30_000);

  it('muestra una sola tarjeta destacada y certifica la autonomía sin duplicarla', async () => {
    mock.sameKit = true;
    await start(withHome(), '#/recomendar?hogar=h1&perfil=whole');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);
    expect(host.querySelector('.rec-kit--featured h3')?.textContent).toMatch(/^Kit /);
    
    const buttons = [...host.querySelectorAll('.rec-kit--featured button')];
    expect(buttons).toHaveLength(1);
    expect(host.querySelectorAll('.rec-kit--featured')).toHaveLength(1);
    expect(host.querySelector('.rec-kit-certification__list')).not.toBeNull();
  }, 30_000);

  it('una instalación nueva no guarda un nivel de consumo heredado', async () => {
    mock.sameKit = true;
    await start(withHome(), '#/recomendar?hogar=h1&perfil=whole');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);
    act(() => host.querySelector<HTMLElement>('.rec-kit--featured button')!.click());
    await wait(450);
    const [installation] = stored().installations;
    expect(installation.recommendationTier).toBeUndefined();
    expect(window.location.hash).toBe(`#/comprobar?id=${installation.id}&desde=%2Frecomendar%3Fhogar%3Dh1`);
  }, 30_000);
});
