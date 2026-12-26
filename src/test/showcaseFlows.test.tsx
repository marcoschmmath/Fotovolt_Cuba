// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AppProvider } from '../app/AppContext';
import { SHOWCASE_FEATURED, SHOWCASE_PHOTOS } from '../domain/catalog/showcaseMerchandising';
import { SHOWCASE } from '../domain/catalog/showcase';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  window.scrollTo = () => {};
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function render(hash = '#/equipos') {
  await act(async () => {
    window.location.hash = hash;
    root.render(<AppProvider><App /></AppProvider>);
  });
  await act(() => vi.dynamicImportSettled());
}

function link(text: string) {
  const element = [...host.querySelectorAll('a')].find((anchor) => anchor.textContent?.trim() === text);
  if (!element) throw new Error(`No se encontró el enlace: ${text}`);
  return element;
}

const click = async (element: HTMLElement) => {
  await act(async () => {
    element.click();
    await new Promise((resolve) => setTimeout(resolve, 15));
  });
  await act(() => vi.dynamicImportSettled());
};
const heading = () => host.querySelector('main h1')?.textContent;

describe('vitrina pública', () => {
  it('navega del destacado a la explicación y la ficha de una oferta sin inventar un kit', async () => {
    const featured = SHOWCASE_FEATURED[0];
    const item = SHOWCASE.find(({ id }) => id === featured.equipmentId)!;
    expect(featured.kitId).toBeUndefined();
    await render();
    expect(host.querySelectorAll('.showcase__feature')).toHaveLength(SHOWCASE_FEATURED.length);
    await click(link('Ver cómo funciona'));
    expect(heading()).toBe('Cómo funciona');
    await click(link('Aprender cómo se conectan los equipos'));
    expect(window.location.hash).toMatch(/^#\/aprender\?tema=sistema/);
    await click(host.querySelector<HTMLButtonElement>('button[aria-label="Volver"]')!);
    expect(heading()).toBe('Cómo funciona');
    await click(link('Ver ficha, fotos y precios'));
    expect(heading()).toContain(item.model);
    expect(host.textContent).toContain('Características');
    expect(host.textContent).toContain('Precios');
    expect(new URL(link('Consultar este equipo').href).searchParams.get('text')).toContain(item.model);
    expect(host.textContent).not.toContain('Kits con este equipo');
  });

  it('abre la ficha técnica de equipos DEMO aunque no estén en la vitrina comercial', async () => {
    const id = 'demo-panel-500-ecoflow';
    expect(SHOWCASE.some((item) => item.id === id)).toBe(false);

    await render(`#/equipos?id=${id}`);

    expect(heading()).toContain('Panel QA 500 W');
    expect(host.textContent).toContain('Características');
    expect(host.textContent).toContain('Ficha completamente sintética');
  });

  it('abre la ficha de un equipo recomendado sin mostrar el montador y permite volver al resultado', async () => {
    const id = 'demo-panel-500-ecoflow';
    await render(`#/equipos?id=${id}&origen=kit&desde=%2Fresultado-kit%3Fid%3Dinst-demo`);

    expect(host.querySelector('.showcase-cart')).toBeNull();
    expect(host.textContent).not.toContain('Arma tu kit personalizado');
    expect(host.textContent).not.toContain('Añadir al kit personalizado');
    expect(host.textContent).toContain('Consultar este equipo');

    await click(link('Volver al resultado del kit'));
    expect(window.location.hash).toBe('#/resultado-kit?id=inst-demo');
  });

  it('muestra la foto registrada y vuelve a la ilustración cuando falla', async () => {
    const id = SHOWCASE_FEATURED[0].equipmentId;
    const previous = SHOWCASE_PHOTOS[id];
    SHOWCASE_PHOTOS[id] = { src: 'images/equipos/prueba.webp', alt: 'Frente del inversor' };
    try {
      await render(`#/equipos?id=${id}`);
      const image = host.querySelector('.equipment-media img')!;
      expect(image.getAttribute('src')).toMatch(/images\/equipos\/prueba\.webp$/);
      expect(image.getAttribute('alt')).toBe('Frente del inversor');
      act(() => image.dispatchEvent(new window.Event('error')));
      expect(host.querySelector('.equipment-media img')).toBeNull();
      expect(host.querySelector('.equipment-media')?.textContent).toContain('Ilustración genérica');
    } finally {
      if (previous) SHOWCASE_PHOTOS[id] = previous;
      else delete SHOWCASE_PHOTOS[id];
    }
  });

  it('explica cuando un enlace de kit ya no está disponible', async () => {
    await render('#/equipos?kit=no-existe');
    expect(heading()).toBe('No encontramos el kit');
    await click(link('Volver al catálogo'));
    expect(heading()).toContain('próximo apagón');
  });

  it('mantiene la selección en el catálogo y crea una casa antes de comprobar el kit completo', async () => {
    await render();

    // El catálogo actual no publica inversores modulares con ficha apta para verificación.
    // Una estación integrada ocupa los espacios de batería e inversor sin descomponerse.
    const selectedIds = ['ver-panel-trina-500', 'ecoflow-delta-2-us'];
    for (const id of selectedIds) {
      const item = SHOWCASE.find((candidate) => candidate.id === id);
      expect(item).toBeDefined();
      const add = host.querySelector<HTMLButtonElement>(`button[data-add-kit="${id}"]`);
      expect(add).not.toBeNull();
      expect(add?.disabled).toBe(false);
      await click(add!);
      expect(window.location.hash).toBe('#/equipos');
    }

    expect(host.querySelector('.showcase-cart__progress')?.textContent).toBe('3/3');
    const continueButton = host.querySelector<HTMLButtonElement>('.showcase-cart__footer button');
    expect(continueButton?.disabled).toBe(false);
    await click(continueButton!);

    expect(window.location.hash).toContain('#/hogar?nuevo=kit&kitcustom=1');
    expect(host.textContent).toContain('Comprobar mi kit');
    expect(host.querySelector('.rec-kit-blackout-option')).toBeNull();

    const checkButton = [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('Comprobar mi kit'));
    expect(checkButton).toBeDefined();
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
      await click(checkButton!);
      expect(window.location.hash).toMatch(/^#\/resultado-kit\?id=/);
      expect(host.textContent).toContain('Tu kit es compatible y cubre el consumo estimado de tu hogar!');
    } finally {
      vi.unstubAllGlobals();
    }
  });

});
