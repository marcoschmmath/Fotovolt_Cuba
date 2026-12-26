// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { AppProvider } from '../app/AppContext';
import { THEME_STORAGE_KEY } from '../app/theme';
import { createInitialState } from '../domain/persistence/storage';
import { createQuickHouseholdProfile } from '../domain/household/quickProfiles';

let host: HTMLDivElement;
let root: Root;

async function mountApp(hash = '#/') {
  window.location.hash = hash;
  await act(async () => {
    // Espera al evento real de hashchange cuando se reutiliza la misma raíz.
    // Así las aserciones no leen el paso anterior por una carrera de timing.
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    root.render(
      <AppProvider>
        <App />
      </AppProvider>,
    );
  });
}

async function click(el: Element) {
  await act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

async function changeSelect(select: HTMLSelectElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(select), 'value')?.set;
    setter?.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('Solar Cell Design — tema y navegación', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = '';
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  it('muestra el nuevo logotipo de Fotovolt Cuba en el encabezado', async () => {
    await mountApp();
    const logo = host.querySelector<HTMLImageElement>('.topbar__mark img');
    expect(logo?.getAttribute('src')).toBe('/app/icons/fotovolt-cuba-logo.svg');
    expect(logo?.getAttribute('alt')).toBe('');
  });

  it('usa el tema Claro por defecto, cambia a Negro y persiste en localStorage', async () => {
    await mountApp();
    expect(document.documentElement.dataset.theme).toBe('white');
    expect(document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content).toBe('#ffffff');

    const blackBtn = host.querySelector<HTMLButtonElement>('[aria-label="Tema Negro"]')!;
    await click(blackBtn);

    expect(document.documentElement.dataset.theme).toBe('black');
    expect(document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content).toBe('#080d15');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('black');

    // Simular recarga desmontando y volviendo a montar
    await act(async () => {
      root.unmount();
    });
    root = createRoot(host);
    await mountApp();
    expect(document.documentElement.dataset.theme).toBe('black');

    await click(host.querySelector('[aria-label="Tema Claro"]')!);
    expect(document.documentElement.dataset.theme).toBe('white');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('white');
  });

  it('abre Blanco para quien tenía Cobalto guardado', async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'cobalt');
    await mountApp();
    expect(document.documentElement.dataset.theme).toBe('white');
  });

  it('abre el menú móvil, navega a secciones secundarias y cierra con Escape', async () => {
    await mountApp();
    const menuBtn = host.querySelector<HTMLButtonElement>('[aria-label="Abrir menú"]')!;
    await click(menuBtn);

    const drawer = host.querySelector<HTMLElement>('#mobile-menu')!;
    expect(drawer).toBeTruthy();
    expect(drawer.textContent).toContain('Revisar una oferta');
    expect(drawer.textContent).toContain('Mis equipos');
    expect(drawer.querySelector('.app-version')?.textContent).toContain('v0.1.0');
    expect(drawer.textContent).toContain('Administrar viviendas guardadas (0)');
    expect(drawer.textContent).toContain('Todavía no tienes viviendas guardadas.');
    expect(drawer.querySelector('.drawer-households')).not.toBeNull();
    expect(drawer.lastElementChild?.classList.contains('app-version')).toBe(true);
    expect(drawer.textContent).not.toContain('Editar vivienda');
    expect(drawer.textContent).not.toContain('Configurar sistema manualmente');
    expect(drawer.textContent).not.toContain('Resultado detallado');
    expect(drawer.textContent).not.toContain('Simulación animada');

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(host.querySelector('#mobile-menu')).toBeNull();
  });


  it('permite eliminar una vivienda desde el menú secundario en el flujo de gestión', async () => {
    const household = createQuickHouseholdProfile('essential');
    household.id = 'household-to-delete';
    household.name = 'Casa que voy a eliminar';
    const initial = createInitialState();
    window.localStorage.setItem('calculadora-solar-cuba:v10', JSON.stringify({
      ...initial,
      households: [household],
      activeHouseholdId: household.id,
    }));

    await mountApp();
    await click(host.querySelector<HTMLButtonElement>('[aria-label="Abrir menú"]')!);
    expect(host.textContent).toContain('Casa que voy a eliminar');

    const remove = [...host.querySelectorAll<HTMLButtonElement>('.drawer-households button')]
      .find((button) => button.textContent?.trim() === 'Eliminar');
    expect(remove).toBeDefined();
    await click(remove!);
    expect(host.textContent).toContain('¿Eliminar «Casa que voy a eliminar»?');

    const confirm = [...host.querySelectorAll<HTMLButtonElement>('.drawer-households button')]
      .find((button) => button.textContent?.includes('Sí, eliminar'));
    expect(confirm).toBeDefined();
    await click(confirm!);

    expect(host.textContent).not.toContain('Casa que voy a eliminar');
    expect(host.textContent).toContain('Todavía no tienes viviendas guardadas.');
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 400));
    });
    const saved = JSON.parse(window.localStorage.getItem('calculadora-solar-cuba:v10') ?? '{}');
    expect(saved.households).toHaveLength(0);
  });

  it('cambia la provincia desde el menú lateral y la conserva al volver al asistente', async () => {
    await mountApp();
    await click(host.querySelector<HTMLButtonElement>('[aria-label="Abrir menú"]')!);
    const province = host.querySelector<HTMLSelectElement>('#drawer-province')!;
    expect(province.value).toBe('');
    await changeSelect(province, 'camaguey');
    expect(province.value).toBe('camaguey');
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 400));
    });
    const saved = JSON.parse(window.localStorage.getItem('calculadora-solar-cuba:v10') ?? '{}');
    expect(saved.province).toBe('camaguey');
    await mountApp('#/necesidades');
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    expect(host.querySelector<HTMLSelectElement>('#needs-province')?.value).toBe('camaguey');
  });

  it('separa los pasos y la revisión de ofertas del catálogo, la guía y el contacto', async () => {
    await mountApp();
    const simulator = host.querySelector('section[aria-labelledby="home-title"]')!;
    const commercial = host.querySelector('section[aria-labelledby="home-commercial-title"]')!;
    expect(simulator.querySelector('ol')).toBeNull();
    expect(simulator.querySelector('.home-hero__cta')?.textContent).toContain('Encontrar mi kit');
    expect(commercial.textContent).toContain('Catálogo de equipos');
    expect(commercial.querySelector('h3')?.textContent).toBe('Catálogo de equipos');
    expect(commercial.textContent).toContain('Aprender lo básico');
    expect(commercial.textContent).toContain('Contactar');
    expect(commercial.textContent).not.toContain('Ya tengo una oferta');
    await click(host.querySelector<HTMLButtonElement>('[aria-label="Abrir menú"]')!);
    const offer = [...host.querySelectorAll<HTMLButtonElement>('.mobile-drawer__item')]
      .find((button) => button.textContent?.includes('Revisar una oferta'))!;
    await click(offer);
    expect(window.location.hash).toBe('#/oferta');
  });

  it('mantiene acciones de simulación accesibles en la cabecera y el hero', async () => {
    await mountApp();
    const hero = host.querySelector('.home-hero')!;
    expect(hero.querySelector('h1')?.textContent).toBe('Que los apagones no decidan por tu casa.');
    expect(hero.querySelector('.hero-diagram')).toBeNull();
    const headerCta = host.querySelector<HTMLButtonElement>('.topbar__cta');
    expect(headerCta?.textContent?.trim()).toBe('Encontrar mi kit');
    const heroCta = hero.querySelector<HTMLButtonElement>('.home-hero__cta');
    expect(heroCta?.textContent).toContain('Encontrar mi kit');

    await click(headerCta!);
    expect(window.location.hash).toBe('#/necesidades');

    await mountApp();
    const refreshedHeroCta = host.querySelector<HTMLButtonElement>('.home-hero__cta');
    expect(refreshedHeroCta?.textContent).toContain('Encontrar mi kit');
    await click(refreshedHeroCta!);
    expect(window.location.hash).toBe('#/necesidades');
  });

  it('mantiene el recorrido nuevo separado de las herramientas avanzadas', async () => {
    await mountApp('#/recomendar?perfil=comfort');
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    expect(host.querySelector('.topbar__cta')).toBeNull();
    expect([...document.querySelectorAll('.bottom-nav button')].map((button) => button.textContent?.trim()))
      .toEqual(['Inicio', 'Kits', 'Equipos', 'Instalador']);
    expect(host.textContent).toContain('Antes de buscar kits, selecciona la provincia');
    expect(host.querySelector('.rec-loading')).toBeNull();
    expect(host.querySelector('.topbar__nav')?.textContent).toContain('Aprender');
    expect(document.querySelector('.bottom-nav [aria-current="page"]')?.textContent?.trim()).toBe('Kits');

    await click(document.querySelector('.bottom-nav button[aria-current="page"]')!);
    expect(window.location.hash).toBe('#/necesidades');
  });

  it('muestra cuatro pasos y permite volver de los kits a la selección de equipos', async () => {
    await mountApp('#/');
    expect(host.querySelector('.workflow-progress')).toBeNull();
    expect(host.querySelector('.home-hero__image')).toBeNull();

    await mountApp('#/necesidades');
    let progress = host.querySelector<HTMLElement>('.workflow-progress');
    expect(progress?.textContent).toContain('Provincia');
    expect(progress?.querySelectorAll('.workflow-progress__segment')).toHaveLength(4);
    expect(progress?.querySelector<HTMLButtonElement>('.workflow-progress__labels button')?.disabled).toBe(false);

    await mountApp('#/recomendar?hogar=h1');
    progress = host.querySelector<HTMLElement>('.workflow-progress');
    const equipmentStep = progress?.querySelectorAll<HTMLButtonElement>('.workflow-progress__segment')[1];
    expect(equipmentStep).toBeDefined();
    expect(equipmentStep?.disabled).toBe(false);
    await click(equipmentStep!);
    expect(window.location.hash).toBe('#/hogar?id=h1&nuevo=kit');

    await mountApp('#/resultado-kit?id=inst-mxmf0ime-qroit7&desde=%2Frecomendar%3Fhogar%3Dh1');
    progress = host.querySelector<HTMLElement>('.workflow-progress');
    expect(progress?.textContent).toContain('Etapa 4 de 4');
    expect(progress?.textContent).toContain('Resultado');
    expect(progress?.textContent).not.toContain('Comprobar');
  });

  it('monta la navegación inferior en el viewport y mantiene sus cuatro destinos', async () => {
    await mountApp('#/contacto');
    const nav = document.querySelector<HTMLElement>('.bottom-nav');
    expect(nav).not.toBeNull();
    expect(nav?.parentElement).toBe(document.body);
    expect(nav?.querySelectorAll('button')).toHaveLength(4);
    expect(nav?.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('Instalador');
  });

  it('exige provincia y después abre la selección de equipos con lo esencial marcado', async () => {
    await mountApp('#/necesidades');
    // NeedsWizard se carga con React.lazy; espera a que termine la importación.
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    const continueButton = host.querySelector<HTMLButtonElement>('.needs-page__footer button')!;
    expect(continueButton.disabled).toBe(true);
    expect(host.querySelectorAll('.needs-option')).toHaveLength(0);

    const province = host.querySelector<HTMLSelectElement>('#needs-province')!;
    await changeSelect(province, 'camaguey');
    expect(continueButton.disabled).toBe(false);

    expect(host.querySelectorAll('.needs-option')).toHaveLength(0);
    expect(host.textContent).toContain('¿Qué quieres mantener encendido?');

    await click(continueButton);
    expect(window.location.hash).toBe('#/hogar?nuevo=kit');
    await mountApp('#/hogar?nuevo=kit');
    await act(async () => { await vi.dynamicImportSettled(); });
    const selectedNames = [...host.querySelectorAll<HTMLButtonElement>('.pick[aria-pressed="true"]')]
      .map((item) => item.textContent?.trim());
    expect(selectedNames).toEqual(expect.arrayContaining([
      'Nevera', 'Ventilador', 'Bombillas LED', 'Móviles', 'Router',
    ]));
    expect(selectedNames).toHaveLength(5);
  });

  it('sincroniza el estado activo en navegación superior e inferior', async () => {
    await mountApp('#/contacto');
    const bottomActive = document.querySelector('.bottom-nav [aria-current="page"]');
    const topActive = host.querySelector('.topbar__nav [aria-current="page"]');
    expect(bottomActive?.textContent).toBe('Instalador');
    expect(topActive?.textContent).toBe('Instalador');
  });
});
