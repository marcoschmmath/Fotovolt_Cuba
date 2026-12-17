import { BatteryDischargeSummary } from '../ui/BatteryDischargeSummary';
import { ScreenHeading } from '../ui/ScreenHeading';
import { StepAppliances } from './wizard/StepAppliances';
import './offer-check.css';
import { clearDraft, peekDraft, stashDraft } from '../app/draftStash';
import { coveragePercent } from '../ui/coverageText';
import { useEffect, useMemo, useState } from 'react';
import { hasCookingAppliances } from '../domain/catalog/appliances';
import { useApp } from '../app/AppContext';
import { useOfferEvaluation } from '../app/useCalculation';
import { systemVerdict } from '../app/verdict';
import { hasUnservedEnergy, POWER_ESTIMATE_UNVERIFIED, type ScenarioOutcome } from '../domain/simulator/scenarioGrid';
import { buildOfferSpecs, checkOfferCompatibility, offerToSystem, type OfferEquipmentForm } from '../domain/simulator/offerReport';
import { systemParams } from '../domain/system/types';
import { householdForTier } from '../domain/household/tiers';
import { createQuickHouseholdProfile } from '../domain/household/quickProfiles';
import type { HouseholdProfile } from '../domain/household/types';
import { uid } from '../domain/persistence/storage';
import { householdEnergySummary } from '../domain/calculator/loads';
import { Badge, Button, Field, Note, NumberField, Panel, Stat, Stepper, Toast, fmtKwh, fmtW } from '../ui/components';
import { Icon } from '../ui/icons';

const blackoutCoverage = (scenario: ScenarioOutcome) => scenario.balanceValid
  ? coveragePercent(scenario.coverage, hasUnservedEnergy(scenario.unservedKwh))
  : 'No válido';

const emptyForm: OfferEquipmentForm = {
  panelCount: 8,
  panelW: 550,
  panelVocV: 0,
  panelVmppV: 0,
  panelIscA: 0,
  panelImppA: 0,
  panelTempCoeffVoc: 0,
  panelTempCoeffPmpp: 0,
  panelNoct: 0,
  batteryCount: 2,
  batteryKwhEach: 5,
  batteryV: 0,
  batteryCapacityAh: 0,
  batteryMaxDischargeW: 0,
  batteryMaxChargeW: 0,
  batteryDod: 0.8,
  batteryChargeEff: 0.95,
  batteryDischargeEff: 0.95,
  inverterRatedW: 5000,
  inverterSurgeW: 10000,
  inverterMaxPvInputW: 8000,
  inverterEfficiency: 0.92,
  inverterMaxChargeA: 0,
  inverterMaxPvChargeA: 0,
  inverterGridChargerA: 0,
  inverterMaxDischargeA: 0,
  inverterBatteryVoltageV: 0,
  inverterAcVoltage: 0,
  inverterGridChargerW: 0,
  mpptMaxV: 0,
  mpptMinV: 0,
  mpptMaxA: 0,
  mpptMaxW: 0,
};

/**
 * El comprobador de ofertas parte de los equipos mínimos del recorrido
 * principal. La selección se clona para no modificar la vivienda guardada.
 */
function initialOfferHousehold(source: HouseholdProfile | null): HouseholdProfile {
  const essential = source ? householdForTier(source, 'essential') : createQuickHouseholdProfile('essential');
  const selected = essential.appliances.length > 0 ? essential : createQuickHouseholdProfile('essential');
  return {
    ...selected,
    id: source?.id ?? selected.id,
    name: source?.name ?? selected.name,
    cooking: { ...selected.cooking },
    activities: selected.activities.map((activity) => ({
      ...activity,
      applianceIds: [...activity.applianceIds],
    })),
    appliances: selected.appliances.map((appliance) => ({
      ...appliance,
      ...(appliance.usage ? { usage: { ...appliance.usage } } : {}),
      ...(appliance.cookingMealIds ? { cookingMealIds: [...appliance.cookingMealIds] } : {}),
    })),
    night: { essentialIds: [...selected.night.essentialIds] },
  };
}

type OfferCheckDraft = {
  householdId: string;
  form: OfferEquipmentForm;
  household?: HouseholdProfile;
  step?: number;
};

