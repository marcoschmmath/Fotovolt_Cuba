import { useState } from 'react';
import { useApp } from '../app/AppContext';
import { DEFAULT_PARAMS } from '../domain/core/defaults';
import { analyzeEnergy } from '../domain/calculator/energy';
import { electricalDemand } from '../domain/calculator/loads';
import { checkInverterCompatibility } from '../domain/calculator/inverter';
import { systemVerdict } from '../app/verdict';
import { useEvaluation } from '../app/useCalculation';
import { currentSelection } from '../app/selection';
import { PUBLIC_INSTALLER_CONTACT } from '../domain/config/installerContact';
import { Button, Note, fmtKwh, fmtW, plural } from '../ui/components';
import { Icon } from '../ui/icons';
import { KitPromo } from '../ui/KitPromo';
import { LearnPromo } from '../ui/LearnPromo';
import { uid } from '../domain/persistence/storage';

/**
 * Inicio: un recorrido de tres pasos (casa → sistema → resultado) que muestra
 * qué hay hecho y cuál es el siguiente. La gestión de datos queda debajo.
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
      name: `${source.name} (copia)`,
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
  const { evaluation, active } = useEvaluation(state, chosen?.id);
  const energy = home ? analyzeEnergy(home.appliances, chosen?.params ?? DEFAULT_PARAMS) : null;
  const usual = chosen && evaluation ? evaluation.behaviors.usual : null;
  let verdictTitle = '';
  if (usual && home && chosen && active.panel && active.battery && active.inverter) {
    const profile = active.household ?? home;
    const check = checkInverterCompatibility({
      inverter: active.inverter, battery: active.battery, panel: active.panel,
      panelCount: chosen.panelCount, batteryCount: chosen.batteryCount,
      ...electricalDemand(profile, chosen.params),
      voltage: home.voltage, params: chosen.params,
    });
    verdictTitle = systemVerdict(usual, check.status).title;
  }
  const equipmentLine = (inst: (typeof installations)[number]) => {
    const panel = state.panels.find((p) => p.id === inst.panelId);
    const battery = state.batteries.find((b) => b.id === inst.batteryId);
    const inverter = state.inverters.find((i) => i.id === inst.inverterId);
    return `${inst.panelCount} × ${panel?.powerW ?? 0} W · ${inst.batteryCount} × ${battery?.nominalKwh ?? 0} kWh · inversor ${inverter ? fmtW(inverter.ratedW) : '—'}`;
  };
  const openHousehold = () => navigate(home ? `/hogar?id=${home.id}` : '/hogar');
  const openSystem = () => home && navigate(chosen ? `/instalacion?id=${chosen.id}` : `/instalacion?hogar=${home.id}`);
  const step = !home ? 1 : !chosen ? 2 : 3;

  const steps = [
    {
      title: 'Tu casa',
      detail: home && energy
        ? `${home.appliances.length} ${plural(home.appliances.length, 'equipo')} · ${fmtKwh(energy.dailyKwh)} al día`
        : 'Marca los equipos que quieres mantener encendidos.',
      action: home ? 'Cambiar' : 'Empezar',
      run: openHousehold,
      enabled: true,
    },
    {
      title: 'Tu sistema solar',
      detail: chosen ? equipmentLine(chosen) : 'Elige paneles, batería e inversor.',
      action: chosen ? 'Cambiar' : 'Elegir',
      run: openSystem,
      enabled: Boolean(home),
    },
    {
      title: 'Resultado',
      detail: verdictTitle
        ? `${verdictTitle}.`
        : 'Te decimos si alcanza y cuándo fallaría.',
      action: 'Ver',
      run: () => chosen && navigate(`/resultado?id=${chosen.id}`),
      enabled: Boolean(chosen),
    },
  ];

  return (
    <div className="stack home">
      <section className={`home-hero ${home ? 'home-hero--compact' : ''}`}>
        <h1>{home ? home.name : '¿Qué sistema solar necesita tu casa?'}</h1>
        <p>
          {home
            ? 'Comprueba si tu sistema aguanta los apagones antes de comprarlo.'
            : 'Calcula si un sistema aguanta tus apagones antes de comprarlo. Funciona sin internet y sin registro.'}
        </p>
        <img src="/images/solar-home-hero.webp" alt="Casa tropical cubana con paneles solares, batería y palmas" />
      </section>

      <div className="home-col">
      {households.length > 1 && (
        <div className="chip-grid" role="group" aria-label="Elegir casa">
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

      {home && home.appliances.length > 0 && !chosen && (
        <KitPromo onClick={() => navigate(`/recomendar?hogar=${home.id}`)} />
      )}

      <ol className="route">
        {steps.map((item, index) => {
          const position = index + 1;
          const status = position < step ? 'done' : position === step ? 'now' : 'later';
          return (
            <li key={item.title} className={`route__step is-${status}`}>
              <span className="route__dot" aria-hidden="true">{status === 'done' ? <Icon name="check" size={16} /> : position}</span>
              <button type="button" className="route__card" onClick={item.run} disabled={!item.enabled}>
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
      <LearnPromo className="learn-promo--desktop" onClick={() => navigate('/aprender')} />

      {home && home.appliances.length > 0 && chosen && (
        <KitPromo onClick={() => navigate(`/recomendar?hogar=${home.id}`)} />
      )}

      </div>

      <div className="home-col">
      <div className="menu-list">
        <button type="button" onClick={() => navigate('/oferta')}>
          <Icon name="shield" size={20} />
          <span>Ya tengo una oferta<small>Comprueba si te sirve antes de pagar</small></span>
        </button>
        <button type="button" onClick={() => navigate('/equipos')}>
          <Icon name="catalog" size={20} />
          <span>Catálogo de equipos<small>Características y precios</small></span>
        </button>
      </div>
      <LearnPromo className="learn-promo--phone" onClick={() => navigate('/aprender')} />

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
                      installations: [...now.installations, { ...inst, id: uid('inst'), name: `${inst.name} (copia)`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }],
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

      <section className="installer-banner">
        <div className="brand">
          <img src="/images/chavez-mark.webp" width={256} height={112} alt="" />
          <div>
            <strong>{PUBLIC_INSTALLER_CONTACT.businessName}</strong>
            <small>Energía limpia, vida mejor</small>
          </div>
        </div>
        <h2>¿Quieres que te lo instalen?</h2>
        <p>{PUBLIC_INSTALLER_CONTACT.installerName} monta sistemas fotovoltaicos en {PUBLIC_INSTALLER_CONTACT.zones} y te asesora antes de comprar.</p>
        <Button icon="phone" onClick={() => navigate('/contacto')}>Contactar</Button>
      </section>

      {home && (
        <details className="more-info">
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
                <span className={`tag ${snapshot.metrics.coverageWorst >= 0.7 ? '' : 'tag--warn'}`}>{Math.round(snapshot.metrics.coverageWorst * 100)} % peor caso</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      </div>
    </div>
  );
}
