import { prepareOfflineFlow } from './app/prepareOfflineFlow';
import { lazy, useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './ui/icons';
import { useApp } from './app/AppContext';
import { Home } from './screens/Home';
import { householdPath, resultPath, systemPath } from './app/selection';
import { isLearnTopic, safeReturnPath } from './domain/learn/topics';
import type { AppState } from './domain/persistence/storage';
import { ScreenBoundary } from './ui/ScreenBoundary';

const HouseholdWizard = lazy(() => import('./screens/HouseholdWizard').then((m) => ({ default: m.HouseholdWizard })));
const SystemWizard = lazy(() => import('./screens/SystemWizard').then((m) => ({ default: m.SystemWizard })));
const Simulation = lazy(() => import('./screens/Simulation').then((m) => ({ default: m.Simulation })));
const Result = lazy(() => import('./screens/Result').then((m) => ({ default: m.Result })));
const Catalog = lazy(() => import('./screens/Catalog').then((m) => ({ default: m.Catalog })));
const Showcase = lazy(() => import('./screens/Showcase').then((m) => ({ default: m.Showcase })));
const Learn = lazy(() => import('./screens/Learn').then((m) => ({ default: m.Learn })));
const Contact = lazy(() => import('./screens/Contact').then((m) => ({ default: m.Contact })));
const OfferCheck = lazy(() => import('./screens/OfferCheck').then((m) => ({ default: m.OfferCheck })));
const Recommendations = lazy(() => import('./screens/Recommendations').then((m) => ({ default: m.Recommendations })));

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
    kit: params.get('kit'),
    vista: params.get('vista'),
    hogar: params.get('hogar'),
    nuevo: params.get('nuevo'),
    tema: params.get('tema'),
    desde: params.get('desde'),
    paso: Number.isInteger(pasoRaw) && pasoRaw >= 1 ? pasoRaw : undefined,
  };
};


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
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
      programmatic.current = false;
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = (path: string) => {
    if (window.location.hash === `#${path}`) {
      window.scrollTo({ top: 0, behavior: 'auto' });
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

/** Con `desde` (un enlace rápido de otra zona), «Aprender» devuelve a esa zona. */
function backTarget({ path, id, desde, kit }: ReturnType<typeof parse>): string {
  if (path === '/aprender') return safeReturnPath(desde) ?? '/';
  if (path === '/simulacion' && id) return `/resultado?id=${id}`;
  if (path === '/equipos' && (id !== null || kit !== null)) return '/equipos';
  return '/';
}

export default function App() {
  useEffect(prepareOfflineFlow, []);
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
              <button type="button" className="topbar__back topbar__back--icon" onClick={() => navigate(backTarget(route))} aria-label="Volver">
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
        {!isHome && (
          <ScreenBoundary key={route.path}>
            {route.path === '/hogar' && <HouseholdWizard key={route.id ?? 'nueva'} navigate={navigate} householdId={route.id ?? undefined} initialStep={route.paso} />}
            {route.path === '/instalacion' && <SystemWizard key={`${route.id ?? 'nueva'}-${route.hogar ?? ''}`} navigate={navigate} installationId={route.id ?? undefined} initialHouseholdId={route.hogar ?? undefined} />}
            {route.path === '/simulacion' && <Simulation navigate={navigate} installationId={route.id ?? undefined} />}
            {route.path === '/resultado' && <Result key={route.id ?? 'actual'} navigate={navigate} installationId={route.id ?? undefined} />}
            {route.path === '/recomendar' && <Recommendations key={route.hogar ?? ''} navigate={navigate} householdId={route.hogar ?? undefined} />}
            {route.path === '/oferta' && <OfferCheck navigate={navigate} />}
            {route.path === '/catalogo' && <Catalog />}
            {route.path === '/aprender' && <Learn navigate={navigate} topic={isLearnTopic(route.tema) ? route.tema : undefined} from={safeReturnPath(route.desde) ?? undefined} />}
            {route.path === '/equipos' && <Showcase navigate={navigate} itemId={route.id ?? undefined} kitId={route.kit ?? undefined} explain={route.vista === 'funciona'} />}
            {route.path === '/contacto' && <Contact />}
          </ScreenBoundary>
        )}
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
