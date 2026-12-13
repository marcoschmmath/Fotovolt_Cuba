import { copyName, MAX_NAME_LENGTH } from '../domain/core/names';
import { coveragePercent } from '../ui/coverageText';
import { lazy, useState } from 'react';
import { useApp } from '../app/AppContext';
import { currentSelection } from '../app/selection';
import { Button, Note, fmtKwh, fmtW, plural } from '../ui/components';
import { Icon } from '../ui/icons';
import { uid } from '../domain/persistence/storage';

import { ScreenBoundary } from '../ui/ScreenBoundary';
import { HomeCommercial } from './home/HomeCommercial';

const HomeEnergy = lazy(() => import('./home/HomeEnergy'));
const HomeVerdict = lazy(() => import('./home/HomeVerdict'));
const RESULT_HINT = 'Te decimos si alcanza y cuándo fallaría.';

/**
 * Inicio: portada centrada, seguida del recorrido de tres
 * pasos (casa → sistema → resultado) y gestión de datos guardados.
 */
export function Home({ navigate }: { navigate: (path: string) => void }) {
  const { state, patch } = useApp();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');

  const households = state.households;
  const installations = state.installations;
  const simulations = state.simulations;

  const duplicateHousehold = (id: string) => {
    const source = households.find((h) => h.id === id);
    if (!source) return;
    // Identificadores nuevos: la copia es independiente del original.
    const idMap = new Map<string, string>();
    const appliances = source.appliances.map((a) => {
      const nextId = uid('app');
      idMap.set(a.id, nextId);
      return { ...a, id: nextId };
    });
    const created = {
      ...source,
      id: uid('hogar'),
      name: copyName(source.name),
      appliances,
      night: { essentialIds: source.night.essentialIds.map((x) => idMap.get(x)).filter((x): x is string => Boolean(x)) },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    patch((current) => ({
      households: [...current.households, created],
      activeHouseholdId: created.id,
    }));
  };

  const deleteHousehold = (id: string) => {
    const household = households.find((h) => h.id === id);
    if (!household) return;
    patch((current) => ({
      households: current.households.filter((h) => h.id !== id),
      installations: current.installations.filter((i) => i.householdProfileId !== id),
      simulations: current.simulations.filter((s) => s.householdProfileId !== id),
      activeHouseholdId: current.households.find((h) => h.id !== id)?.id ?? '',
      activeInstallationId: null,
    }));
    setConfirmDelete(null);
  };

  const renameHousehold = (id: string, name: string) => {
    patch((current) => ({
      households: current.households.map((h) => (h.id === id ? { ...h, name, updatedAt: new Date().toISOString() } : h)),
    }));
    setRenaming(null);
    setNameDraft('');
  };

  const current = currentSelection(state);
  const home = current.household;
  const chosen = current.installation;
  const equipmentLine = (inst: (typeof installations)[number]) => {
    const panel = state.panels.find((p) => p.id === inst.panelId);
    const battery = state.batteries.find((b) => b.id === inst.batteryId);
    const inverter = state.inverters.find((i) => i.id === inst.inverterId);
    return `${inst.panelCount} × ${panel?.powerW ?? 0} W · ${inst.batteryCount} × ${battery?.nominalKwh ?? 0} kWh · inversor ${inverter ? fmtW(inverter.ratedW) : '—'}`;
  };
  const quickKitSelected = Boolean(chosen?.recommendationTier);
  const openHousehold = () => navigate(home ? `/hogar?id=${home.id}` : '/hogar');
  const openSystem = () => home && navigate(chosen ? `/instalacion?id=${chosen.id}` : `/instalacion?hogar=${home.id}`);
  const openKitCheck = () => chosen && navigate(`/comprobar?id=${chosen.id}`);
  const openResult = () => chosen && navigate(`/resultado?id=${chosen.id}`);
  const step = !home ? 1 : !chosen ? 2 : 3;

  const primaryCta = !home
    ? { label: 'Comenzar', run: () => navigate('/necesidades') }
    : quickKitSelected
      ? { label: 'Comprobar mi kit', run: openKitCheck }
      : !chosen
        ? { label: 'Elegir sistema', run: openSystem }
        : { label: 'Ver resultado', run: openResult };

  const energyNode = home ? (
    <ScreenBoundary inline={`${home.appliances.length} ${plural(home.appliances.length, 'equipo')}`}>
      <HomeEnergy home={home} params={chosen?.params} />
    </ScreenBoundary>
  ) : undefined;

  const verdictNode = home && chosen && chosen.panelCount > 0 && chosen.batteryCount > 0 ? (
    <ScreenBoundary inline={RESULT_HINT}>
      <HomeVerdict home={home} installation={chosen} fallback={RESULT_HINT} />
    </ScreenBoundary>
  ) : undefined;

  const steps = [
    {
      icon: 'house' as const,
      title: home ? (quickKitSelected ? 'Tus necesidades' : 'Tu casa') : 'Encuentra tu kit',
      detail: energyNode ?? 'Primero descubre qué soluciones pueden cubrir tus necesidades. Los equipos reales los pediremos después.',
      action: home ? (quickKitSelected ? 'Revisar' : 'Cambiar') : 'Elegir',
      run: home ? (quickKitSelected ? openKitCheck : openHousehold) : () => navigate('/necesidades'),
      enabled: true,
    },
    {
      icon: 'solar-panel' as const,
      title: quickKitSelected ? 'Kit recomendado' : 'Tu sistema solar',
      detail: chosen ? equipmentLine(chosen) : 'Elige paneles, batería e inversor.',
      action: chosen ? (quickKitSelected ? 'Comprobar' : 'Cambiar') : 'Elegir',
      run: quickKitSelected ? openKitCheck : openSystem,
      enabled: Boolean(home),
    },
    {
      icon: 'check-circle' as const,
      title: quickKitSelected ? 'Evaluación detallada' : 'Resultado',
      detail: quickKitSelected
        ? 'La comprobación del kit está disponible; el análisis avanzado permanece en herramientas.'
        : verdictNode ?? RESULT_HINT,
      action: 'Ver',
      run: openResult,
      enabled: Boolean(chosen),
    },
  ];

  return (
    <div className="stack home">
      <section className="home-simulator" aria-labelledby="home-title">
        <div className="home-hero">
          <span className="home-hero__badge">
            <Icon name="bolt" size={17} />
            <span>Simulador Fotovoltaico Residencial en Cuba</span>
          </span>
          <h1 id="home-title">
            {home ? home.name : <>¿Qué sistema solar necesita <span className="home-hero__accent">tu casa?</span></>}
          </h1>
          <p>Elige qué necesitas mantener durante los apagones y descubre kits solares para tu hogar.</p>
          <button type="button" className="btn home-hero__cta" onClick={primaryCta.run}>
            <Icon name="play" size={19} className="home-hero__play" />
            <span>{primaryCta.label}</span>
            <Icon name="chevron" size={20} />
          </button>
        </div>
        {households.length > 1 && (
          <div className="chip-grid home-households" role="group" aria-label="Elegir casa">
            {households.map((h) => (
              <button
                type="button"
                key={h.id}
                className={`chip ${h.id === home?.id ? 'chip--active' : ''}`}
                aria-pressed={h.id === home?.id}
                onClick={() => patch({ activeHouseholdId: h.id, activeInstallationId: null })}
              >
                {h.name}
              </button>
            ))}
          </div>
        )}

        <ol className="route home-route" aria-label="Tu simulación, paso a paso">
          {steps.map((item, index) => {
            const position = index + 1;
            const status = position < step ? 'done' : position === step ? 'now' : 'later';
            return (
              <li key={item.title} className={`route__step is-${status}`}>
                <span className="route__dot" aria-hidden="true">{status === 'done' ? <Icon name="check" size={16} /> : position}</span>
                <button type="button" className="route__card" onClick={item.run} disabled={!item.enabled}>
                  <Icon name={item.icon} size={38} className="route__icon" />
                  <span className="route__text">
                    <strong>{item.title}</strong>
                    <small>{item.detail}</small>
                  </span>
                  {item.enabled && <span className={status === 'now' ? 'route__cta' : 'route__link'}>{item.action}</span>}
                </button>
              </li>
            );
          })}
        </ol>

        {home && home.appliances.length > 0 && (
          <div className="home-kit">
            <div>
              <h2>Recomendación de compra</h2>
              <p>Compara tres opciones de respaldo según el consumo de tu vivienda.</p>
            </div>
            <Button variant="quiet" className="home-solar-action" icon="layers" onClick={() => navigate(`/recomendar?hogar=${home.id}`)}>
              Recomiéndame un kit
            </Button>
          </div>
        )}

        <div className="home-simulator__actions">
          <Button variant="quiet" icon="shield" onClick={() => navigate('/oferta')}>Ya tengo una oferta</Button>
          {chosen && <Button variant="quiet" icon="bolt" onClick={() => navigate(`/simulacion?id=${chosen.id}`)}>Abrir simulación</Button>}
        </div>
      </section>

      {(current.installations.length > 0 || simulations.length > 0) && (
        <div className="home-saved">
          {current.installations.length > 0 && (
            <section className="block" aria-labelledby="mis-instalaciones">
              <div className="block__head">
                <h2 id="mis-instalaciones">Sistemas de esta casa</h2>
                <button type="button" className="linkish" onClick={() => home && navigate(`/instalacion?hogar=${home.id}`)}>Añadir otro</button>
              </div>
              <ul className="saved-list">
                {current.installations.map((inst) => (
                  <li key={inst.id} className={inst.id === chosen?.id ? 'is-current' : ''}>
                    <button
                      type="button"
                      className="saved-list__main"
                      onClick={() => { patch({ activeHouseholdId: inst.householdProfileId, activeInstallationId: inst.id }); navigate(`/resultado?id=${inst.id}`); }}
                    >
                      <strong>{inst.name}{inst.origin === 'offer' ? ' (oferta)' : ''}</strong>
                      <small>{equipmentLine(inst)}</small>
                    </button>
                    <div className="link-row">
                      <button type="button" className="linkish" onClick={() => navigate(`/instalacion?id=${inst.id}`)}>Editar</button>
                      <button type="button" className="linkish" onClick={() => {
                        patch((now) => ({
                          installations: [...now.installations, { ...inst, id: uid('inst'), name: copyName(inst.name), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }],
                        }));
                      }}>Duplicar</button>
                      {confirmDelete === inst.id ? (
                        <>
                          <button type="button" className="linkish linkish--danger" onClick={() => {
                            patch((now) => ({
                              installations: now.installations.filter((i) => i.id !== inst.id),
                              activeInstallationId: now.activeInstallationId === inst.id ? null : now.activeInstallationId,
                            }));
                            setConfirmDelete(null);
                          }}>Confirmar borrado</button>
                          <button type="button" className="linkish" onClick={() => setConfirmDelete(null)}>No borrar</button>
                        </>
                      ) : (
                        <button type="button" className="linkish linkish--danger" onClick={() => setConfirmDelete(inst.id)}>Eliminar</button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {simulations.length > 0 && (
            <details className="more-info">
              <summary>Resultados guardados ({simulations.length})</summary>
              <p>Son fotos del momento: no cambian aunque edites la casa o el sistema. Se conservan las últimas 50.</p>
              <ul className="plain-list">
                {simulations.map((snapshot) => (
                  <li key={snapshot.id}>
                    <span>
                      <strong>{snapshot.systemName}</strong>
                      <small>{snapshot.householdName} · {new Date(snapshot.createdAt).toLocaleDateString('es-CU')} · {fmtKwh(snapshot.householdKwhPerDay)}/día</small>
                    </span>
                    <span className={`tag ${snapshot.metrics.coverageWorst >= 0.7 ? '' : 'tag--warn'}`}>{coveragePercent(snapshot.metrics.coverageWorst)} peor caso al guardar</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <HomeCommercial navigate={navigate} />

      {home && (
        <details className="more-info home-manage">
          <summary>Administrar casas</summary>
          {households.map((household) => {
            const forThis = installations.filter((i) => i.householdProfileId === household.id);
            const results = simulations.filter((s) => s.householdProfileId === household.id);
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
                    Se eliminarán sus {forThis.length} {plural(forThis.length, 'instalación', 'instalaciones')} y sus resultados guardados ({results.length}). Las demás casas no se tocan.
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
          <Button variant="quiet" icon="plus" onClick={() => navigate('/hogar?nuevo=1')}>Añadir otra casa</Button>
        </details>
      )}
    </div>
  );
}
