import { prepareOfflineFlow } from './app/prepareOfflineFlow';
import { lazy, useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './ui/icons';
import { useApp } from './app/AppContext';
import { Home } from './screens/Home';
import { currentSelection, householdPath, resultPath, systemPath } from './app/selection';
import { isLearnTopic, safeReturnPath } from './domain/learn/topics';
import type { AppState } from './domain/persistence/storage';
import { ScreenBoundary } from './ui/ScreenBoundary';
import { THEME_META, useTheme } from './app/theme';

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
const NeedsWizard = lazy(() => import('./screens/NeedsWizard').then((m) => ({ default: m.NeedsWizard })));
const KitCheck = lazy(() => import('./screens/KitCheck').then((m) => ({ default: m.KitCheck })));

/**
 * La barra sigue el recorrido real: mi casa → mi sistema → resultado. Cada
 * destino abre lo que ya está guardado; nunca crea una casa nueva por tocarlo.
 */
const NAV: Array<{ label: string; icon: IconName; activePaths: string[]; to: (state: AppState) => string }> = [
  { label: 'Inicio', icon: 'home', activePaths: ['/', '/mas', '/necesidades', '/oferta', '/catalogo', '/equipos', '/aprender'], to: () => '/' },
  { label: 'Mi casa', icon: 'plug', activePaths: ['/hogar', '/comprobar'], to: (state) => currentSelection(state).household ? householdPath(state) : '/necesidades' },
  { label: 'Sistema', icon: 'inverter', activePaths: ['/instalacion', '/recomendar'], to: (state) => currentSelection(state).household ? systemPath(state) : '/necesidades' },
  { label: 'Resultado', icon: 'grid', activePaths: ['/resultado', '/simulacion'], to: (state) => currentSelection(state).installation ? resultPath(state) : '/necesidades' },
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
    perfil: params.get('perfil'),
    vista: params.get('vista'),
    scenario: params.get('escenario'),
    gridHours: params.get('red') ? Number(params.get('red')) : undefined,
    cookingMode: params.get('cocina') === 'flexible' ? 'flexible' as const : 'usual' as const,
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
    '/necesidades': '¿Qué necesitas?',
    '/comprobar': 'Comprobar mi kit',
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
  if (path === '/comprobar') {
    if (desde) return safeReturnPath(desde) ?? '/';
    if (kit) return `/recomendar?kit=${kit}`;
    return '/';
  }
  if (path === '/equipos' && (id !== null || kit !== null)) return '/equipos';
  return '/';
}

export default function App() {
  useEffect(prepareOfflineFlow, []);
  const { route, navigate } = useHashRoute();
  const { state, persistenceError } = useApp();
  const [theme, setTheme] = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  // `/mas` era un menú intermedio: los enlaces antiguos llevan al inicio.
  const isHome = route.path === '/' || route.path === '/mas';
  const selection = currentSelection(state);

  const startSimulationPath = () => {
    if (selection.installation) return `/simulacion?id=${selection.installation.id}`;
    if (selection.household) return `/instalacion?hogar=${selection.household.id}`;
    return '/necesidades';
  };

  const secondaryLinks = [
    { label: 'Revisar una oferta', desc: 'Comprueba compatibilidad antes de comprar', icon: 'shield' as IconName, to: '/oferta' },
    { label: 'Catálogo de equipos', desc: 'Paneles, baterías, inversores y kits', icon: 'catalog' as IconName, to: '/equipos' },
    { label: 'Mis equipos', desc: 'Equipos guardados y manuales', icon: 'layers' as IconName, to: '/catalogo' },
    { label: 'Aprender', desc: 'Guía práctica sobre energía solar', icon: 'spark' as IconName, to: '/aprender' },
    { label: 'Kits recomendados', desc: 'Propuestas según tus necesidades', icon: 'calculator' as IconName, to: selection.household ? `/recomendar?hogar=${selection.household.id}` : '/necesidades' },
  ];

  useEffect(() => {
    setMenuOpen(false);
  }, [route.path]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuBtnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const navigateAndClose = (path: string) => {
    setMenuOpen(false);
    navigate(path);
  };

  return (
    <div className={`app${isHome ? ' app--home' : ''}`}>
      <header className={`topbar ${isHome ? 'topbar--home' : 'topbar--inner-page'}`}>
        <div className="topbar__inner">
          <div className="topbar__left">
            {!isHome && (
              <button
                type="button"
                className="topbar__back topbar__back--icon"
                onClick={() => navigate(backTarget(route))}
                aria-label="Volver"
              >
                <Icon name="chevron" size={22} />
              </button>
            )}
            {!isHome && <strong className="topbar__page-title">{headerTitle(route.path)}</strong>}

            <button
              type="button"
              className={`topbar__brand ${isHome ? 'is-visible-mobile' : 'is-desktop-only'}`}
              onClick={() => navigate('/')}
            >
              <span className="topbar__mark" aria-hidden="true"><Icon name="sun" size={19} /></span>
              <span className="topbar__name">
                <strong>Fotovolt Cuba</strong>
                <small>Simulador fotovoltaico</small>
              </span>
            </button>
          </div>

          <nav className="topbar__nav" aria-label="Navegación principal de escritorio">
            {NAV.map((item) => {
              const active = item.activePaths.includes(route.path);
              return (
                <button
                  type="button"
                  key={item.label}
                  className={`topbar__nav-item ${active ? 'is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => navigate(item.to(state))}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="topbar__right">
            <div className="theme-switch" role="group" aria-label="Tema visual">
              {(['white', 'black'] as const).map((variant) => (
                <button
                  type="button"
                  key={variant}
                  className={`theme-switch__btn ${theme === variant ? 'is-active' : ''}`}
                  aria-pressed={theme === variant}
                  aria-label={`Tema ${THEME_META[variant].label}`}
                  onClick={() => setTheme(variant)}
                >
                  <Icon name={variant === 'white' ? 'sun' : 'moon'} size={18} />
                  <span className="theme-switch__label">{THEME_META[variant].shortLabel}</span>
                </button>
              ))}
            </div>

            <button type="button" className="btn btn--primary topbar__cta" onClick={() => navigate(startSimulationPath())}>
              Iniciar simulación
            </button>

            <button
              ref={menuBtnRef}
              type="button"
              className="topbar__menu-btn"
              aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              <Icon name={menuOpen ? 'close' : 'menu'} size={20} />
            </button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div
          className="mobile-drawer-backdrop"
          onClick={() => {
            setMenuOpen(false);
            menuBtnRef.current?.focus();
          }}
        >
          <div
            id="mobile-menu"
            className="mobile-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Secciones secundarias"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mobile-drawer__head">
              <strong>Más secciones</strong>
              <button
                type="button"
                className="icon-btn"
                aria-label="Cerrar menú"
                onClick={() => {
                  setMenuOpen(false);
                  menuBtnRef.current?.focus();
                }}
              >
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="mobile-drawer__list">
              {secondaryLinks.map((item) => (
                <button
                  type="button"
                  key={item.to}
                  className={`mobile-drawer__item ${route.path === item.to.split('?')[0] ? 'is-active' : ''}`}
                  onClick={() => navigateAndClose(item.to)}
                >
                  <Icon name={item.icon} size={20} />
                  <span>
                    <strong>{item.label}</strong>
                    <small>{item.desc}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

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
            {route.path === '/simulacion' && <Simulation navigate={navigate} installationId={route.id ?? undefined} fixedScenarioId={route.scenario ?? undefined} gridHours={route.gridHours} cookingMode={route.cookingMode} />}
            {route.path === '/resultado' && <Result key={route.id ?? 'actual'} navigate={navigate} installationId={route.id ?? undefined} />}
            {route.path === '/necesidades' && <NeedsWizard navigate={navigate} />}
            {route.path === '/recomendar' && <Recommendations key={route.hogar ?? route.perfil ?? ''} navigate={navigate} householdId={route.hogar ?? undefined} quickProfileId={route.perfil ?? undefined} />}
            {route.path === '/comprobar' && <KitCheck key={route.id ?? 'actual'} navigate={navigate} installationId={route.id ?? undefined} />}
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
