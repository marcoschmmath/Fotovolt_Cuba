import { copyName, MAX_NAME_LENGTH } from '../domain/core/names';
import { lazy, useState } from 'react';
import { useApp } from '../app/AppContext';
import { currentSelection } from '../app/selection';
import { Button, Note, plural } from '../ui/components';
import { Icon } from '../ui/icons';
import { uid } from '../domain/persistence/storage';
import { ScreenBoundary } from '../ui/ScreenBoundary';
import { HomeCommercial } from './home/HomeCommercial';

const HomeEnergy = lazy(() => import('./home/HomeEnergy'));

/**
 * Inicio presenta una sola entrada al recorrido kit-first.
 * Las viviendas guardadas se reutilizan como contexto de recomendación;
 * el diseño manual y la edición antigua ya no compiten como rutas principales.
 */
export function Home({ navigate }: { navigate: (path: string) => void }) {
  const { state, patch } = useApp();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');

  const households = state.households;
  const current = currentSelection(state);
  const home = current.household;
  const selectedKit = current.installation?.recommendationTier
    ? current.installation
    : null;

  const primaryPath = selectedKit
    ? `/comprobar?id=${selectedKit.id}`
    : home
      ? `/recomendar?hogar=${home.id}`
      : '/necesidades';
  const primaryLabel = selectedKit
    ? 'Comprobar mi kit'
    : home
      ? 'Ver kits para esta vivienda'
      : 'Encontrar mi kit';

  const duplicateHousehold = (id: string) => {
    const source = households.find((item) => item.id === id);
    if (!source) return;
    const idMap = new Map<string, string>();
    const appliances = source.appliances.map((item) => {
      const nextId = uid('app');
      idMap.set(item.id, nextId);
      return { ...item, id: nextId };
    });
    const created = {
      ...source,
      id: uid('hogar'),
      name: copyName(source.name),
      appliances,
      night: { essentialIds: source.night.essentialIds.map((id) => idMap.get(id)).filter((id): id is string => Boolean(id)) },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    patch((currentState) => ({
      households: [...currentState.households, created],
      activeHouseholdId: created.id,
      activeInstallationId: null,
    }));
  };

  const deleteHousehold = (id: string) => {
    patch((currentState) => ({
      households: currentState.households.filter((item) => item.id !== id),
      installations: currentState.installations.filter((item) => item.householdProfileId !== id),
      simulations: currentState.simulations.filter((item) => item.householdProfileId !== id),
      activeHouseholdId: currentState.households.find((item) => item.id !== id)?.id ?? '',
      activeInstallationId: null,
    }));
    setConfirmDelete(null);
  };

  const renameHousehold = (id: string, name: string) => {
    patch((currentState) => ({
      households: currentState.households.map((item) => (
        item.id === id ? { ...item, name, updatedAt: new Date().toISOString() } : item
      )),
    }));
    setRenaming(null);
    setNameDraft('');
  };

  return (
    <div className="stack home">
      <section className="home-simulator" aria-labelledby="home-title">
        <img className="home-hero__image" src="/images/solar-home-hero.webp" alt="Casa equipada con paneles solares en el techo" />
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
          <p>
            Elige qué necesitas mantener encendido, compara kits compatibles y comprueba
            cómo responderían con los horarios de la red eléctrica.
          </p>
          <div className="home-simulator__actions">
            <button type="button" className="btn home-hero__cta" onClick={() => navigate(primaryPath)}>
              <Icon name="play" size={19} className="home-hero__play" />
              <span>{primaryLabel}</span>
              <Icon name="chevron" size={20} />
            </button>
            <button type="button" className="btn home-hero__offer" onClick={() => navigate('/oferta')}>
              <Icon name="shield" size={18} />
              <span>Ya tengo una oferta</span>
            </button>
          </div>
          <span className="home-hero__support">Un solo recorrido · desde tus necesidades hasta la comprobación del kit</span>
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

      {households.length > 0 && (
        <details className="more-info home-manage">
          <summary>Administrar viviendas guardadas ({households.length})</summary>
          <p className="home-manage__hint">Puedes reutilizar una vivienda para pedir otra recomendación sin volver a introducir sus equipos.</p>
          {households.map((household) => {
            const installations = state.installations.filter((item) => item.householdProfileId === household.id);
            const simulations = state.simulations.filter((item) => item.householdProfileId === household.id);
            return (
              <div key={household.id} className="manage-row">
                {renaming === household.id ? (
                  <div className="rename-row">
                    <input
                      className="text-field"
                      maxLength={MAX_NAME_LENGTH}
                      value={nameDraft}
                      onChange={(event) => setNameDraft(event.target.value)}
                      aria-label="Nuevo nombre de la vivienda"
                    />
                    <Button icon="check" onClick={() => renameHousehold(household.id, nameDraft.trim() || household.name)}>Guardar</Button>
                  </div>
                ) : (
                  <strong>{household.name}</strong>
                )}
                {confirmDelete === household.id ? (
                  <Note level="warning" title={`¿Eliminar «${household.name}»?`}>
                    Se eliminarán sus {installations.length} {plural(installations.length, 'instalación', 'instalaciones')} y {simulations.length} resultados guardados. Las demás viviendas no se modifican.
                    <div className="chip-grid">
                      <Button variant="danger" icon="trash" onClick={() => deleteHousehold(household.id)}>Sí, eliminar</Button>
                      <Button variant="quiet" onClick={() => setConfirmDelete(null)}>Cancelar</Button>
                    </div>
                  </Note>
                ) : (
                  <div className="link-row">
                    <button type="button" className="linkish" onClick={() => duplicateHousehold(household.id)}>Duplicar</button>
                    <button type="button" className="linkish" onClick={() => { setRenaming(household.id); setNameDraft(household.name); }}>Renombrar</button>
                    <button type="button" className="linkish linkish--danger" onClick={() => setConfirmDelete(household.id)}>Eliminar</button>
                  </div>
                )}
              </div>
            );
          })}
        </details>
      )}
    </div>
  );
}
