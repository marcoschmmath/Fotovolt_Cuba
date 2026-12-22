import { BatteryDischargeSummary } from '../ui/BatteryDischargeSummary';
import { ScreenHeading } from '../ui/ScreenHeading';
import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../app/AppContext';
import { clearDraft, peekDraft, stashDraft } from '../app/draftStash';
import { DEFAULT_CUBA_RESIDENTIAL_GRID_LIMIT_W } from '../domain/core/defaults';
import { batteryPack } from '../domain/calculator/battery';
import { electricalDemand } from '../domain/calculator/loads';
import { householdForTier, TIER_INFO } from '../domain/household/tiers';
import { applianceVoltageRequirements, checkInverterCompatibility } from '../domain/calculator/inverter';
import { checkBalancedArrayConfiguration } from '../domain/calculator/pv';
import { learnPath, type LearnTopicId } from '../domain/learn/topics';
import { uid } from '../domain/persistence/storage';
import { systemParams, type SystemConfiguration } from '../domain/system/types';
import type { BatterySpec, DesignParams, InverterSpec, PanelSpec } from '../domain/core/types';
import { ManualEquipmentForm } from './system/ManualEquipmentForm';
import {
  Button,
  Field,
  Note,
  NumberField,
  Panel,
  QtyStepper,
  RangeField,
  SectionTitle,
  Toast,
  fmt,
  fmtKwh,
  fmtW,
  plural,
} from '../ui/components';
import { Icon, type IconName } from '../ui/icons';
import { KitPromo } from '../ui/KitPromo';
import { LearnLink } from '../ui/LearnLink';

/** Ruta de esta pantalla: a ella vuelve «Aprender» y con ella se reconoce el borrador guardado. */
const systemRoute = (installationId: string | undefined, householdId: string) =>
  installationId ? `/instalacion?id=${installationId}` : `/instalacion?hogar=${householdId}`;

