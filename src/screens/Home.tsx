import { lazy } from 'react';
import { useApp } from '../app/AppContext';
import { currentSelection } from '../app/selection';
import { Icon } from '../ui/icons';
import { plural } from '../ui/components';
import { ScreenBoundary } from '../ui/ScreenBoundary';
import { HomeCommercial } from './home/HomeCommercial';

const HomeEnergy = lazy(() => import('./home/HomeEnergy'));

/**
 * Inicio presenta una sola entrada al recorrido kit-first.
 * Las viviendas guardadas se reutilizan como contexto de recomendación;
 * el diseño manual y la edición antigua ya no compiten como rutas principales.
 */
export function Home({ navigate }: { navigate: (path: string) => void }) {
  const { state, patch, setKitCheckResult } = useApp();
  const households = state.households;
  const current = currentSelection(state);
  const home = current.household;
  const selectedKit = current.installation && current.installation.panelCount > 0 && current.installation.batteryCount > 0
    ? current.installation
    : null;

  const selectedKitReturnPath = selectedKit
    ? `/recomendar?hogar=${selectedKit.householdProfileId}${selectedKit.requireBlackout ? '&exigir24=1' : ''}`
    : '';
  const primaryPath = selectedKit
    ? `/resultado-kit?id=${selectedKit.id}&desde=${encodeURIComponent(selectedKitReturnPath)}`
    : home
      ? `/hogar?id=${home.id}&nuevo=kit`
      : state.province ? '/hogar?nuevo=kit' : '/necesidades';
  const primaryLabel = selectedKit
    ? 'Ver resultado del kit'
    : home
      ? 'Revisar lo que quieres mantener encendido en esta casa'
      : state.province ? 'Elegir qué mantener encendido' : 'Encontrar mi kit';


  return (
    <div className="stack home">
      <section className="home-simulator" aria-labelledby="home-title">
        {import.meta.env.MODE !== 'android' && (
          <img className="home-hero__image" src="/app/images/solar-home-hero.webp" alt="Casa equipada con paneles solares en el techo" />
        )}
        <div className="home-hero">
          <span className="home-hero__badge">
            <Icon name="bolt" size={17} />
            <span>Soluciones fotovoltaicas para hogares en Cuba</span>
          </span>
          <h1 id="home-title">
            {home
              ? <>Encuentra el kit solar para <span className="home-hero__accent">{home.name}</span></>
              : <>Que los apagones no decidan por <span className="home-hero__accent">tu casa.</span></>}
          </h1>
          <p>Elige qué mantener encendido y encuentra kits pensados para tu casa.</p>
          <div className="home-simulator__actions">
            <button type="button" className="btn home-hero__cta" onClick={() => { if (selectedKit) setKitCheckResult(null); navigate(primaryPath); }}>
              <Icon name="play" size={19} className="home-hero__play" />
              <span>{primaryLabel}</span>
              <Icon name="chevron" size={20} />
            </button>
            <button type="button" className="btn home-hero__offer" onClick={() => navigate('/oferta')}>
              <Icon name="shield" size={18} />
              <span>Ya tengo una oferta</span>
            </button>
          </div>
        </div>

        {home && (
          <section className="home-household-card" aria-label="Vivienda seleccionada">
            <div className="home-household-card__icon"><Icon name="house" size={22} /></div>
            <div className="home-household-card__copy">
              <strong>{home.name}</strong>
              <span>
                <ScreenBoundary inline={`${home.appliances.length} ${plural(home.appliances.length, 'equipo')}`}>
                  <HomeEnergy home={home} params={selectedKit?.params} />
                </ScreenBoundary>
              </span>
            </div>
            {selectedKit && <span className="home-household-card__status">Kit seleccionado</span>}
          </section>
        )}

        {households.length > 1 && (
          <div className="chip-grid home-households" role="group" aria-label="Elegir vivienda">
            {households.map((item) => (
              <button
                type="button"
                key={item.id}
                className={`chip ${item.id === home?.id ? 'chip--active' : ''}`}
                aria-pressed={item.id === home?.id}
                onClick={() => patch({ activeHouseholdId: item.id, activeInstallationId: null })}
              >
                {item.name}
              </button>
            ))}
          </div>
        )}
      </section>

      <HomeCommercial navigate={navigate} />


    </div>
  );
}
