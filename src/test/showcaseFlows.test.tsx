// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AppProvider } from '../app/AppContext';
import { SHOWCASE_FEATURED, SHOWCASE_KITS, SHOWCASE_PHOTOS } from '../domain/catalog/showcaseMerchandising';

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
  it('navega del destacado a la explicación, ficha, kit y consulta con modelos exactos', async () => {
    const kit = SHOWCASE_KITS[0];
    await render();
    expect(host.querySelectorAll('.showcase__feature')).toHaveLength(SHOWCASE_FEATURED.length);
    await click(link('Ver cómo funciona'));
    expect(heading()).toBe('Cómo funciona');
    await click(link('Aprender cómo se conectan los equipos'));
    expect(window.location.hash).toMatch(/^#\/aprender\?tema=sistema/);
    await click(host.querySelector<HTMLButtonElement>('button[aria-label="Volver"]')!);
    expect(heading()).toBe('Cómo funciona');
    await click(link('Ver ficha, fotos y precios'));
    expect(heading()).toContain(kit.inverter.model);
    expect(host.textContent).toContain('Características');
    expect(host.textContent).toContain('Precios');
    expect(new URL(link('Consultar este equipo').href).searchParams.get('text')).toContain(kit.inverter.model);
    await click(link(`Ver el kit: ${kit.title}`));
    expect(heading()).toBe(kit.title);
    expect(host.textContent).toContain(`${kit.panelCount} × ${kit.panel.brand} ${kit.panel.model}`);
    expect(host.textContent).toContain('Qué confirmar antes de comprar');
    const url = new URL(link('Consultar este kit por WhatsApp').href);
    expect(url.hostname).toBe('wa.me');
    expect(url.searchParams.get('text')).toContain(kit.battery.model);
    await click(host.querySelector<HTMLButtonElement>('button[aria-label="Volver"]')!);
    expect(heading()).toContain('próximo apagón');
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
});
