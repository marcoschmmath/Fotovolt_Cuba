import { prepareOfflineFlow } from './app/prepareOfflineFlow';
import { lazy, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './ui/icons';
import { useApp } from './app/AppContext';
import { Home } from './screens/Home';
import { HouseholdManager } from './screens/HouseholdManager';
import { currentSelection } from './app/selection';
import { isLearnTopic, safeReturnPath } from './domain/learn/topics';
import type { AppState } from './domain/persistence/storage';
import type { CustomKitSelection } from './domain/catalog/customKit';
import { ScreenBoundary } from './ui/ScreenBoundary';
import { EquipmentBoundary } from './app/EquipmentBoundary';
import { THEME_META, useTheme } from './app/theme';
import { ProvinceSelector } from './ui/ProvinceSelector';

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
const KitCheckResultScreen = lazy(() => import('./screens/KitCheckResult').then((m) => ({ default: m.KitCheckResultScreen })));

/**
 * Navegación principal del recorrido comercial nuevo:
 * Inicio → provincia → equipos → kits / Aprender / Instalador.
 * El editor de vivienda, el diseño manual y la simulación detallada siguen
 * disponibles como herramientas avanzadas en el menú secundario.
 */
const NAV: Array<{ label: string; icon: IconName; activePaths: string[]; to: (state: AppState) => string }> = [
  { label: 'Inicio', icon: 'home', activePaths: ['/', '/mas'], to: () => '/' },
  {
    label: 'Kits',
    icon: 'calculator',
    activePaths: ['/necesidades', '/hogar', '/recomendar', '/comprobar', '/resultado-kit'],
    to: (state) => state.province && currentSelection(state).household
      ? `/hogar?id=${currentSelection(state).household!.id}&nuevo=kit`
      : state.province
        ? '/hogar?nuevo=kit'
        : '/necesidades',
  },
  { label: 'Equipos', icon: 'catalog', activePaths: ['/equipos'], to: () => '/equipos' },
  { label: 'Aprender', icon: 'spark', activePaths: ['/aprender'], to: () => '/aprender' },
  { label: 'Instalador', icon: 'phone', activePaths: ['/contacto'], to: () => '/contacto' },
];

const parse = (hash: string) => {
  const [path, query = ''] = hash.replace(/^#/, '').split('?');
  const params = new URLSearchParams(query);
  const pasoRaw = Number(params.get('paso'));
  const customKit: CustomKitSelection | undefined = params.get('kitcustom') === '1'
    ? {
        panelId: params.get('kitpanel') ?? '',
        panelCount: Number(params.get('kitpanelcount') ?? 1),
        ...(params.get('kitstation')
          ? { powerStationId: params.get('kitstation')! }
          : {
              batteryId: params.get('kitbattery') ?? '',
              batteryCount: Number(params.get('kitbatterycount') ?? 1),
              inverterId: params.get('kitinverter') ?? '',
            }),
      }
    : undefined;
  return {
    path: path || '/',
    id: params.get('id'),
    kit: params.get('kit'),
    perfil: params.get('perfil'),
    vista: params.get('vista'),
    origen: params.get('origen'),
    analisis: params.get('analisis'),
    scenario: params.get('escenario'),
    gridHours: params.get('red') ? Number(params.get('red')) : undefined,
    cookingMode: params.get('cocina') === 'flexible' ? 'flexible' as const : 'usual' as const,
    hogar: params.get('hogar'),
    nuevo: params.get('nuevo'),
    exigir24: params.get('exigir24') === '1',
    tema: params.get('tema'),
    desde: params.get('desde'),
    paso: Number.isInteger(pasoRaw) && pasoRaw >= 1 ? pasoRaw : undefined,
    customKit,
  };
};

function useHashRoute() {
  const read = () => parse(window.location.hash || '#/');
  const scrollToTop = () => {
    const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    window.scrollTo({ top: 0, behavior });
  };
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
        scrollToTop();
      }
      programmatic.current = false;
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = (path: string) => {
    if (window.location.hash === `#${path}`) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    programmatic.current = true;
    window.location.hash = path;
  };
  return { route, navigate };
}

function headerTitle(path: string, analysis?: string | null): string {
  if (path === '/resultado' && analysis) {
    return ({ power: 'Potencia y demanda', battery: 'Carga de la batería', loads: 'Picos y arranques' } as Record<string, string>)[analysis] ?? 'Análisis del sistema';
  }
  const titles: Record<string, string> = {
    '/hogar': 'Mi casa',
    '/instalacion': 'Mi sistema',
    '/simulacion': 'Un día con tu sistema',
    '/resultado': 'Resultado',
    '/oferta': 'Revisar una oferta',
    '/recomendar': 'Kits recomendados',
    '/necesidades': 'Provincia',
    '/comprobar': 'Resultado del kit',
    '/resultado-kit': 'Resultado del kit',
    '/catalogo': 'Mis equipos',
    '/equipos': 'Catálogo de equipos',
    '/aprender': 'Aprender',
    '/contacto': 'Instalador',
  };
  return titles[path] ?? 'Fotovolt Cuba';
}

/** La flecha vuelve al paso anterior del mismo recorrido, no al flujo legado. */
function backTarget({ path, id, desde, kit, hogar, analisis, nuevo, exigir24, customKit }: ReturnType<typeof parse>): string {
  if (path === '/resultado' && analisis) return `/resultado${id ? `?id=${id}` : ''}`;
  if (path === '/aprender') return safeReturnPath(desde) ?? '/';
  if (path === '/simulacion' && id) return `/resultado?id=${id}`;
  if (path === '/resultado-kit' || path === '/comprobar') return safeReturnPath(desde) ?? (hogar ? `/recomendar?hogar=${hogar}` : '/necesidades');
  if (path === '/necesidades') return '/';
  if (path === '/hogar' && nuevo === 'kit' && customKit) {
    const params = new URLSearchParams({
      kitcustom: '1',
      kitpanel: customKit.panelId,
      kitpanelcount: String(customKit.panelCount),
    });
    if (customKit.powerStationId) {
      params.set('kitstation', customKit.powerStationId);
    } else {
      params.set('kitbattery', customKit.batteryId ?? '');
      params.set('kitbatterycount', String(customKit.batteryCount ?? 1));
      params.set('kitinverter', customKit.inverterId ?? '');
    }
    return `/equipos?${params.toString()}`;
  }
  if (path === '/hogar' && nuevo === 'kit') return '/necesidades';
  if (path === '/recomendar') return (hogar ? `/hogar?id=${hogar}&nuevo=kit` : '/hogar?nuevo=kit') + (exigir24 ? '&exigir24=1' : '');
  if (path === '/comprobar') {
    if (desde) return safeReturnPath(desde) ?? '/necesidades';
    if (kit) return `/recomendar?kit=${kit}`;
    if (hogar) return `/recomendar?hogar=${hogar}`;
    return '/necesidades';
  }
  if (path === '/equipos' && id !== null) return safeReturnPath(desde) ?? '/equipos';
  if (path === '/equipos' && kit !== null) return '/equipos';
  return '/';
}

export default function App() {
  useEffect(prepareOfflineFlow, []);
  const { route, navigate } = useHashRoute();
  const { state, persistenceError, patch, setKitCheckResult } = useApp();
  const [theme, setTheme] = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  // `/mas` era un menú intermedio: los enlaces antiguos llevan al inicio.
  const isHome = route.path === '/' || route.path === '/mas';
  const selection = currentSelection(state);

  // El progreso acompaña solo las pantallas de configuración; Inicio y Resultados
  // conservan su propio diseño y navegación, sin duplicar indicadores.
  const flowRoutes: Record<string, number> = {
    '/necesidades': 1,
    '/recomendar': 3,
    '/comprobar': 4,
    '/resultado-kit': 4,
  };
  const flowStep = route.path === '/hogar' && route.nuevo === 'kit' ? 2 : flowRoutes[route.path];
  const showWorkflowProgress = flowStep !== undefined;
  const flowHouseholdId = route.hogar
    ?? state.installations.find((item) => item.id === route.id)?.householdProfileId
    ?? selection.household?.id;
  const flowRequireBlackout = route.exigir24
    || state.installations.find((item) => item.id === route.id)?.requireBlackout === true;
  const equipmentStepTarget = (flowHouseholdId
    ? `/hogar?id=${encodeURIComponent(flowHouseholdId)}&nuevo=kit`
    : '/hogar?nuevo=kit') + (flowRequireBlackout ? '&exigir24=1' : '');
  const recommendationStepTarget = (flowHouseholdId
    ? `/recomendar?hogar=${encodeURIComponent(flowHouseholdId)}`
    : '/recomendar') + (flowRequireBlackout ? '&exigir24=1' : '');
  const isKitFlow = ['/necesidades', '/recomendar', '/comprobar', '/resultado-kit', '/resultado'].includes(route.path)
    || (route.path === '/hogar' && route.nuevo === 'kit');
  const secondaryLinks = [
    { label: 'Revisar una oferta', desc: 'Comprueba un kit que ya estás valorando', icon: 'shield' as IconName, to: '/oferta' },
    { label: 'Mis equipos', desc: 'Equipos guardados y fichas manuales', icon: 'layers' as IconName, to: '/catalogo' },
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
            {!isHome && <strong className="topbar__page-title">{headerTitle(route.path, route.analisis)}</strong>}

            <button
              type="button"
              className={`topbar__brand ${isHome ? 'is-visible-mobile' : 'is-desktop-only'}`}
              onClick={() => navigate('/')}
            >
              <span className="topbar__mark" aria-hidden="true"><img src="/app/icons/fotovolt-cuba-logo.svg" alt="" width="38" height="38" /></span>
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

            {!isKitFlow && (
              <button
                type="button"
                className="btn btn--primary topbar__cta"
                onClick={() => {
                  if (!state.province) {
                    navigate('/necesidades');
                  } else if (isHome && selection.installation) {
                    setKitCheckResult(null);
                    navigate(`/resultado-kit?id=${selection.installation.id}&desde=${encodeURIComponent('/recomendar?hogar=' + selection.installation.householdProfileId + (selection.installation.requireBlackout ? '&exigir24=1' : ''))}`);
                  } else if (isHome && selection.household) {
                    navigate(`/recomendar?hogar=${selection.household.id}`);
                  } else {
                    navigate('/hogar?nuevo=kit');
                  }
                }}
              >
                {isHome ? (selection.installation ? 'Ver resultado del kit' : 'Encontrar mi kit') : 'Nuevo kit'}
              </button>
            )}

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
              <strong>Más recursos</strong>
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
            <section className="mobile-drawer__province" aria-label="Preferencia de provincia">
              <ProvinceSelector
                id="drawer-province"
                value={state.province}
                onChange={(province) => patch({ province })}
                label="Provincia para tus recomendaciones"
                compact
              />
            </section>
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
            <HouseholdManager />
            <div className="app-version" aria-label={`Versión ${__APP_VERSION__}`}>
              <span>Fotovolt Cuba</span>
              <strong>v{__APP_VERSION__}</strong>
            </div>
          </div>
        </div>
      )}

      {showWorkflowProgress && (
        <nav className="workflow-progress" aria-label="Progreso del sistema solar">
          <div className="workflow-progress__meta">
            <strong>Tu sistema solar</strong>
            <span>Etapa {flowStep} de 4</span>
          </div>
          <div className="workflow-progress__track" aria-label="Etapas completadas">
            {([1, 2, 3, 4] as const).map((step) => {
              const target = ['/necesidades', equipmentStepTarget, recommendationStepTarget, '/resultado-kit'][step - 1];
              const labels = ['Provincia', 'Equipos', 'Kits', 'Resultado'];
              const canReturn = step < flowStep;
              return (
                <button
                  key={step}
                  type="button"
                  className={`workflow-progress__segment${step <= flowStep ? ' is-complete' : ''}`}
                  aria-label={`Ir a ${labels[step - 1]}`}
                  aria-current={step === flowStep ? 'step' : undefined}
                  disabled={!canReturn}
                  onClick={() => navigate(target)}
                />
              );
            })}
          </div>
          <div className="workflow-progress__labels">
            {([
              { label: 'Inicio', target: '/' },
              { label: 'Provincia', target: '/necesidades', step: 1 },
              { label: 'Equipos', target: equipmentStepTarget, step: 2 },
              { label: 'Kits', target: recommendationStepTarget, step: 3 },
              { label: 'Resultado', target: '/resultado-kit', step: 4 },
            ] as Array<{ label: string; target: string; step?: number }>).map((item) => {
              const canReturn = item.step === undefined || item.step < flowStep;
              const isCurrent = item.step === flowStep;
              return (
                <button
                  key={item.label}
                  type="button"
                  className={isCurrent ? 'is-current' : ''}
                  disabled={!canReturn}
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={() => navigate(item.target)}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {persistenceError && (
        <div className="persistence-notice" role="alert" aria-live="assertive">
          <strong>No se pudieron guardar tus cambios.</strong>
          <span>Los cambios recientes solo permanecen en esta sesión y podrían perderse si cierras o recargas la página. Comprueba el espacio disponible y el almacenamiento del navegador. Se volverá a intentar guardar cuando realices otro cambio.</span>
        </div>
      )}

      <main className={`app__body ${route.path === '/simulacion' ? 'app__body--fit' : ''} ${route.path === '/oferta' ? 'app__body--offer' : ''}`} tabIndex={-1}>
        {isHome && <Home navigate={navigate} />}
        {!isHome && (
          <ScreenBoundary key={route.path}>
            {route.path === '/hogar' && <HouseholdWizard key={`${route.id ?? 'nueva'}-${route.nuevo ?? ''}-${route.customKit ? 'personalizado' : 'normal'}`} navigate={navigate} householdId={route.id ?? undefined} initialStep={route.paso} recommendAfterAppliances={route.nuevo === 'kit'} initialRequireBlackout={route.exigir24} customKitSelection={route.customKit} />}
            {route.path === '/instalacion' && <SystemWizard key={`${route.id ?? 'nueva'}-${route.hogar ?? ''}`} navigate={navigate} installationId={route.id ?? undefined} initialHouseholdId={route.hogar ?? undefined} />}
            {route.path === '/simulacion' && <Simulation navigate={navigate} installationId={route.id ?? undefined} fixedScenarioId={route.scenario ?? undefined} gridHours={route.gridHours} cookingMode={route.cookingMode} />}
            {route.path === '/resultado' && <Result key={route.id ?? 'actual'} navigate={navigate} installationId={route.id ?? undefined} analysisSection={route.analisis === 'power' || route.analisis === 'battery' || route.analisis === 'loads' ? route.analisis : undefined} />}
            {route.path === '/necesidades' && <NeedsWizard navigate={navigate} />}
            {route.path === '/recomendar' && <Recommendations key={`${route.hogar ?? 'actual'}-${route.exigir24}`} navigate={navigate} householdId={route.hogar ?? undefined} requireBlackout={route.exigir24} />}
            {(route.path === '/comprobar' || route.path === '/resultado-kit') && <KitCheckResultScreen key={route.id ?? 'actual'} navigate={navigate} installationId={route.id ?? undefined} fromPath={safeReturnPath(route.desde) ?? '/necesidades'} />}
            {route.path === '/oferta' && <EquipmentBoundary><OfferCheck navigate={navigate} /></EquipmentBoundary>}
            {route.path === '/catalogo' && <Catalog />}
            {route.path === '/aprender' && <Learn navigate={navigate} topic={isLearnTopic(route.tema) ? route.tema : undefined} from={safeReturnPath(route.desde) ?? undefined} />}
            {route.path === '/equipos' && <EquipmentBoundary><Showcase navigate={navigate} itemId={route.id ?? undefined} kitId={route.kit ?? undefined} explain={route.vista === 'funciona'} initialCustomKit={route.customKit} readOnly={route.origen === 'kit'} returnPath={safeReturnPath(route.desde) ?? undefined} /></EquipmentBoundary>}
            {route.path === '/contacto' && <Contact installationId={route.id ?? undefined} gridHours={route.gridHours} cookingMode={route.cookingMode} />}
          </ScreenBoundary>
        )}
      </main>

      {createPortal(
        <nav className="bottom-nav" aria-label="Navegación principal">
          {NAV.filter((item) => item.label !== 'Aprender').map((item) => {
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
        </nav>,
        document.body,
      )}
    </div>
  );
}