/** Workflow B — diseñar (o editar) una instalación para un hogar existente. */
function SystemWizardScreen({ navigate, installationId, initialHouseholdId }: { navigate: (path: string) => void; installationId?: string; initialHouseholdId?: string }) {
  const { state, patch } = useApp();
  const households = state.households;
  const editing = installationId ? state.installations.find((i) => i.id === installationId) : undefined;
  // Sólo reutilizamos una instalación cuando llega un id explícito para editar.
  // Entrar con `?hogar=...` siempre significa crear una instalación nueva.
  const activeInstallation = editing;
  const editingHouseholdId = editing ? editing.householdProfileId : '';

  // Si se vuelve de «Aprender», se recupera el borrador que había antes de irse.
  const stashKey = systemRoute(
    installationId,
    initialHouseholdId || state.activeHouseholdId || households[0]?.id || '',
  );
  const [stashed] = useState(() => peekDraft<{ draft: SystemConfiguration; householdId: string }>(stashKey));

  const [householdId, setHouseholdId] = useState(
    stashed?.householdId || editingHouseholdId || initialHouseholdId || state.activeHouseholdId || households[0]?.id || '',
  );
  const [draft, setDraft] = useState<SystemConfiguration>(
    () =>
      stashed?.draft ?? activeInstallation ?? {
        id: uid('inst'),
        householdProfileId: editingHouseholdId || initialHouseholdId || state.activeHouseholdId || households[0]?.id || '',
        name: 'Instalación principal',
        panelId: state.panels[0]?.id ?? '',
        panelCount: 0,
        batteryId: state.batteries[0]?.id ?? '',
        batteryCount: 1,
        inverterId: state.inverters[0]?.id ?? '',
        installationType: 'hybrid',
        params: systemParams(),
        origin: 'user',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
  );
  const initial = useRef({ draft, householdId });
  const savedDraft = useRef<SystemConfiguration | null>(null);
  const storageKey = useRef(stashKey).current;
  useEffect(() => {
    if (savedDraft.current === draft || !householdId ||
        (initial.current.draft === draft && initial.current.householdId === householdId)) return;
    stashDraft(storageKey, { draft, householdId });
  }, [storageKey, draft, householdId]);

  const [manualKind, setManualKind] = useState<'panels' | 'batteries' | 'inverters' | null>(null);
  const [saved, setSaved] = useState('');

  /** Abre «Aprender»; al volver, esta pantalla reaparece tal como se dejó. */
  const learn = (topic: LearnTopicId) => {
    const route = systemRoute(installationId, householdId);
    if (savedDraft.current !== draft) {
      stashDraft(storageKey, { draft, householdId });
      if (route !== storageKey) stashDraft(route, { draft, householdId });
    }
    navigate(learnPath(topic, route));
  };

  const household = households.find((h) => h.id === householdId) ?? null;
  const panel = state.panels.find((p) => p.id === draft.panelId) ?? null;
  const powerStation = draft.powerStationId
    ? state.powerStations.find((station) => station.id === draft.powerStationId) ?? null
    : null;
  // Una estación es una unidad cerrada: se simula con sus especificaciones
  // internas, pero no aparece como batería/inversor seleccionable aparte.
  const battery = powerStation?.battery ??
    (state.batteries.find((b) => b.id === draft.batteryId) ?? null);
  const inverter = powerStation?.inverter ??
    (state.inverters.find((i) => i.id === draft.inverterId) ?? null);

  if (installationId && !editing) {
    return (
      <div className="stack wizard-page">
        <Panel tone="paper">
          <SectionTitle
            title="Instalación no encontrada"
            description="El enlace apunta a una instalación que ya no existe. No hemos abierto ni modificado otra configuración guardada."
          />
          <div className="wizard-actions">
            <Button variant="quiet" onClick={() => navigate('/')}>Volver al inicio</Button>
            <Button
              icon="plus"
              onClick={() => {
                const targetHouseholdId = householdId || state.activeHouseholdId || households[0]?.id;
                navigate(targetHouseholdId ? `/instalacion?hogar=${targetHouseholdId}` : '/hogar');
              }}
            >
              Crear otra instalación
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  if (!household) {
    return (
      <Panel tone="paper">
        <SectionTitle
          title="Primero configura una vivienda"
          description="La instalación se evalúa siempre contra el consumo real de una vivienda guardada."
        />
        <div className="wizard-actions">
          <Button variant="quiet" onClick={() => navigate('/')}>Volver al inicio</Button>
          <Button icon="house" onClick={() => navigate('/hogar')}>Configurar mi vivienda</Button>
        </div>
      </Panel>
    );
  }

  const installedW = (panel?.powerW ?? 0) * draft.panelCount;
  const pack = battery ? batteryPack(battery, draft.batteryCount, draft.params) : null;
  const bankKwh = pack?.nominalKwh ?? 0;
  const arrayCheck = panel && inverter && draft.panelCount > 0
    ? checkBalancedArrayConfiguration(panel, inverter, draft.panelCount, draft.params)
    : null;
  const profile = householdForTier(household, draft.recommendationTier);
  const voltageRequirements = applianceVoltageRequirements(profile.appliances);
  const missingApplianceVoltage = voltageRequirements.unassignedVoltageCount > 0;
  const technicalCheck = panel && battery && inverter && draft.panelCount > 0 && draft.batteryCount > 0
    ? checkInverterCompatibility({
        inverter, battery, panel, panelCount: draft.panelCount, batteryCount: draft.batteryCount,
        ...electricalDemand(profile, draft.params),
        ...voltageRequirements, params: draft.params,
      })
    : null;
  const gridChargerW = inverter?.gridChargerW ?? 0;
  const gridChargerA = inverter?.gridChargerA ?? 0;
  const basicDataReady = Boolean(
    panel && panel.powerW > 0 && battery && battery.nominalKwh > 0 && battery.nominalV > 0 &&
    inverter && inverter.ratedW > 0 && inverter.maxPvInputW > 0 && inverter.batteryVoltageV > 0
  );

  function addManualEquipment(kind: 'panels' | 'batteries' | 'inverters', equipment: PanelSpec | BatterySpec | InverterSpec) {
    if (kind === 'panels') {
      patch({ panels: [...state.panels, equipment as PanelSpec] });
      setDraft((current) => ({ ...current, panelId: equipment.id }));
    } else if (kind === 'batteries') {
      patch({ batteries: [...state.batteries, equipment as BatterySpec] });
      setDraft((current) => ({ ...current, powerStationId: undefined, batteryId: equipment.id, batteryCount: 1 }));
    } else {
      patch({ inverters: [...state.inverters, equipment as InverterSpec] });
      setDraft((current) => ({ ...current, powerStationId: undefined, inverterId: equipment.id }));
    }
    setManualKind(null);
  }

  function setParams(change: Partial<DesignParams>) {
    setDraft((current) => ({ ...current, params: { ...current.params, ...change } }));
  }

  function save() {
    if (missingApplianceVoltage) {
      setSaved('Selecciona 110 V o 220 V en todos los equipos antes de guardar el sistema.');
      navigate(`/hogar?id=${householdId}&paso=1`);
      return;
    }
    const now = new Date().toISOString();
    const record: SystemConfiguration = {
      ...draft,
      commercialKitOfferId: undefined,
      id: draft.id || uid('inst'),
      householdProfileId: householdId,
      updatedAt: now,
    };
    patch((current) => ({
      installations: current.installations.some((i) => i.id === record.id)
        ? current.installations.map((i) => (i.id === record.id ? record : i))
        : [...current.installations, record],
      activeHouseholdId: householdId,
      activeInstallationId: record.id,
    }));
    savedDraft.current = draft;
    clearDraft(storageKey);
    clearDraft(systemRoute(installationId, householdId));
    setSaved('Sistema guardado. Calculando…');
    window.setTimeout(() => navigate(`/resultado?id=${record.id}`), 400);
  }

  const usableDiagnostics = technicalCheck && technicalCheck.status !== 'verified'
    ? technicalCheck.diagnostics.filter((diagnostic) => !['INV_SURGE_OK', 'MPPT_OK', 'PV_STRINGS_UNVERIFIED', 'MPPT', 'PV_INPUT'].includes(diagnostic.code) && (diagnostic.level !== 'info' || !['INV_SURGE_OK', 'MPPT_OK'].includes(diagnostic.code)))
    : [];
  const arrayLevel = arrayCheck
    ? arrayCheck.status === 'insufficient' ? 'info' : !arrayCheck.feasible ? 'warning' : arrayCheck.notes.some((note) => note.includes('hipótesis')) ? 'warning' : 'success'
    : null;
  const verdict = !technicalCheck
    ? null
    : technicalCheck.status === 'incompatible'
      ? { tone: 'bad', title: 'Estos equipos tienen una incompatibilidad' }
      : technicalCheck.status === 'partial' || arrayLevel !== 'success'
        ? { tone: 'warn', title: 'Hay datos por confirmar antes de comprar' }
        : { tone: 'good', title: 'No se detectan incompatibilidades' };
  const missingQuantity = draft.panelCount < 1 || draft.batteryCount < 1;

  const slot = (
    kind: 'panels' | 'batteries' | 'inverters',
    icon: IconName,
    title: string,
    total: string,
    addLabel: string,
    children: ReactNode,
  ) => (
    <section className={`slot slot--${kind}`}>
      <div className="slot__head">
        <span className="icon-tile"><Icon name={icon} size={20} /></span>
        <h2>{title}</h2>
      </div>
      <strong className="slot__rating">{total}</strong>
      {children}
      {manualKind === kind ? (
        <ManualEquipmentForm kind={kind} onCancel={() => setManualKind(null)} onSave={(equipment) => addManualEquipment(kind, equipment)} />
      ) : (
        <button type="button" className="linkish" onClick={() => setManualKind(kind)}>{addLabel}</button>
      )}
    </section>
  );

  return (
    <div className="stack wizard-page system-wizard">
      <ScreenHeading label="02 / Configuración eléctrica" icon="inverter" title="Tu sistema solar">
        Elige los equipos que piensas comprar o que te ofrecen. Se prueban con el consumo de «{household.name}».
      </ScreenHeading>

      {missingApplianceVoltage && (
        <Note level="warning" title="Falta indicar el voltaje de algunos equipos">
          Completa la tensión de cada equipo antes de validar la instalación.{' '}
          <button type="button" className="linkish" onClick={() => navigate(`/hogar?id=${householdId}&paso=1`)}>Completar voltajes</button>
        </Note>
      )}

      {draft.recommendationTier && draft.recommendationTier !== 'blackout' && (
        <Note level="info" title={`Kit «${TIER_INFO[draft.recommendationTier].label}»`}>
          Se calcula sólo con los consumos de ese nivel.{' '}
          <button type="button" className="linkish" onClick={() => setDraft((c) => ({ ...c, recommendationTier: undefined }))}>
            Calcular con toda la casa
          </button>
        </Note>
      )}

      {!editing && (
        <KitPromo onClick={() => navigate(`/recomendar?hogar=${household.id}`)} />
      )}

      {households.length > 1 && (
        <Field label="Casa" htmlFor="system-household">
          <select
            id="system-household"
            value={householdId}
            onChange={(event) => {
              setHouseholdId(event.target.value);
              setDraft((current) => ({ ...current, householdProfileId: event.target.value }));
            }}
          >
            {households.map((h) => (
              <option key={h.id} value={h.id}>{h.name} · {h.appliances.length} {plural(h.appliances.length, 'equipo')}</option>
            ))}
          </select>
        </Field>
      )}

      {slot('panels', 'sun', 'Paneles', fmtW(installedW), 'Mi panel no está en la lista', (
        <>
          <Field label="Modelo de panel" htmlFor="system-panel">
            <select id="system-panel" value={draft.panelId} onChange={(event) => setDraft({ ...draft, panelId: event.target.value })}>
              {state.panels.map((p) => (
                <option key={p.id} value={p.id}>{p.powerW} W · {p.brand} {p.model}</option>
              ))}
            </select>
          </Field>
          <QtyStepper label="Cantidad de paneles" value={draft.panelCount} min={0} max={200} onChange={(v) => setDraft((c) => ({ ...c, panelCount: v }))} />
          <LearnLink topic="sistema" label="¿Cómo interpretar la potencia de los paneles?" onOpen={learn} />
        </>
      ))}

      <section className="slot slot--power-station">
        <div className="slot__head">
          <span className="icon-tile"><Icon name="layers" size={20} /></span>
          <h2>Almacenamiento e inversor</h2>
        </div>
        <Field label="Tipo de equipo" htmlFor="system-power-station">
          <select
            id="system-power-station"
            value={draft.powerStationId ?? ''}
            onChange={(event) => {
              const station = state.powerStations.find((item) => item.id === event.target.value) ?? null;
              setDraft((current) => station
                ? {
                    ...current,
                    powerStationId: station.id,
                    batteryId: station.battery.id,
                    batteryCount: 1,
                    inverterId: station.inverter.id,
                  }
                : {
                    ...current,
                    powerStationId: undefined,
                    batteryId: state.batteries[0]?.id ?? '',
                    batteryCount: 1,
                    inverterId: state.inverters[0]?.id ?? '',
                  });
            }}
          >
            <option value="">Batería e inversor independientes</option>
            {state.powerStations.map((station) => (
              <option key={station.id} value={station.id}>
                {station.brand} {station.model} · {fmt(station.battery.nominalKwh, 2)} kWh
              </option>
            ))}
          </select>
        </Field>
        {powerStation ? (
          <div className="stack" style={{ gap: '.4rem' }}>
            <strong>{powerStation.brand} {powerStation.model}</strong>
            <p className="field__hint" style={{ margin: 0 }}>
              1 estación · {fmtKwh(powerStation.battery.nominalKwh)} integrados · {fmtW(powerStation.inverter.ratedW)} de salida AC.
              Batería, inversor y controlador solar forman una sola unidad.
            </p>
            <p className="field__hint" style={{ margin: 0 }}>
              Entrada solar máxima: {fmtW(powerStation.inverter.maxPvInputW)} · tensión FV máxima: {powerStation.inverter.maxPvVoltageV} V.
              La selección de paneles se valida contra sus límites MPPT.
            </p>
          </div>
        ) : (
          <p className="field__hint">Puedes elegir una estación todo-en-uno y añadirle paneles, o configurar por separado batería e inversor.</p>
        )}
      </section>

      {!powerStation && slot('batteries', 'battery', 'Batería', fmtKwh(bankKwh), 'Mi batería no está en la lista', (
        <>
          <Field label="Modelo de batería" htmlFor="system-battery">
            <select id="system-battery" value={draft.batteryId} onChange={(event) => setDraft({ ...draft, batteryId: event.target.value })}>
              {state.batteries.map((b) => (
                <option key={b.id} value={b.id}>{b.brand} {b.model}{/kwh/i.test(b.model) ? '' : ` · ${fmt(b.nominalKwh, 2)} kWh`}</option>
              ))}
            </select>
          </Field>
          <QtyStepper label="Cantidad de baterías" value={draft.batteryCount} min={0} max={100} onChange={(v) => setDraft((c) => ({ ...c, batteryCount: v }))} />
          <p className="field__hint">
            {pack ? `Energía utilizable: ${fmtKwh(pack.usableKwh)}. ` : ''}Se calculan como baterías iguales conectadas en paralelo.
          </p>
          {battery && <BatteryDischargeSummary battery={battery} count={draft.batteryCount} inverter={inverter} />}
          <LearnLink topic="sistema" label="¿Qué significan Wh y kWh en una batería?" onOpen={learn} />
        </>
      ))}

      {!powerStation && slot('inverters', 'inverter', 'Inversor', inverter ? fmtW(inverter.ratedW) : '—', 'Mi inversor no está en la lista', (
        <>
          <Field label="Modelo de inversor" htmlFor="system-inverter">
            <select id="system-inverter" value={draft.inverterId} onChange={(event) => setDraft({ ...draft, inverterId: event.target.value })}>
              {state.inverters.map((i) => (
                <option key={i.id} value={i.id}>{i.brand} {i.model}{/kw/i.test(i.model) ? '' : ` · ${fmtW(i.ratedW)}`}</option>
              ))}
            </select>
          </Field>
          <p className="field__hint">
            {gridChargerA > 0
              ? `Puede cargar la batería desde la red hasta ${gridChargerA} A en el lado DC${gridChargerW > 0 ? ` (entrada AC máxima ${gridChargerW} W)` : ''}.`
              : gridChargerW > 0
                ? `Puede cargar la batería desde la red (${gridChargerW} W de entrada AC).`
                : 'No declara cargador desde la red: la simulación no contará con esa recarga.'}
          </p>
          {inverter && inverter.acVoltages.length === 0 && (
            <Note level="info">No se conoce la tensión de salida de este inversor: queda sin verificar.</Note>
          )}
          <LearnLink topic="sistema" label="¿Cómo interpretar potencia nominal y pico?" onOpen={learn} />
        </>
      ))}

      {verdict && (
        <section className={`check check--${verdict.tone}`} aria-live="polite">
          <h2><Icon name={verdict.tone === 'good' ? 'check' : 'warning'} size={20} />{verdict.title}</h2>
          {(usableDiagnostics.length > 0 || (arrayCheck && arrayLevel !== 'success')) && (
            <ul>
              {usableDiagnostics.map((diagnostic) => <li key={diagnostic.code}>{diagnostic.message}</li>)}
              {arrayCheck && arrayLevel !== 'success' && (
                <li>
                  {arrayCheck.status === 'insufficient'
                    ? `${arrayCheck.violations[0] ?? 'Faltan datos eléctricos de panel o MPPT.'} La distribución de los paneles deberá comprobarla un instalador.`
                    : arrayCheck.feasible
                      ? arrayCheck.notes[arrayCheck.notes.length - 1]
                      : `${arrayCheck.violations.join(' ')} No se ha encontrado una distribución compatible con los datos declarados.`}
                </li>
              )}
            </ul>
          )}
          <p>Puedes ver el resultado de energía igualmente. Antes de instalar, que lo confirme un instalador.</p>
        </section>
      )}
      {!basicDataReady && <Note level="warning">Faltan datos básicos de algún equipo. Revisa el catálogo o añade aquí el modelo.</Note>}

      <section className="block">
        <Field label="Nombre para guardarlo" htmlFor="system-name">
          <input
            id="system-name"
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            placeholder="Ej.: Opción con 10 kWh"
          />
        </Field>

        <details className="more-info">
          <summary>¿Qué datos necesito de cada equipo?</summary>
          <ul>
            <li><strong>Paneles:</strong> potencia en W y límites de tensión/corriente del string.</li>
            <li><strong>Batería e inversor independientes:</strong> capacidad, tensión, potencia continua y límites MPPT.</li>
            <li><strong>Estación portátil:</strong> es un único equipo; debe declarar batería, salida AC, cargador y controlador solar internos. Los paneles se seleccionan aparte.</li>
          </ul>
          {powerStation
            ? <p>Para recomendar una estación deben estar declarados los límites exactos de batería, salida AC, cargador y MPPT. No se completan con hipótesis; si falta un dato, la estación queda fuera de las combinaciones verificables.</p>
            : <p>Voc, Vmp, corrientes, límites MPPT y DoD pueden quedar pendientes en equipos independientes. No se inventan; las comprobaciones que necesiten esos datos se mostrarán como no verificadas.</p>}
          <button type="button" className="linkish" onClick={() => navigate('/catalogo')}>Gestionar mis equipos</button>
        </details>

        <details className="more-info">
          <summary>Hipótesis de cálculo (para instaladores)</summary>
          <RangeField label="Horas solares pico (HSP)" value={draft.params.hsp} min={2} max={7} step={0.1} display={`${draft.params.hsp.toFixed(1)} h`} hint="Hipótesis de irradiación, no dato medido de tu localidad." onChange={(v) => setParams({ hsp: v })} />
          <p className="field__hint">La producción FV no usa un porcentaje global duplicado: se calcula con HSP, NOCT y coeficiente térmico del panel, inclinación, sombras y eficiencia del inversor. Es el mismo modelo conservador que utiliza la simulación.</p>
          <RangeField label="Profundidad de descarga (DoD)" value={draft.params.dod} min={0.4} max={1} step={0.05} display={`${Math.round(draft.params.dod * 100)} %`} onChange={(v) => setParams({ dod: v })} />
          <RangeField label="Eficiencia del inversor" value={draft.params.inverterEfficiency} min={0.7} max={0.98} step={0.01} display={`${Math.round(draft.params.inverterEfficiency * 100)} %`} onChange={(v) => setParams({ inverterEfficiency: v })} />
          <div className="field-grid">
            <NumberField label="Temperatura ambiente" value={draft.params.ambientC} min={-10} max={50} unit="°C" onChange={(v) => setParams({ ambientC: v })} />
            <NumberField label="Sombras y suciedad" value={draft.params.shading} min={0} max={0.4} step={0.01} onChange={(v) => setParams({ shading: v })} />
            <NumberField label="SOC mínimo de la batería" value={draft.params.minSoc} min={0} max={0.5} step={0.05} onChange={(v) => setParams({ minSoc: v })} />
          </div>
          <NumberField
            label="Límite de importación de la vivienda"
            value={draft.params.gridMaxPowerW}
            min={500}
            max={20000}
            step={250}
            unit="W"
            hint={`Valor provisional por defecto ${DEFAULT_CUBA_RESIDENTIAL_GRID_LIMIT_W} W. No es una norma oficial.`}
            onChange={(v) => setParams({ gridMaxPowerW: v })}
          />
          <Button variant="quiet" full onClick={() => setParams({ ...systemParams() })}>Restablecer hipótesis</Button>
        </details>
      </section>

      <p className="help-line">
        ¿Dudas con algún dato? No lo adivines. <button type="button" className="linkish" onClick={() => navigate('/contacto')}>Pregunta al instalador</button>
      </p>

      <div className="action-bar">
        {missingQuantity && <p className="action-bar__summary">Indica al menos un panel y un equipo de almacenamiento (estación o batería).</p>}
        <div className="action-bar__buttons">
          <Button icon="chevron" trailing onClick={save} disabled={missingQuantity || !basicDataReady || missingApplianceVoltage}>
            Ver resultado
          </Button>
        </div>
      </div>

      <Toast message={saved} tone="info" />
    </div>
  );
}

export function SystemWizard(props: Parameters<typeof SystemWizardScreen>[0]) {
  return <EquipmentBoundary><SystemWizardScreen {...props} /></EquipmentBoundary>;
}
