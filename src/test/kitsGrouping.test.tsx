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
import { withCatalogEquipment } from '../domain/catalog/equipmentDefaults';
import { systemParams } from '../domain/system/types';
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
          if (!single) single = actual.recommend(household, catalog, params, 'essential');
          const sameKit = single!.kit;
          const result = mock.sameKit
            ? { ...single!, tier, kit: sameKit, compatibleKits: sameKit ? [sameKit] : [] }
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
    await start(withHome(), '#/recomendar?hogar=h1');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);

    expect(titles().length).toBeGreaterThanOrEqual(1);
    expect(titles().every((title) => title.startsWith('Kit ') || title.startsWith('Estación de energía '))).toBe(true);
    const statuses = [...host.querySelectorAll('.rec-kit__subtitle')].map((item) => item.textContent);
    expect(statuses.every((status) => !status?.includes('Lo esencial') && !status?.includes('Más comodidad'))).toBe(true);
    const feature = host.querySelector<HTMLElement>('.rec-kit--featured')!;
    expect(feature.textContent).toContain(
      host.querySelector('#rec-kit-compatible-title') ? 'Opción' : 'Recomendado',
    );
    expect(feature.textContent).toContain('Equipo de prueba');
    const expectedPhotoSlots = feature.dataset.kitType === 'power-station' ? 2 : 3;
    expect(feature.querySelectorAll('.kit-photo-strip__item')).toHaveLength(expectedPhotoSlots);
    expect(feature.querySelector('.kit-photo-strip')).not.toBeNull();
    expect(feature.querySelector('.rec-kit__main > button')?.textContent).toContain('Ver resultado');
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

  it('al seleccionar un kit se abre directamente el resultado y se verifica allí', async () => {
    await start(withHome(), '#/recomendar?perfil=comfort');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);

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
      const main = host.querySelector<HTMLElement>('.rec-kit--featured')!;
      act(() => main.querySelector<HTMLButtonElement>('button')!.click());
      await waitFor(() => host.textContent?.includes('¡Tu kit es compatible y cubre el consumo estimado de tu hogar!') ?? false);
      expect(window.location.hash).toMatch(/^#\/resultado-kit\?id=/);
      expect(host.querySelector('.kit-check-result-screen')).not.toBeNull();
      expect(host.querySelector('.kit-check')).toBeNull();
      expect(host.textContent).toContain('¡Tu kit es compatible y cubre el consumo estimado de tu hogar!');
      expect(host.querySelectorAll('.kit-check-result__headline')).toHaveLength(1);
      expect(host.querySelector('.screen-head.screen-heading')).toBeNull();
      expect(host.textContent).toContain('Consumo diario');
      expect(host.textContent).toContain('Potencia simultánea');
      expect(host.textContent).toContain('Pico de diseño con arranques');
      expect(host.querySelector('.kit-check-contact__actions')).not.toBeNull();
      expect(host.textContent).not.toContain('Prueba de 24 h sin red superada');
    } finally {
      vi.unstubAllGlobals();
    }
  }, 45_000);

  it('muestra el diagnóstico en la página de resultados cuando el kit no cumple', async () => {
    await start(withHome(), '#/recomendar?perfil=comfort');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);

    vi.stubGlobal('Worker', class {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      postMessage() {
        this.onmessage?.({
          data: { type: 'failed', reason: 'La potencia simultánea supera la capacidad del inversor.', recommendations: [] },
        } as MessageEvent);
      }
      terminate() {}
    });
    try {
      const main = host.querySelector<HTMLElement>('.rec-kit--featured')!;
      act(() => main.querySelector<HTMLButtonElement>('button')!.click());
      await waitFor(() => host.textContent?.includes('La configuración seleccionada no cubre todos los equipos que marcaste.') ?? false);
      expect(window.location.hash).toMatch(/^#\/resultado-kit\?id=/);
      expect(host.textContent).toContain('potencia simultánea supera');
      expect(host.querySelector('.kit-check')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 45_000);

  it('continúa en el resultado desde Inicio para un kit creado por el recomendador', async () => {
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
    expect(host.querySelector('.home-hero__cta')?.textContent).toContain('Ver resultado del kit');
    act(() => host.querySelector<HTMLButtonElement>('.home-hero__cta')!.click());
    expect(window.location.hash).toBe(`#/resultado-kit?id=${installationId}&desde=${encodeURIComponent('/recomendar?hogar=h1')}`);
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
    expect(card.querySelector('.kit-photo-strip')?.getAttribute('data-photo-count')).toBe('2');
    expect(card.querySelector('[data-icon="battery"]')).toBeNull();
    expect(card.querySelector('[data-icon="inverter"]')).toBeNull();
    expect(card.textContent).toContain('Capacidad integrada');
  });

  it('permite seleccionar un paquete comercial completo y conserva su identidad en resultados', async () => {
    mock.commercialOffer = true;
    await start(withHome(), '#/recomendar?perfil=essential');
    await waitFor(() => host.querySelector('.commercial-kit-card button') !== null);

    const card = host.querySelector<HTMLElement>('.commercial-kit-card')!;
    expect(card.querySelector('.kit-photo-strip')).not.toBeNull();
    expect(card.querySelectorAll('.kit-photo-strip__item')).toHaveLength(3);
    expect(card.textContent).toContain('Paquete cerrado');
    expect(card.textContent).toContain('Precio total del paquete');
    act(() => card.querySelector<HTMLButtonElement>('button')!.click());
    await wait(450);

    expect(window.location.hash).toMatch(/^#\/resultado-kit\?id=/);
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
    expect(host.querySelectorAll('.kit-photo-strip__item')).toHaveLength(3);
    expect(host.querySelector('button')?.textContent).toContain('Ver resultado');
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

  it('mantiene la prueba opcional de 24 horas al mostrar el resultado directo', async () => {
    mock.sameKit = true;
    await start(withHome(), '#/recomendar?hogar=h1&exigir24=1');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);
    vi.stubGlobal('Worker', class {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      postMessage() {
        this.onmessage?.({
          data: { type: 'passed', dailyKwh: 2.4, continuousW: 2200, peakW: 2800, blackoutPassed: true, blackoutRequired: true },
        } as MessageEvent);
      }
      terminate() {}
    });
    try {
      act(() => host.querySelector<HTMLElement>('.rec-kit--featured button')!.click());
      await waitFor(() => host.textContent?.includes('¡Tu kit cubre el consumo estimado y mantiene tu casa con electricidad durante al menos 24 horas sin red!') ?? false);
      expect(host.querySelector('.kit-check-result__headline')?.textContent).toBe(
        '¡Tu kit cubre el consumo estimado y mantiene tu casa con electricidad durante al menos 24 horas sin red!',
      );
      expect(host.querySelector('.screen-head.screen-heading')).toBeNull();
      expect(window.location.hash).toMatch(/^#\/resultado-kit\?id=/);
      await wait(450);
      expect(stored().installations[0]?.requireBlackout).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 30_000);

  it('al volver desde Aprender conserva la vivienda seleccionada', async () => {
    await start(withHome(), '#/recomendar?hogar=h1');
    await act(() => host.querySelector<HTMLButtonElement>('.rec-kit-learn-link')!.click());
    expect(window.location.hash).toBe(
      '#/aprender?tema=sistema&desde=%2Frecomendar%3Fhogar%3Dh1',
    );
  }, 30_000);

  it('muestra una sola tarjeta destacada y no presenta una sección de certificación retirada', async () => {
    mock.sameKit = true;
    await start(withHome(), '#/recomendar?hogar=h1&perfil=whole');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);
    expect(host.querySelector('.rec-kit--featured h3')?.textContent).toMatch(/^Kit /);
    
    const buttons = [...host.querySelectorAll('.rec-kit--featured button')];
    expect(buttons).toHaveLength(1);
    expect(host.querySelectorAll('.rec-kit--featured')).toHaveLength(1);
    expect(host.querySelector('.rec-kit-certification__list')).toBeNull();
  }, 30_000);

  it('muestra el diagnóstico eléctrico automáticamente y permite reparar un componente', async () => {
    const state = withCatalogEquipment(createInitialState());
    const panel = state.panels.find((item) => item.id === 'ver-panel-ja-420')!;
    const battery = state.batteries.find((item) => item.id === 'post-batt-felicity-11-7')!;
    const inverter = state.inverters.find((item) => item.id === 'post-inv-felicity-5-110')!;
    const household: HouseholdProfile = {
      ...home,
      appliances: [appliance({
        id: 'large-load',
        name: 'Carga elevada',
        voltage: 110,
        powerW: 5514,
        hoursPerDay: 2,
        schedule: 'both',
        priority: 'critical',
        surgeFactor: 1,
        dutyCycle: 1,
      })],
      activities: [],
    };
    state.province = 'la-habana';
    state.households = [household];
    state.activeHouseholdId = household.id;
    state.installations = [{
      id: 'kit-electrical-check',
      householdProfileId: household.id,
      name: 'Kit de prueba',
      panelId: panel.id,
      panelCount: 9,
      batteryId: battery.id,
      batteryCount: 1,
      inverterId: inverter.id,
      installationType: 'hybrid',
      params: systemParams(),
      origin: 'user',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    }];
    state.activeInstallationId = 'kit-electrical-check';

    let workerCalls = 0;
    vi.stubGlobal('Worker', class {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      postMessage() {
        // A propósito no respondemos: el diagnóstico debe aparecer antes de
        // que termine la búsqueda asíncrona de configuraciones completas.
        workerCalls += 1;
      }
      terminate() {}
    });

    try {
      await start(state, '#/resultado-kit?id=kit-electrical-check');
      await waitFor(() => host.querySelector('.result-blocked__hero') !== null);
      expect(workerCalls).toBe(1);

      expect(host.textContent).toContain('Esta combinación de equipos no es compatible');
      expect(host.textContent).toContain('Potencia continua insuficiente');
      expect(host.textContent).toContain('Corriente de descarga estimada');
      expect(host.querySelectorAll('.result-blocked__issue')).toHaveLength(2);
      expect(host.textContent).toContain('RECOMENDADOR PARCIAL');
      expect(host.textContent).toContain('Cambiar a Felicitysolar');
      expect(host.textContent).toContain('9 × JA Solar');
      expect(host.textContent).toContain('Datos provisionales');
      expect(host.querySelector('.screen-head.screen-heading')).toBeNull();

      const applyButton = host.querySelector<HTMLButtonElement>('.result-blocked__option button');
      expect(applyButton).not.toBeNull();
      await act(async () => {
        applyButton!.click();
      });
      await waitFor(() => workerCalls >= 2);
      await wait(450); // la persistencia de AppContext usa debounce

      const persisted = JSON.parse(window.localStorage.getItem(KEY)!);
      const updatedSystem = persisted.installations.find((item: { id: string }) => item.id === 'kit-electrical-check');
      expect(updatedSystem.inverterId).not.toBe(inverter.id);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 45_000);

  it('una instalación nueva no guarda un nivel de consumo heredado', async () => {
    mock.sameKit = true;
    await start(withHome(), '#/recomendar?hogar=h1&perfil=whole');
    await waitFor(() => host.querySelector('.rec-kit--featured') !== null);
    act(() => host.querySelector<HTMLElement>('.rec-kit--featured button')!.click());
    await wait(450);
    const [installation] = stored().installations;
    expect(installation.recommendationTier).toBeUndefined();
    expect(window.location.hash).toBe(`#/resultado-kit?id=${installation.id}&desde=%2Frecomendar%3Fhogar%3Dh1`);
  }, 30_000);
});