/**
 * Comprobador de ofertas integrado: se elige una vivienda guardada, se
 * introduce lo que el vendedor oferta y UNA sola acción ejecuta las
 * comprobaciones técnicas y la simulación completa.
 */
export function OfferCheck({ navigate }: { navigate: (path: string) => void }) {
  const { state, patch } = useApp();
  const [restored] = useState(() => peekDraft<OfferCheckDraft>('/oferta'));
  const initialHouseholdId = restored && state.households.some((h) => h.id === restored.householdId)
    ? restored.householdId
    : state.households.some((h) => h.id === state.activeHouseholdId)
      ? state.activeHouseholdId
      : state.households[0]?.id ?? '';
  const [householdId, setHouseholdId] = useState(initialHouseholdId);
  const [household, setHousehold] = useState<HouseholdProfile>(() =>
    restored?.household ?? initialOfferHousehold(
      state.households.find((item) => item.id === initialHouseholdId) ?? null,
    ),
  );
  const [form, setForm] = useState<OfferEquipmentForm>(() => ({ ...emptyForm, ...restored?.form }));
  const [step, setStep] = useState(() => restored?.step === 2 ? 2 : 1);
  const [technical, setTechnical] = useState(false);
  const [run, setRun] = useState(false);
  const [toast, setToast] = useState('');
  const [savedId, setSavedId] = useState<string | null>(null);
  const params = useMemo(() => systemParams(), []);

  useEffect(() => {
    stashDraft('/oferta', { householdId, form, household, step });
  }, [householdId, form, household, step]);

  function goToStep(next: number) {
    setStep(next);
    setRun(false);
    setToast('');
    setSavedId(null);
    window.scrollTo?.({ top: 0, behavior: 'auto' });
  }

  function chooseHousehold(id: string) {
    const source = state.households.find((item) => item.id === id) ?? null;
    setHouseholdId(id);
    setHousehold(initialOfferHousehold(source));
    setRun(false);
    setSavedId(null);
  }

  const specs = useMemo(() => buildOfferSpecs(form), [form]);
  const system = useMemo(
    () => offerToSystem(form, household.id, `Oferta: ${form.panelCount}×${form.panelW} W`, params),
    [form, household.id, params],
  );
  const evaluation = useOfferEvaluation(state, household, system, specs.panel, specs.battery, specs.inverter);
  const report = useMemo(
    () => checkOfferCompatibility({ household, form, ...specs, evaluation }),
    [household, form, specs, evaluation],
  );

  const set = <K extends keyof OfferEquipmentForm>(key: K, value: OfferEquipmentForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setRun(false);
    setSavedId(null);
  };

  const energy = householdEnergySummary(household, params);
  const usual = evaluation?.behaviors.usual ?? null;
  const flexible = evaluation?.behaviors.flexible ?? null;
  const verdict = usual && report ? systemVerdict(usual, report.status) : null;

  /**
   * Guarda la oferta una sola vez y devuelve su id. Cada oferta lleva equipos
   * con identificador propio: con los ids fijos del formulario, la segunda
   * oferta guardada reutilizaba los equipos de la primera.
   */
  function saveAsInstallation(): string | null {
    if (!household) return null;
    if (savedId && state.installations.some((i) => i.id === savedId)) return savedId;
    const built = buildOfferSpecs(form);
    const suffix = uid('of');
    const panel = { ...built.panel, id: `${built.panel.id}-${suffix}` };
    const battery = { ...built.battery, id: `${built.battery.id}-${suffix}` };
    const inverter = { ...built.inverter, id: `${built.inverter.id}-${suffix}` };
    const now = new Date().toISOString();
    const savedHousehold: HouseholdProfile = {
      ...household,
      id: uid('hogar'),
      name: `${household.name} (oferta)`,
      appliances: household.appliances.map((item) => ({ ...item })),
      activities: household.activities.map((activity) => ({
        ...activity,
        applianceIds: [...activity.applianceIds],
      })),
      cooking: { ...household.cooking },
      night: { essentialIds: [...household.night.essentialIds] },
      createdAt: now,
      updatedAt: now,
    };
    const record = {
      ...offerToSystem(form, savedHousehold.id, `Oferta: ${form.panelCount}×${form.panelW} W`, params),
      id: uid('inst'),
      panelId: panel.id,
      batteryId: battery.id,
      inverterId: inverter.id,
      createdAt: now,
      updatedAt: now,
    };
    patch((current) => ({
      households: [...current.households, savedHousehold],
      panels: [...current.panels, panel],
      batteries: [...current.batteries, battery],
      inverters: [...current.inverters, inverter],
      installations: [...current.installations, record],
      activeHouseholdId: savedHousehold.id,
      activeInstallationId: record.id,
    }));
    clearDraft('/oferta');
    setSavedId(record.id);
    setToast('Oferta guardada. Ya puedes compararla.');
    return record.id;
  }

  function openFullResult() {
    const id = saveAsInstallation();
    if (id) navigate(`/resultado?id=${id}`);
  }


  return (
    <div className="stack offer-check">
      <Stepper step={step} labels={['Oferta', 'Tu casa']} onStep={goToStep} canGoTo={(target) => target <= step} />

      {step === 1 ? (
        <>
          <ScreenHeading label="Comprobación de oferta · 1/2" icon="shield" title="¿Qué incluye la oferta?">
            Introduce primero los paneles, las baterías y el inversor que te están ofreciendo. Los datos que no conozcas pueden quedarse en 0.
          </ScreenHeading>

      <section className="slot">
        <div className="slot__head"><span className="icon-tile"><Icon name="sun" size={20} /></span><h2>Paneles</h2></div>
        <div className="field-grid">
          <NumberField label="Cantidad de paneles" value={form.panelCount} min={0} max={200} step={1} onChange={(v) => set('panelCount', Math.round(v))} />
          <NumberField label="Potencia por panel" value={form.panelW} min={0} max={2000} step={10} unit="W" onChange={(v) => set('panelW', v)} />
        </div>
      </section>

      <section className="slot">
        <div className="slot__head"><span className="icon-tile"><Icon name="battery" size={20} /></span><h2>Batería</h2></div>
        <div className="field-grid">
          <NumberField label="Cantidad de baterías" value={form.batteryCount} min={0} max={50} step={1} onChange={(v) => set('batteryCount', Math.round(v))} />
          <NumberField label="Capacidad por batería" value={form.batteryKwhEach} min={0.1} max={50} step={0.1} unit="kWh" onChange={(v) => set('batteryKwhEach', v)} />
          <NumberField label="Tensión nominal por módulo de batería" value={form.batteryV} min={0} max={1000} step={0.1} unit="V" hint="0 = sin declarar. Sin esta tensión no se convierten los A a W." onChange={(v) => set('batteryV', v)} />
          <NumberField label="Profundidad de descarga" value={form.batteryDod} min={0.05} max={1} step={0.05} onChange={(v) => set('batteryDod', v)} />
        </div>
      </section>

      <section className="slot">
        <div className="slot__head"><span className="icon-tile"><Icon name="inverter" size={20} /></span><h2>Inversor</h2></div>
        <div className="field-grid">
          <NumberField label="Potencia continua" value={form.inverterRatedW} min={1} max={30000} step={100} unit="W" onChange={(v) => set('inverterRatedW', v)} />
          <NumberField label="Potencia de arranque" value={form.inverterSurgeW} min={1} max={30000} step={100} unit="W" onChange={(v) => set('inverterSurgeW', v)} />
        </div>
      </section>

      <Panel tone="paper">
        <button
          type="button"
          className="row row--between"
          style={{ width: '100%', border: 0, background: 'none', padding: 0, color: 'inherit' }}
          onClick={() => setTechnical(!technical)}
          aria-expanded={technical}
        >
          <span>
            <strong>Datos técnicos (opcional)</strong>
            <span className="field__hint" style={{ display: 'block' }}>Voc, Vmp, Isc, MPPT, límites de la batería y cargador AC.</span>
          </span>
          <Icon name="settings" size={18} />
        </button>
        {technical && (
          <div style={{ marginTop: '.8rem' }}>
            <div className="field-grid">
              <NumberField label="Voc del panel" value={form.panelVocV} min={0} max={200} step={0.1} unit="V" onChange={(v) => set('panelVocV', v)} />
              <NumberField label="Vmp del panel" value={form.panelVmppV} min={0} max={200} step={0.1} unit="V" onChange={(v) => set('panelVmppV', v)} />
              <NumberField label="Isc del panel" value={form.panelIscA} min={0} max={50} step={0.1} unit="A" onChange={(v) => set('panelIscA', v)} />
              <NumberField label="NOCT" value={form.panelNoct} min={0} max={80} unit="°C" onChange={(v) => set('panelNoct', v)} />
            </div>
            <div className="field-grid" style={{ marginTop: '.5rem' }}>
              <NumberField label="Coeficiente térmico Voc" value={form.panelTempCoeffVoc} min={-0.02} max={0} unit="1/°C" hint="Ejemplo: −0,0028 equivale a −0,28 %/°C" onChange={(v) => set('panelTempCoeffVoc', v)} />
              <NumberField label="Coeficiente térmico de potencia" value={form.panelTempCoeffPmpp} min={-0.02} max={0} unit="1/°C" onChange={(v) => set('panelTempCoeffPmpp', v)} />
              <Field label="Salida AC del inversor" htmlFor="offer-ac-voltage">
                <select id="offer-ac-voltage" value={form.inverterAcVoltage} onChange={(event) => {
                  const value = event.target.value;
                  set('inverterAcVoltage', value === 'both' ? 'both' : value === '110' ? 110 : value === '220' ? 220 : 0);
                }}>
                  <option value="0">Sin declarar</option>
                  <option value="110">110 V</option>
                  <option value="220">220 V</option>
                  <option value="both">110 y 220 V</option>
                </select>
              </Field>
              <NumberField label="Tensión de batería admitida por el inversor" value={form.inverterBatteryVoltageV} min={0} max={1000} unit="V" onChange={(v) => set('inverterBatteryVoltageV', v)} />
              <NumberField label="Entrada fotovoltaica máxima del inversor" value={form.inverterMaxPvInputW} min={0} max={100000} unit="W" onChange={(v) => set('inverterMaxPvInputW', v)} />
            </div>
            <div className="field-grid" style={{ marginTop: '.5rem' }}>
              <NumberField label="MPPT tensión máxima" value={form.mpptMaxV} min={0} max={2000} unit="V" onChange={(v) => set('mpptMaxV', v)} />
              <NumberField label="MPPT tensión mínima" value={form.mpptMinV} min={0} max={2000} unit="V" onChange={(v) => set('mpptMinV', v)} />
              <NumberField label="MPPT corriente máxima" value={form.mpptMaxA} min={0} max={100} unit="A" onChange={(v) => set('mpptMaxA', v)} />
              <NumberField label="MPPT potencia máxima" value={form.mpptMaxW} min={0} max={100000} step={100} unit="W" onChange={(v) => set('mpptMaxW', v)} />
            </div>
            <div className="field-grid" style={{ marginTop: '.5rem' }}>
              <NumberField label="Corriente máxima de descarga continua por módulo" value={form.batteryMaxDischargeA ?? 0} min={0} max={10000} unit="A" hint="Indica el límite continuo del BMS, no el pico (0 = sin declarar)." onChange={(v) => set('batteryMaxDischargeA', v > 0 ? v : undefined)} />
              <NumberField label="Potencia máxima de descarga continua por módulo" value={form.batteryMaxDischargeW} min={0} max={100000} step={100} unit="W" hint="Alternativa si la ficha da W (0 = sin declarar). Si declaras ambos y se pueden convertir los A, se usa el menor límite." onChange={(v) => set('batteryMaxDischargeW', v)} />
              <NumberField label="Carga máxima de batería" value={form.batteryMaxChargeW} min={0} max={100000} step={100} unit="W" onChange={(v) => set('batteryMaxChargeW', v)} />
              <NumberField label="Corriente de descarga del inversor" value={form.inverterMaxDischargeA} min={0} max={500} unit="A" hint="0 = sin declarar; la simulación no cuenta con descarga desde la batería." onChange={(v) => set('inverterMaxDischargeA', v)} />
              <NumberField label="Corriente máxima combinada (PV + red)" value={form.inverterMaxChargeA} min={0} max={500} unit="A" hint="Límite DC total cuando ambas fuentes cargan al mismo tiempo." onChange={(v) => set('inverterMaxChargeA', v)} />
              <NumberField label="Corriente máxima de carga desde PV" value={form.inverterMaxPvChargeA ?? 0} min={0} max={500} unit="A" onChange={(v) => set('inverterMaxPvChargeA', v)} />
              <NumberField label="Corriente máxima del cargador AC" value={form.inverterGridChargerA ?? 0} min={0} max={500} unit="A" hint="Salida DC del cargador hacia la batería; 0 = sin dato." onChange={(v) => set('inverterGridChargerA', v)} />
              <NumberField label="Potencia de entrada AC del cargador" value={form.inverterGridChargerW} min={0} max={20000} step={100} unit="W" hint="Límite de entrada AC opcional; 0 = sin dato." onChange={(v) => set('inverterGridChargerW', v)} />
            </div>
          </div>
        )}
      </Panel>

      <BatteryDischargeSummary battery={specs.battery} count={form.batteryCount} inverter={specs.inverter} />

      <div className="action-bar">
        <div className="action-bar__buttons">
          <Button variant="quiet" onClick={() => navigate('/')}>Cancelar</Button>
          <Button icon="chevron" trailing onClick={() => goToStep(2)}>Continuar</Button>
        </div>
      </div>
        </>
      ) : (
        <>
          <ScreenHeading label="Comprobación de oferta · 2/2" icon="house" title="¿Qué equipos tienes en casa?">
            Partimos de «Lo imprescindible» del recorrido principal. Añade los demás equipos que quieras incluir en la comprobación y ajusta sus cantidades.
          </ScreenHeading>

          {state.households.length > 0 && (
            <Panel tone="paper">
              <Field label="Vivienda de referencia" htmlFor="offer-household">
                <select id="offer-household" value={householdId} onChange={(event) => chooseHousehold(event.target.value)}>
                  {state.households.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {item.appliances.length === 1 ? '1 equipo' : `${item.appliances.length} equipos`}
                    </option>
                  ))}
                </select>
              </Field>
              <p className="field__hint">
                La selección inicial conserva los equipos del nivel «Lo imprescindible». Tu vivienda guardada no se modifica al revisar una oferta.
              </p>
            </Panel>
          )}

          <div className="offer-check__household-summary">
            <strong>{household.appliances.length} {household.appliances.length === 1 ? 'equipo seleccionado' : 'equipos seleccionados'}</strong>
            <span>{fmtKwh(energy.dailyKwh)} al día · {fmtW(energy.peakSimultaneousW)} de potencia simultánea estimada</span>
          </div>

          {!household.cooking.hasAlternativeFuel && hasCookingAppliances(household.appliances) && (
            <Note level="info">No tienes una alternativa para cocinar sin electricidad: las comidas eléctricas seleccionadas se consideran parte de la demanda.</Note>
          )}

          <StepAppliances
            household={household}
            appliances={household.appliances}
            params={params}
            startOpen
            hideHeading
            onChange={(change) => setHousehold((current) => {
              const appliances = typeof change === 'function' ? change(current.appliances) : change;
              const ids = new Set(appliances.map((item) => item.id));
              return {
                ...current,
                appliances,
                night: { essentialIds: current.night.essentialIds.filter((id) => ids.has(id)) },
              };
            })}
            onActivitiesChange={(activities) => setHousehold((current) => ({ ...current, activities }))}
            onBack={() => goToStep(1)}
            nextLabel="Comprobar oferta"
            onNext={() => { setRun(true); setToast(''); }}
          />
        </>
      )}


      {run && usual && flexible && verdict && (
        <Panel tone="dark">
          <div className="panel__head"><h3>Así se comportaría en tu vivienda</h3></div>
          <Note level={verdict.tone === 'good' ? 'success' : verdict.tone === 'bad' ? 'error' : 'warning'} title={verdict.title}>{verdict.text}</Note>
          <div className="stat-grid stat-grid--four">
            <Stat tone="solar" value={usual.balanceValid ? coveragePercent(usual.coverageMedian) : 'No válido'} label="Cobertura típica" sub="Mediana de 24 casos" />
            <Stat tone="demand" value={usual.balanceValid ? coveragePercent(usual.coverageWorst, hasUnservedEnergy(usual.unservedKwhWorst)) : 'No válido'} label="Peor hora de retorno" sub="Peor de 24 retornos de red" />
            <Stat tone="storage" value={blackoutCoverage(usual.blackout)} label="Apagón total 24 h" sub="Solo paneles y batería" />
            <Stat tone="demand" value={!usual.balanceValid ? '—' : hasUnservedEnergy(usual.unservedKwhWorst) && usual.unservedKwhWorst < 0.01 ? '< 0,01 kWh' : fmtKwh(usual.unservedKwhWorst)} label="Sin suministrar" sub="Peor caso" />
          </div>
          <div className="table-scroll" tabIndex={0}>
            <table className="scenario-table">
              <caption className="visually-hidden">Comparación de comportamientos de cocina</caption>
              <thead>
                <tr>
                  <th scope="col">Comportamiento</th>
                  <th scope="col">Cobertura típica</th>
                  <th scope="col">Peor caso</th>
                  <th scope="col">Apagón 24 h</th>
                  <th scope="col">Comidas sin cocinar</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Cocina habitual</th>
                  <td>{usual.balanceValid ? coveragePercent(usual.coverageMedian) : 'No válido'}</td>
                  <td>{usual.balanceValid ? coveragePercent(usual.coverageWorst, hasUnservedEnergy(usual.unservedKwhWorst)) : 'No válido'}</td>
                  <td>{blackoutCoverage(usual.blackout)}</td>
                  <td>{usual.balanceValid ? usual.cookingMealsUnmetWorst : '—'}</td>
                </tr>
                <tr>
                  <th scope="row">Cocina flexible</th>
                  <td>{flexible.balanceValid ? coveragePercent(flexible.coverageMedian) : 'No válido'}</td>
                  <td>{flexible.balanceValid ? coveragePercent(flexible.coverageWorst, hasUnservedEnergy(flexible.unservedKwhWorst)) : 'No válido'}</td>
                  <td>{blackoutCoverage(flexible.blackout)}</td>
                  <td>{flexible.balanceValid ? flexible.cookingMealsUnmetWorst : '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="field__hint">El apagón total mide sólo 24 h sin red. No verifica la recarga de la batería ni la autonomía para un segundo día.</p>
          {usual.blackout.balanceValid && usual.blackout.cookingMealsSubstituted > 0 && (
            <Note level="info" title="Comidas con una alternativa">
              En algunas situaciones se usaría la alternativa disponible: {fmtKwh(usual.blackout.cookingEnergyAvoidedKwh)} de demanda eléctrica evitada en el apagón total.
            </Note>
          )}
          <div className="wizard-actions">
            <Button variant="quiet" icon="layers" onClick={saveAsInstallation}>Guardar</Button>
            <Button icon="chevron" trailing onClick={openFullResult}>Guardar y ver detalle</Button>
          </div>
        </Panel>
      )}

      {run && report && (
        <Panel tone="dark">
          <div className="panel__head">
            <h3>Comprobaciones técnicas</h3>
            <Badge tone={report.verified ? 'solar' : 'warning'}>
              {report.status === 'incompatible' ? 'Incompatible' : report.verified ? 'Verificado' : 'Sin verificar'}
            </Badge>
          </div>
          {report.verified && (
            <p style={{ fontSize: '.86rem' }}>No se detectaron incompatibilidades eléctricas con los datos declarados. Esto no certifica la cobertura ni autoriza la instalación.</p>
          )}
          {report.status === 'incompatible' && <Note level="error" title="No lo instales así">Corrige las incompatibilidades indicadas antes de decidir.</Note>}
          {report.status === 'partial' && !report.missing.length && !report.diagnostics.some(({ code }) => code === POWER_ESTIMATE_UNVERIFIED) && (
            <Note level="warning">Los datos y escenarios disponibles no permiten confirmar la compatibilidad eléctrica.</Note>
          )}
          <div className="stack" style={{ gap: '.5rem', marginTop: '.6rem' }}>
            {report.diagnostics.map((d, index) => (
              <Note key={`${d.code}-${index}`} level={d.level === 'error' ? 'error' : d.level === 'warning' ? 'warning' : 'info'}>
                {d.message}
              </Note>
            ))}
          </div>
        </Panel>
      )}

      <Toast message={toast} tone="info" />
    </div>
  );
}