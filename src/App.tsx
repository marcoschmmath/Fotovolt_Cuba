import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './ui/icons';
import { useApp } from './app/AppContext';
import { Home } from './screens/Home';
import { HouseholdWizard } from './screens/HouseholdWizard';
import { SystemWizard } from './screens/SystemWizard';
import { Simulation } from './screens/Simulation';
import { Result } from './screens/Result';
import { Catalog } from './screens/Catalog';
import { Showcase } from './screens/Showcase';
import { Learn } from './screens/Learn';
import { Contact } from './screens/Contact';
import { OfferCheck } from './screens/OfferCheck';
import { Recommendations } from './screens/Recommendations';
import { householdPath, resultPath, systemPath } from './app/selection';
import type { AppState } from './domain/persistence/storage';

/**
 * La barra sigue el recorrido real: mi casa → mi sistema → resultado. Cada
 * destino abre lo que ya está guardado; nunca crea una casa nueva por tocarlo.
 */
const NAV: Array<{ label: string; icon: IconName; activePaths: string[]; to: (state: AppState) => string }> = [
  { label: 'Inicio', icon: 'home', activePaths: ['/', '/mas', '/oferta', '/catalogo', '/equipos', '/aprender'], to: () => '/' },
  { label: 'Mi casa', icon: 'plug', activePaths: ['/hogar'], to: householdPath },
  { label: 'Sistema', icon: 'inverter', activePaths: ['/instalacion', '/recomendar'], to: systemPath },
  { label: 'Resultado', icon: 'grid', activePaths: ['/resultado', '/simulacion'], to: resultPath },
  { label: 'Instalador', icon: 'phone', activePaths: ['/contacto'], to: () => '/contacto' },
];

const parse = (hash: string) => {
  const [path, query = ''] = hash.replace(/^#/, '').split('?');
  const params = new URLSearchParams(query);
  const pasoRaw = Number(params.get('paso'));
  return {
    path: path || '/',
    id: params.get('id'),
    hogar: params.get('hogar'),
    nuevo: params.get('nuevo'),
    paso: Number.isInteger(pasoRaw) && pasoRaw >= 1 ? pasoRaw : undefined,
    tema: params.get('tema'),
    volver: params.get('volver'),
  };
};

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function useHashRoute() {
  const read = () => parse(window.location.hash || '#/');
  const [route, setRoute] = useState(read);
  const first = useRef(true);
  const programmatic = useRef(false);

  useEffect(() => {
    const onChange = () => {
      setRoute(read());
      if (first.current) {
        first.current = false;
        return;
      }
      const main = document.querySelector<HTMLElement>('main.app__body');
      main?.focus({ preventScroll: true });
      if (programmatic.current) {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      }
      programmatic.current = false;
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = (path: string) => {
    const target = parse(`#${path}`);
    if (read().path === target.path && read().id === target.id && read().hogar === target.hogar) {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      return;
    }
    programmatic.current = true;
    window.location.hash = path;
  };
  return { route, navigate };
}

function headerTitle(path: string): string {
  const titles: Record<string, string> = {
    '/hogar': 'Mi casa',
    '/instalacion': 'Mi sistema',
    '/simulacion': 'Un día con tu sistema',
    '/resultado': 'Resultado',
    '/oferta': 'Revisar una oferta',
    '/recomendar': 'Kits recomendados',
    '/catalogo': 'Mis equipos',
    '/equipos': 'Catálogo de equipos',
    '/aprender': 'Aprender',
    '/contacto': 'Instalador',
  };
  return titles[path] ?? 'Fotovolt Cuba';
}

function isSafeContextRoute(route: string): boolean {
  if (!route.startsWith('/')) return false;
  const path = route.split('?')[0];
  return ['/hogar', '/instalacion', '/resultado', '/simulacion', '/recomendar', '/oferta', '/catalogo', '/equipos', '/aprender', '/contacto', '/'].includes(path);
}

function backTarget(path: string, id: string | null, volver: string | null): string {
  if (path === '/aprender' && volver && isSafeContextRoute(volver)) return volver;
  if (path === '/simulacion' && id) return `/resultado?id=${id}`;
  if (path === '/equipos' && id) return '/equipos';
  return '/';
}

export default function App() {
  const { route, navigate } = useHashRoute();
  const { state, persistenceError } = useApp();
  // `/mas` era un menú intermedio: los enlaces antiguos llevan al inicio.
  const isHome = route.path === '/' || route.path === '/mas';

  return (
    <div className="app">
      <header className={`topbar ${isHome ? 'topbar--home' : 'topbar--inner-page'}`}>
        <div className="topbar__inner">
          {isHome ? (
            <>
              <span className="topbar__brand">
                <span className="topbar__mark"><Icon name="sun" size={20} /></span>
                <span className="topbar__name">
                  <strong>Fotovolt Cuba</strong>
                  <small>Calculadora de paneles solares pensada para Cuba</small>
                </span>
              </span>
            </>
          ) : (
            <>
              <button type="button" className="topbar__back topbar__back--icon" onClick={() => navigate(backTarget(route.path, route.id, route.volver))} aria-label="Volver">
                <Icon name="chevron" size={22} />
              </button>
              <strong className="topbar__page-title">{headerTitle(route.path)}</strong>
            </>
          )}
        </div>
      </header>

      {persistenceError && (
        <div className="persistence-notice" role="alert" aria-live="assertive">
          <strong>No se pudieron guardar tus cambios.</strong>
          <span>Los cambios recientes solo permanecen en esta sesión y podrían perderse si cierras o recargas la página. Comprueba el espacio disponible y el almacenamiento del navegador. Se volverá a intentar guardar cuando realices otro cambio.</span>
        </div>
      )}

      <main className={`app__body ${route.path === '/simulacion' ? 'app__body--fit' : ''}`} tabIndex={-1}>
        {isHome && <Home navigate={navigate} />}
        {route.path === '/hogar' && <HouseholdWizard key={route.id ?? 'nueva'} navigate={navigate} householdId={route.id ?? undefined} initialStep={route.paso} />}
        {route.path === '/instalacion' && <SystemWizard key={`${route.id ?? 'nueva'}-${route.hogar ?? ''}`} navigate={navigate} installationId={route.id ?? undefined} initialHouseholdId={route.hogar ?? undefined} />}
        {route.path === '/simulacion' && <Simulation navigate={navigate} installationId={route.id ?? undefined} />}
        {route.path === '/resultado' && <Result key={route.id ?? 'actual'} navigate={navigate} installationId={route.id ?? undefined} />}
        {route.path === '/recomendar' && <Recommendations key={route.hogar ?? ''} navigate={navigate} householdId={route.hogar ?? undefined} />}
        {route.path === '/oferta' && <OfferCheck navigate={navigate} />}
        {route.path === '/catalogo' && <Catalog />}
        {route.path === '/aprender' && <Learn navigate={navigate} topic={['etiquetas', 'potencia', 'bateria', 'paneles', 'inversores'].includes(route.tema ?? '') ? route.tema as 'etiquetas' | 'potencia' | 'bateria' | 'paneles' | 'inversores' : undefined} />}
        {route.path === '/equipos' && <Showcase navigate={navigate} itemId={route.id ?? undefined} />}
        {route.path === '/contacto' && <Contact />}
      </main>

      <nav className="bottom-nav" aria-label="Navegación principal">
        {NAV.map((item) => {
          const active = item.activePaths.includes(route.path);
          return (
            <button
              type="button"
              key={item.label}
              className={`bottom-nav__item ${active ? 'is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => navigate(item.to(state))}
            >
              <Icon name={item.icon} size={20} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
