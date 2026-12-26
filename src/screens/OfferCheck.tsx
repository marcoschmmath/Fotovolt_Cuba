import { ScreenHeading } from '../ui/ScreenHeading';
import { StepAppliances } from './wizard/StepAppliances';
import './offer-check.css';
import { clearDraft, peekDraft, stashDraft } from '../app/draftStash';
import { coveragePercent } from '../ui/coverageText';
import { useEffect, useMemo, useState } from 'react';
import type { BatterySpec, InverterSpec, PanelSpec, PowerStationSpec } from '../domain/core/types';
import { hasCookingAppliances } from '../domain/catalog/appliances';
import { useApp } from '../app/AppContext';
import { useOfferEvaluation } from '../app/useCalculation';
import { systemVerdict } from '../app/verdict';
import { hasUnservedEnergy, POWER_ESTIMATE_UNVERIFIED, type ScenarioOutcome } from '../domain/simulator/scenarioGrid';
import { buildOfferSpecs, checkOfferCompatibility, checkOfferEquipmentCompatibility, offerToSystem, type OfferEquipmentForm } from '../domain/simulator/offerReport';
import { systemParams } from '../domain/system/types';
import { createEssentialHouseholdProfile } from '../domain/household/quickProfiles';
import type { HouseholdProfile } from '../domain/household/types';
import { uid } from '../domain/persistence/storage';
import { householdEnergySummary } from '../domain/calculator/loads';
import { Badge, Button, Field, Note, NumberField, Panel, Stat, Stepper, TextField, Toast, fmtKwh, fmtW } from '../ui/components';
import { Icon } from '../ui/icons';

const blackoutCoverage = (scenario: ScenarioOutcome) => scenario.balanceValid
  ? coveragePercent(scenario.coverage, hasUnservedEnergy(scenario.unservedKwh))
  : 'No válido';

const emptyForm: OfferEquipmentForm = {
  panelCount: 8,
  panelW: 0,
  panelVocV: 0,
  panelVmppV: 0,
  panelIscA: 0,
  panelImppA: 0,
  panelTempCoeffVoc: 0,
  panelTempCoeffPmpp: 0,
  panelNoct: 0,
  batteryCount: 2,
  batteryKwhEach: 0,
  batteryV: 0,
  batteryCapacityAh: 0,
  batteryMaxDischargeW: 0,
  batteryMaxChargeW: 0,
  batteryDod: 0.8,
  batteryChargeEff: 0.95,
  batteryDischargeEff: 0.95,
  inverterRatedW: 0,
  inverterSurgeW: 0,
  inverterSurgeSeconds: 0,
  inverterMaxPvInputW: 0,
  inverterEfficiency: 0.92,
  inverterMaxChargeA: 0,
  inverterMaxPvChargeA: 0,
  inverterGridChargerA: 0,
  inverterMaxDischargeA: 0,
  inverterBatteryVoltageV: 0,
  inverterMaxPvVoltageV: 0,
  inverterAcVoltage: 0,
  inverterGridChargerW: 0,
  mpptMaxV: 0,
  mpptMinV: 0,
  mpptMaxA: 0,
  mpptMaxW: 0,
};

type OfferCatalogKind = 'panels' | 'batteries' | 'inverters' | 'powerStations';
type OfferCatalogItem = PanelSpec | BatterySpec | InverterSpec | PowerStationSpec;
type OfferCatalogSelection = Record<OfferCatalogKind, string>;
type OfferManualModes = Record<OfferCatalogKind, boolean>;
type OfferEquipmentMode = 'separate' | 'station';

function catalogItemSummary(kind: OfferCatalogKind, item: OfferCatalogItem): string {
  if (kind === 'panels') {
    const panel = item as PanelSpec;
    return `${panel.powerW} W · Vmp ${panel.vmppV || '—'} V · Voc ${panel.vocV || '—'} V`;
  }
  if (kind === 'batteries') {
    const battery = item as BatterySpec;
    return `${battery.nominalKwh} kWh · ${battery.nominalV || 'tensión no declarada'} V · ${battery.chemistry || 'química no declarada'}`;
  }
  if (kind === 'inverters') {
    const inverter = item as InverterSpec;
    return `${inverter.ratedW} W · PV máx. ${inverter.maxPvInputW || '—'} W · ${inverter.mppt.length} MPPT`;
  }
  const station = item as PowerStationSpec;
  return `${station.battery.nominalKwh} kWh integrados · ${station.inverter.ratedW} W AC · PV máx. ${station.inverter.maxPvInputW} W`;
}

/** Selector buscable de la biblioteca técnica; evita cargar fichas sólo expositivas en los cálculos. */
function OfferCatalogPicker({
  kind,
  items,
  selectedId,
  query,
  manual,
  onQuery,
  onSelect,
  onManual,
  onBack,
}: {
  kind: OfferCatalogKind;
  items: OfferCatalogItem[];
  selectedId: string;
  query: string;
  manual: boolean;
  onQuery: (value: string) => void;
  onSelect: (item: OfferCatalogItem) => void;
  onManual: () => void;
  onBack: () => void;
}) {
  const labels: Record<OfferCatalogKind, { singular: string; placeholder: string }> = {
    panels: { singular: 'panel', placeholder: 'Buscar panel por marca o modelo' },
    batteries: { singular: 'batería', placeholder: 'Buscar batería por marca o modelo' },
    inverters: { singular: 'inversor', placeholder: 'Buscar inversor por marca o modelo' },
    powerStations: { singular: 'estación', placeholder: 'Buscar estación por marca o modelo' },
  };
  const normalized = query.trim().toLocaleLowerCase();
  const matches = items
    .filter((item) => !normalized || `${item.brand} ${item.model}`.toLocaleLowerCase().includes(normalized))
    .sort((a, b) => `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`));
  const visible = normalized ? matches : matches.slice(0, 6);
  const selected = items.find((item) => item.id === selectedId) ?? null;

  return (
    <div className="offer-catalog-picker">
      {manual ? (
        <div className="offer-catalog-picker__manual">
          <span>Entrada manual</span>
          <button type="button" className="linkish" onClick={onBack}>Volver a buscar en el catálogo</button>
        </div>
      ) : (
        <>
          <label className="field">
            <span className="field__label">Buscar en el catálogo</span>
            <input
              type="search"
              aria-label={labels[kind].placeholder}
              placeholder={labels[kind].placeholder}
              value={query}
              onChange={(event) => onQuery(event.target.value)}
            />
          </label>
          {selected && (
            <div className="offer-catalog-picker__selected">
              <div>
                <strong>{selected.brand} · {selected.model}</strong>
                <span>{catalogItemSummary(kind, selected)}</span>
              </div>
              <Badge tone={selected.isDemo ? 'warning' : 'solar'}>
                {selected.isDemo ? 'Ficha sintética de prueba' : 'Seleccionado'}
              </Badge>
              {selected.note && (
                <details className="offer-catalog-picker__note">
                  <summary>Notas de la ficha</summary>
                  <p>{selected.note}</p>
                </details>
              )}
              {selected.sourceUrl && <a href={selected.sourceUrl} target="_blank" rel="noreferrer">Consultar ficha técnica</a>}
            </div>
          )}
          <div className="offer-catalog-picker__results" aria-live="polite">
            {visible.length > 0 ? visible.map((item) => (
              <button
                type="button"
                key={item.id}
                className={item.id === selectedId ? 'is-selected' : ''}
                aria-pressed={item.id === selectedId}
                aria-label={`Seleccionar ${labels[kind].singular}: ${item.brand} ${item.model}`}
                onClick={() => onSelect(item)}
              >
                <span><strong>{item.brand} · {item.model}</strong><small>{catalogItemSummary(kind, item)}</small></span>
                {item.isDemo && <Badge tone="warning">Prueba</Badge>}
                {item.id === selectedId && <Icon name="check" size={18} />}
              </button>
            )) : (
              <p className="field__hint" role="status">
                {kind === 'powerStations'
                  ? 'No hay estaciones registradas en la biblioteca técnica. Añade una ficha completa desde Catálogo antes de comprobarla.'
                  : 'No encontramos ese modelo en la biblioteca técnica. Puedes introducirlo manualmente.'}
              </p>
            )}
            {!normalized && matches.length > visible.length && (
              <p className="field__hint">Escribe una marca o modelo para filtrar los {matches.length} equipos.</p>
            )}
          </div>
          {kind !== 'powerStations' && (
            <Button variant="quiet" icon="plus" onClick={onManual}>
              No aparece: introducir {labels[kind].singular} manualmente
            </Button>
          )}
        </>
      )}
    </div>
  );
}

/**
 * El comprobador de ofertas parte de los equipos mínimos del recorrido
 * principal. La selección se clona para no modificar la vivienda guardada.
 */
function initialOfferHousehold(source: HouseholdProfile | null): HouseholdProfile {
  const selected = source?.appliances.length ? source : createEssentialHouseholdProfile();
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
  flowVersion?: 2;
  catalogSelection?: OfferCatalogSelection;
  manualModes?: OfferManualModes;
  equipmentMode?: OfferEquipmentMode;
  returnToReview?: boolean;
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
  // Los borradores de la versión anterior guardaban step=2 como «Tu casa».
  const [step, setStep] = useState(() => restored?.flowVersion === 2
    ? Math.min(5, Math.max(1, restored.step ?? 1))
    : restored?.step === 2 ? 5 : 1);
  const [returnToReview, setReturnToReview] = useState(() => restored?.returnToReview === true);
  const [catalogSelection, setCatalogSelection] = useState<OfferCatalogSelection>(() =>
    restored?.catalogSelection ?? { panels: '', batteries: '', inverters: '', powerStations: '' },
  );
  const [equipmentMode, setEquipmentMode] = useState<OfferEquipmentMode>(() =>
    restored?.equipmentMode ?? (restored?.form?.powerStationId ? 'station' : 'separate'),
  );
  const [manualModes, setManualModes] = useState<OfferManualModes>(() =>
    restored?.manualModes ?? {
      // Los borradores anteriores a los selectores se recuperan como entradas manuales.
      panels: Boolean(restored?.form),
      batteries: Boolean(restored?.form),
      inverters: Boolean(restored?.form),
      powerStations: false,
    },
  );
  const [catalogSearch, setCatalogSearch] = useState<OfferCatalogSelection>({
    panels: '', batteries: '', inverters: '', powerStations: '',
  });
  const [run, setRun] = useState(false);
  const [toast, setToast] = useState('');
  const [savedId, setSavedId] = useState<string | null>(null);
  const params = useMemo(() => systemParams(), []);

  useEffect(() => {
    stashDraft('/oferta', { householdId, form, household, step, flowVersion: 2, catalogSelection, manualModes, equipmentMode, returnToReview });
  }, [householdId, form, household, step, catalogSelection, manualModes, equipmentMode, returnToReview]);

  function goToStep(next: number) {
    setStep(next);
    setRun(false);
    setToast('');
    setSavedId(null);
    window.scrollTo?.({ top: 0, behavior: 'auto' });
  }

  function editEquipmentStep(target: number) {
    setReturnToReview(true);
    goToStep(target);
  }

  function continueEquipmentStep(next: number) {
    const destination = returnToReview ? 4 : next;
    setReturnToReview(false);
    goToStep(destination);
  }

  function handleStepperStep(target: number) {
    if (step >= 4 && target < 4) {
      editEquipmentStep(target);
      return;
    }
    goToStep(target);
  }

  function chooseHousehold(id: string) {
    const source = state.households.find((item) => item.id === id) ?? null;
    setHouseholdId(id);
    setHousehold(initialOfferHousehold(source));
    setRun(false);
    setSavedId(null);
  }

  const panelCatalog = state.panels.filter((item) => !item.isReference);
  const batteryCatalog = state.batteries.filter((item) => !item.isReference);
  const inverterCatalog = state.inverters.filter((item) => !item.isReference);
  const powerStationCatalog = state.powerStations.filter((item) => !item.isReference);
  const selectedPanel = panelCatalog.find((item) => item.id === catalogSelection.panels) ?? null;
  const selectedBattery = batteryCatalog.find((item) => item.id === catalogSelection.batteries) ?? null;
  const selectedInverter = inverterCatalog.find((item) => item.id === catalogSelection.inverters) ?? null;
  const selectedPowerStation = powerStationCatalog.find((item) => item.id === catalogSelection.powerStations) ?? null;
  const canContinueInverter = equipmentMode === 'station'
    ? Boolean(selectedPowerStation)
    : manualModes.inverters
      ? form.inverterRatedW > 0 && form.inverterMaxPvInputW > 0 && form.inverterBatteryVoltageV > 0
      : Boolean(selectedInverter);
  const canContinueBattery = equipmentMode === 'station'
    ? Boolean(selectedPowerStation)
    : manualModes.batteries
      ? form.batteryKwhEach > 0 && form.batteryV > 0
      : Boolean(selectedBattery);
  const canContinuePanel = manualModes.panels ? form.panelW > 0 : Boolean(selectedPanel);
  const canContinueOffer = form.panelCount >= 1 && form.batteryCount >= 1 &&
    canContinuePanel && canContinueBattery && canContinueInverter;

  const specs = useMemo(() => buildOfferSpecs(form), [form]);
  const equipmentReport = useMemo(
    () => canContinueOffer ? checkOfferEquipmentCompatibility({ form, ...specs }) : null,
    [form, specs, canContinueOffer],
  );
  const system = useMemo(
    () => offerToSystem(form, household.id, `Oferta: ${form.panelCount}×${form.panelW} W`, params),
    [form, household.id, params],
  );
  // La simulación de la vivienda no se ejecuta mientras se seleccionan los equipos.
  const evaluation = useOfferEvaluation(state, household, system, specs.panel, specs.battery, specs.inverter, step === 5 && run);
  const report = useMemo(
    () => run && step === 5 ? checkOfferCompatibility({ household, form, ...specs, evaluation }) : null,
    [household, form, specs, evaluation, run, step],
  );

  const set = <K extends keyof OfferEquipmentForm>(key: K, value: OfferEquipmentForm[K]) => {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === 'mpptMaxV' || key === 'mpptMinV' || key === 'mpptMaxA' || key === 'mpptMaxW') {
        const rows = current.inverterMppt?.length ? current.inverterMppt : [{
          maxVoltageV: current.mpptMaxV,
          minVoltageV: current.mpptMinV,
          maxCurrentA: current.mpptMaxA,
          maxPowerW: current.mpptMaxW,
        }];
        const first = { ...rows[0] };
        if (key === 'mpptMaxV') first.maxVoltageV = Number(value);
        if (key === 'mpptMinV') first.minVoltageV = Number(value);
        if (key === 'mpptMaxA') first.maxCurrentA = Number(value);
        if (key === 'mpptMaxW') first.maxPowerW = Number(value);
        next.inverterMppt = [first, ...rows.slice(1)];
      }
      return next;
    });
    setRun(false);
    setSavedId(null);
  };

  function choosePanel(item: PanelSpec) {
    setCatalogSelection((current) => ({ ...current, panels: item.id }));
    setManualModes((current) => ({ ...current, panels: false }));
    setForm((current) => ({
      ...current,
      panelBrand: item.brand, panelModel: item.model, panelIsDemo: item.isDemo,
      panelNote: item.note, panelSourceUrl: item.sourceUrl,
      panelW: item.powerW, panelVocV: item.vocV, panelVmppV: item.vmppV,
      panelIscA: item.iscA, panelImppA: item.imppA,
      panelTempCoeffVoc: item.tempCoeffVoc, panelTempCoeffPmpp: item.tempCoeffPmpp, panelNoct: item.noct,
    }));
    setRun(false);
    setSavedId(null);
  }

  function chooseBattery(item: BatterySpec) {
    setEquipmentMode('separate');
    setCatalogSelection((current) => ({ ...current, batteries: item.id, powerStations: '' }));
    setManualModes((current) => ({ ...current, batteries: false }));
    setForm((current) => ({
      ...current,
      powerStationId: undefined,
      batteryBrand: item.brand, batteryModel: item.model, batteryChemistry: item.chemistry,
      batteryIsDemo: item.isDemo, batteryNote: item.note, batterySourceUrl: item.sourceUrl,
      batteryKwhEach: item.nominalKwh, batteryV: item.nominalV, batteryCapacityAh: item.capacityAh,
      batteryMaxDischargeW: item.maxDischargeW, batteryMaxDischargeA: item.maxDischargeA,
      batteryMaxChargeW: item.maxChargeW, batteryDod: item.dod,
      batteryChargeEff: item.chargeEff, batteryDischargeEff: item.dischargeEff,
    }));
    setRun(false);
    setSavedId(null);
  }

  function chooseInverter(item: InverterSpec) {
    const firstMppt = item.mppt[0];
    setEquipmentMode('separate');
    setCatalogSelection((current) => ({ ...current, inverters: item.id, powerStations: '' }));
    setManualModes((current) => ({ ...current, inverters: false }));
    setForm((current) => ({
      ...current,
      powerStationId: undefined,
      inverterBrand: item.brand, inverterModel: item.model,
      inverterIsDemo: item.isDemo, inverterNote: item.note, inverterSourceUrl: item.sourceUrl,
      inverterRatedW: item.ratedW, inverterSurgeW: item.surgeW, inverterSurgeSeconds: item.surgeSeconds,
      inverterMaxPvInputW: item.maxPvInputW, inverterMaxPvVoltageV: item.maxPvVoltageV,
      inverterEfficiency: item.efficiency, inverterMaxChargeA: item.maxChargeA,
      inverterMaxPvChargeA: item.maxPvChargeA, inverterGridChargerA: item.gridChargerA,
      inverterMaxDischargeA: item.maxDischargeA, inverterBatteryVoltageV: item.batteryVoltageV,
      inverterAcVoltage: item.acVoltages.length === 2 ? 'both' : item.acVoltages[0] ?? 0,
      inverterGridChargerW: item.gridChargerW ?? 0,
      inverterMppt: item.mppt.map((row) => ({ ...row })),
      mpptMaxV: firstMppt?.maxVoltageV ?? 0,
      mpptMinV: firstMppt?.minVoltageV ?? 0,
      mpptMaxA: firstMppt?.maxCurrentA ?? 0,
      mpptMaxW: firstMppt?.maxPowerW ?? 0,
    }));
    setRun(false);
    setSavedId(null);
  }

  function choosePowerStation(item: PowerStationSpec) {
    const battery = item.battery;
    const inverter = item.inverter;
    const firstMppt = inverter.mppt[0];
    setEquipmentMode('station');
    setCatalogSelection((current) => ({
      ...current,
      powerStations: item.id,
      batteries: '',
      inverters: '',
    }));
    setManualModes((current) => ({ ...current, batteries: false, inverters: false, powerStations: false }));
    setForm((current) => ({
      ...current,
      powerStationId: item.id,
      batteryCount: 1,
      batteryBrand: item.brand,
      batteryModel: item.model,
      batteryChemistry: battery.chemistry,
      batteryIsDemo: item.isDemo,
      batteryNote: item.note,
      batterySourceUrl: item.sourceUrl,
      batteryKwhEach: battery.nominalKwh,
      batteryV: battery.nominalV,
      batteryCapacityAh: battery.capacityAh,
      batteryMaxDischargeW: battery.maxDischargeW,
      batteryMaxDischargeA: battery.maxDischargeA,
      batteryMaxChargeW: battery.maxChargeW,
      batteryDod: battery.dod,
      batteryChargeEff: battery.chargeEff,
      batteryDischargeEff: battery.dischargeEff,
      inverterBrand: item.brand,
      inverterModel: item.model,
      inverterIsDemo: item.isDemo,
      inverterNote: item.note,
      inverterSourceUrl: item.sourceUrl,
      inverterRatedW: inverter.ratedW,
      inverterSurgeW: inverter.surgeW,
      inverterSurgeSeconds: inverter.surgeSeconds,
      inverterMaxPvInputW: inverter.maxPvInputW,
      inverterMaxPvVoltageV: inverter.maxPvVoltageV,
      inverterEfficiency: inverter.efficiency,
      inverterMaxChargeA: inverter.maxChargeA,
      inverterMaxPvChargeA: inverter.maxPvChargeA,
      inverterGridChargerA: inverter.gridChargerA,
      inverterMaxDischargeA: inverter.maxDischargeA,
      inverterBatteryVoltageV: inverter.batteryVoltageV,
      inverterAcVoltage: inverter.acVoltages.length === 2
        ? 'both'
        : inverter.acVoltages[0] ?? 0,
      inverterGridChargerW: inverter.gridChargerW ?? 0,
      inverterMppt: inverter.mppt.map((row) => ({ ...row })),
      mpptMaxV: firstMppt?.maxVoltageV ?? 0,
      mpptMinV: firstMppt?.minVoltageV ?? 0,
      mpptMaxA: firstMppt?.maxCurrentA ?? 0,
      mpptMaxW: firstMppt?.maxPowerW ?? 0,
    }));
    setRun(false);
    setSavedId(null);
  }

  function useSeparateEquipment() {
    setEquipmentMode('separate');
    setCatalogSelection((current) => ({ ...current, powerStations: '' }));
    setForm((current) => ({ ...current, powerStationId: undefined }));
    setRun(false);
    setSavedId(null);
  }

  function useManual(kind: OfferCatalogKind) {
    if (kind === 'powerStations') return;
    if (kind === 'inverters' || kind === 'batteries') useSeparateEquipment();
    setCatalogSelection((current) => ({ ...current, [kind]: '' }));
    setManualModes((current) => ({ ...current, [kind]: true }));
    setForm((current) => {
      if (kind === 'panels') return {
        ...current, panelBrand: '', panelModel: '', panelIsDemo: false, panelNote: undefined, panelSourceUrl: undefined,
      };
      if (kind === 'batteries') return {
        ...current, batteryBrand: '', batteryModel: '', batteryChemistry: '', batteryIsDemo: false, batteryNote: undefined, batterySourceUrl: undefined,
      };
      return {
        ...current, inverterBrand: '', inverterModel: '', inverterIsDemo: false, inverterNote: undefined, inverterSourceUrl: undefined,
      };
    });
    setRun(false);
    setSavedId(null);
  }

  function useCatalog(kind: OfferCatalogKind) {
    setManualModes((current) => ({ ...current, [kind]: false }));
    setCatalogSearch((current) => ({ ...current, [kind]: '' }));
    setRun(false);
  }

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
    if (!household || (equipmentMode === 'station' && !selectedPowerStation)) return null;
    if (savedId && state.installations.some((i) => i.id === savedId)) return savedId;
    const built = buildOfferSpecs(form);
    const suffix = uid('of');
    const panel = { ...built.panel, id: `${built.panel.id}-${suffix}` };
    const powerStation = equipmentMode === 'station' ? selectedPowerStation : null;
    const battery = powerStation ? powerStation.battery : { ...built.battery, id: `${built.battery.id}-${suffix}` };
    const inverter = powerStation ? powerStation.inverter : { ...built.inverter, id: `${built.inverter.id}-${suffix}` };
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
      batteryCount: powerStation ? 1 : Math.max(1, form.batteryCount),
      inverterId: inverter.id,
      ...(powerStation ? { powerStationId: powerStation.id } : {}),
      createdAt: now,
      updatedAt: now,
    };
    patch((current) => ({
      households: [...current.households, savedHousehold],
      panels: [...current.panels, panel],
      batteries: powerStation ? current.batteries : [...current.batteries, battery],
      inverters: powerStation ? current.inverters : [...current.inverters, inverter],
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
      <Stepper
        step={step}
        labels={['Inversor o estación', equipmentMode === 'station' ? 'Batería integrada' : 'Batería', 'Paneles', 'Revisión', 'Tu casa']}
        onStep={handleStepperStep}
        canGoTo={(target) => target <= step && (target !== 5 || equipmentReport?.status !== 'incompatible')}
      />

      {step === 1 && (
        <>
          <ScreenHeading label="Comprobación de oferta · 1/5" icon="layers" title="¿Qué equipo principal te ofrecen?">
            Puede ser un inversor con baterías independientes o una estación de energía que ya integra batería, inversor y controlador solar.
          </ScreenHeading>
          <section className="slot offer-equipment-section">
            <div className="row row--wrap" style={{ gap: '.45rem', marginBottom: '.75rem' }}>
              <Button variant="quiet" aria-pressed={equipmentMode === 'separate'} onClick={useSeparateEquipment}>Inversor + batería</Button>
              <Button variant="quiet" aria-pressed={equipmentMode === 'station'} onClick={() => {
                setEquipmentMode('station');
                setManualModes((current) => ({ ...current, powerStations: false }));
                setCatalogSelection((current) => ({ ...current, powerStations: '' }));
                setForm((current) => ({ ...current, powerStationId: undefined }));
                setRun(false);
                setSavedId(null);
              }}>Estación todo-en-uno</Button>
            </div>
            {equipmentMode === 'station' ? (
              <OfferCatalogPicker
                kind="powerStations" items={powerStationCatalog} selectedId={catalogSelection.powerStations}
                query={catalogSearch.powerStations} manual={false}
                onQuery={(value) => setCatalogSearch((current) => ({ ...current, powerStations: value }))}
                onSelect={(item) => choosePowerStation(item as PowerStationSpec)}
                onManual={() => undefined} onBack={() => useSeparateEquipment()}
              />
            ) : (
              <OfferCatalogPicker
                kind="inverters" items={inverterCatalog} selectedId={catalogSelection.inverters}
                query={catalogSearch.inverters} manual={manualModes.inverters}
                onQuery={(value) => setCatalogSearch((current) => ({ ...current, inverters: value }))}
                onSelect={(item) => chooseInverter(item as InverterSpec)}
                onManual={() => useManual('inverters')} onBack={() => useCatalog('inverters')}
              />
            )}
            {equipmentMode === 'separate' && manualModes.inverters && (
              <>
                <div className="field-grid">
                  <TextField label="Marca del inversor" value={form.inverterBrand ?? ''} onChange={(v) => set('inverterBrand', v)} placeholder="Ej.: Deye" />
                  <TextField label="Modelo del inversor" value={form.inverterModel ?? ''} onChange={(v) => set('inverterModel', v)} placeholder="Modelo o referencia" />
                  <NumberField label="Potencia continua" value={form.inverterRatedW} min={0} max={30000} step={100} unit="W" onChange={(v) => set('inverterRatedW', v)} />
                  <NumberField label="Potencia fotovoltaica máxima admitida" value={form.inverterMaxPvInputW} min={0} max={100000} step={100} unit="W" onChange={(v) => set('inverterMaxPvInputW', v)} />
                  <NumberField label="Tensión nominal del banco admitida" value={form.inverterBatteryVoltageV} min={0} max={1000} unit="V" onChange={(v) => set('inverterBatteryVoltageV', v)} />
                </div>
                <details className="offer-technical-details">
                  <summary>Completar otros datos técnicos (opcional)</summary>
                  <div className="field-grid">
                    <NumberField label="Potencia de arranque" value={form.inverterSurgeW} min={0} max={100000} step={100} unit="W" onChange={(v) => set('inverterSurgeW', v)} />
                    <NumberField label="Duración admisible del pico" value={form.inverterSurgeSeconds ?? 0} min={0} max={600} unit="s" onChange={(v) => set('inverterSurgeSeconds', v)} />
                    <NumberField label="Tensión PV máxima absoluta" value={form.inverterMaxPvVoltageV ?? 0} min={0} max={2000} unit="V" onChange={(v) => set('inverterMaxPvVoltageV', v)} />
                    <NumberField label="Corriente máxima combinada de carga" value={form.inverterMaxChargeA} min={0} max={500} unit="A" onChange={(v) => set('inverterMaxChargeA', v)} />
                    <NumberField label="Corriente máxima de carga desde PV" value={form.inverterMaxPvChargeA ?? 0} min={0} max={500} unit="A" onChange={(v) => set('inverterMaxPvChargeA', v > 0 ? v : undefined)} />
                    <NumberField label="Corriente máxima de carga desde red" value={form.inverterGridChargerA ?? 0} min={0} max={500} unit="A" onChange={(v) => set('inverterGridChargerA', v > 0 ? v : undefined)} />
                    <NumberField label="Corriente máxima de descarga" value={form.inverterMaxDischargeA} min={0} max={500} unit="A" onChange={(v) => set('inverterMaxDischargeA', v)} />
                    <NumberField label="Potencia del cargador AC" value={form.inverterGridChargerW} min={0} max={20000} step={100} unit="W" onChange={(v) => set('inverterGridChargerW', v)} />
                    <NumberField label="MPPT tensión máxima" value={form.mpptMaxV} min={0} max={2000} unit="V" onChange={(v) => set('mpptMaxV', v)} />
                    <NumberField label="MPPT tensión mínima" value={form.mpptMinV} min={0} max={2000} unit="V" onChange={(v) => set('mpptMinV', v)} />
                    <NumberField label="MPPT corriente máxima" value={form.mpptMaxA} min={0} max={100} unit="A" onChange={(v) => set('mpptMaxA', v)} />
                    <NumberField label="MPPT potencia máxima" value={form.mpptMaxW} min={0} max={100000} step={100} unit="W" onChange={(v) => set('mpptMaxW', v)} />
                    <Field label="Salida AC del inversor" htmlFor="offer-ac-voltage">
                      <select id="offer-ac-voltage" value={form.inverterAcVoltage} onChange={(event) => {
                        const value = event.target.value;
                        set('inverterAcVoltage', value === 'both' ? 'both' : value === '110' ? 110 : value === '220' ? 220 : 0);
                      }}>
                        <option value="0">Sin declarar</option><option value="110">110 V</option>
                        <option value="220">220 V</option><option value="both">110 y 220 V</option>
                      </select>
                    </Field>
                  </div>
                </details>
              </>
            )}
          </section>
          {!canContinueInverter && <p className="field__hint" role="status">{equipmentMode === 'station'
            ? 'Selecciona una estación de energía de la biblioteca técnica.'
            : 'Selecciona un inversor o introduce su potencia continua, entrada PV máxima y tensión de batería.'}</p>}
          <div className="action-bar"><div className="action-bar__buttons">
            <Button variant="quiet" onClick={() => navigate('/')}>Cancelar</Button>
            <Button icon="chevron" trailing disabled={!canContinueInverter} onClick={() => continueEquipmentStep(2)}>
              {returnToReview
                ? 'Volver a revisar compatibilidad'
                : equipmentMode === 'station' ? 'Continuar a batería integrada' : 'Continuar a batería'}
            </Button>
          </div></div>
        </>
      )}

      {step === 2 && (
        <>
          <ScreenHeading label="Comprobación de oferta · 2/5" icon="battery" title={equipmentMode === 'station' ? 'Batería integrada' : '¿Qué batería incluye?'}>
            {equipmentMode === 'station'
              ? 'La capacidad forma parte de la estación seleccionada y no se puede reemplazar por módulos externos.'
              : 'Selecciona el modelo y cuántas unidades forman el banco. La tensión debe ser compatible con el inversor elegido.'}
          </ScreenHeading>
          {equipmentMode === 'station' ? (
            <Panel tone="paper" className="offer-equipment-review">
              {selectedPowerStation ? (
                <>
                  <span className="field__hint">ESTACIÓN DE ENERGÍA · EQUIPO INTEGRADO</span>
                  <strong>{selectedPowerStation.brand} · {selectedPowerStation.model}</strong>
                  <span>{fmtKwh(selectedPowerStation.battery.nominalKwh)} de batería · {fmtW(selectedPowerStation.inverter.ratedW)} de salida AC</span>
                  <span className="field__hint">Se cuenta una estación. No se agregan baterías ni inversores separados.</span>
                </>
              ) : (
                <Note level="warning" title="Selecciona una estación">Vuelve al paso anterior para escoger el modelo que aparece en la oferta.</Note>
              )}
            </Panel>
          ) : (
            <>
              <section className="slot offer-equipment-section">
                        <OfferCatalogPicker
                          kind="batteries" items={batteryCatalog} selectedId={catalogSelection.batteries}
                          query={catalogSearch.batteries} manual={manualModes.batteries}
                          onQuery={(value) => setCatalogSearch((current) => ({ ...current, batteries: value }))}
                          onSelect={(item) => chooseBattery(item as BatterySpec)}
                          onManual={() => useManual('batteries')} onBack={() => useCatalog('batteries')}
                        />
                        <NumberField label="Cantidad de baterías" value={form.batteryCount} min={1} max={50} step={1} onChange={(v) => set('batteryCount', Math.round(v))} />
                        {manualModes.batteries && (
                          <>
                            <div className="field-grid">
                              <TextField label="Marca de la batería" value={form.batteryBrand ?? ''} onChange={(v) => set('batteryBrand', v)} placeholder="Ej.: MUST" />
                              <TextField label="Modelo de la batería" value={form.batteryModel ?? ''} onChange={(v) => set('batteryModel', v)} placeholder="Modelo o referencia" />
                              <TextField label="Química (si la conoces)" value={form.batteryChemistry ?? ''} onChange={(v) => set('batteryChemistry', v)} placeholder="Ej.: LiFePO₄" />
                              <NumberField label="Capacidad por batería" value={form.batteryKwhEach} min={0} max={50} step={0.1} unit="kWh" onChange={(v) => set('batteryKwhEach', v)} />
                              <NumberField label="Tensión nominal por módulo" value={form.batteryV} min={0} max={1000} step={0.1} unit="V" onChange={(v) => set('batteryV', v)} />
                            </div>
                            <details className="offer-technical-details">
                              <summary>Completar otros datos técnicos (opcional)</summary>
                              <div className="field-grid">
                                <NumberField label="Capacidad en Ah" value={form.batteryCapacityAh} min={0} max={10000} unit="Ah" onChange={(v) => set('batteryCapacityAh', v)} />
                                <NumberField label="Corriente máxima de descarga continua" value={form.batteryMaxDischargeA ?? 0} min={0} max={10000} unit="A" onChange={(v) => set('batteryMaxDischargeA', v > 0 ? v : undefined)} />
                                <NumberField label="Potencia máxima de descarga continua" value={form.batteryMaxDischargeW} min={0} max={100000} step={100} unit="W" onChange={(v) => set('batteryMaxDischargeW', v)} />
                                <NumberField label="Potencia máxima de carga" value={form.batteryMaxChargeW} min={0} max={100000} step={100} unit="W" onChange={(v) => set('batteryMaxChargeW', v)} />
                                <NumberField label="Profundidad de descarga" value={form.batteryDod} min={0.05} max={1} step={0.05} onChange={(v) => set('batteryDod', v)} />
                                <NumberField label="Eficiencia de carga" value={form.batteryChargeEff} min={0.5} max={1} step={0.01} onChange={(v) => set('batteryChargeEff', v)} />
                                <NumberField label="Eficiencia de descarga" value={form.batteryDischargeEff} min={0.5} max={1} step={0.01} onChange={(v) => set('batteryDischargeEff', v)} />
                              </div>
                            </details>
                          </>
                        )}
              </section>
              {!canContinueBattery && <p className="field__hint" role="status">Selecciona una batería o una estación integrada en el paso anterior.</p>}
            </>
          )}
          <div className="action-bar"><div className="action-bar__buttons">
            <Button variant="quiet" onClick={() => goToStep(1)}>Volver al inversor</Button>
            <Button icon="chevron" trailing disabled={!canContinueBattery} onClick={() => continueEquipmentStep(3)}>
              {returnToReview ? 'Volver a revisar compatibilidad' : 'Continuar a paneles'}
            </Button>
          </div></div>
        </>
      )}

      {step === 3 && (
        <>
          <ScreenHeading label="Comprobación de oferta · 3/5" icon="solar-panel" title="¿Qué paneles incluye?">
            Selecciona el modelo y la cantidad de módulos. Después revisaremos que el banco y el campo fotovoltaico puedan conectarse al inversor.
          </ScreenHeading>
          <section className="slot offer-equipment-section">
            <OfferCatalogPicker
              kind="panels" items={panelCatalog} selectedId={catalogSelection.panels}
              query={catalogSearch.panels} manual={manualModes.panels}
              onQuery={(value) => setCatalogSearch((current) => ({ ...current, panels: value }))}
              onSelect={(item) => choosePanel(item as PanelSpec)}
              onManual={() => useManual('panels')} onBack={() => useCatalog('panels')}
            />
            <NumberField label="Cantidad de paneles" value={form.panelCount} min={1} max={200} step={1} onChange={(v) => set('panelCount', Math.round(v))} />
            {manualModes.panels && (
              <>
                <div className="field-grid">
                  <TextField label="Marca del panel" value={form.panelBrand ?? ''} onChange={(v) => set('panelBrand', v)} placeholder="Ej.: Trina Solar" />
                  <TextField label="Modelo del panel" value={form.panelModel ?? ''} onChange={(v) => set('panelModel', v)} placeholder="Modelo o referencia" />
                  <NumberField label="Potencia por panel" value={form.panelW} min={0} max={2000} step={10} unit="W" onChange={(v) => set('panelW', v)} />
                </div>
                <details className="offer-technical-details">
                  <summary>Completar otros datos técnicos (opcional)</summary>
                  <div className="field-grid">
                    <NumberField label="Voc del panel" value={form.panelVocV} min={0} max={200} step={0.1} unit="V" onChange={(v) => set('panelVocV', v)} />
                    <NumberField label="Vmp del panel" value={form.panelVmppV} min={0} max={200} step={0.1} unit="V" onChange={(v) => set('panelVmppV', v)} />
                    <NumberField label="Isc del panel" value={form.panelIscA} min={0} max={50} step={0.1} unit="A" onChange={(v) => set('panelIscA', v)} />
                    <NumberField label="Imp del panel" value={form.panelImppA} min={0} max={50} step={0.1} unit="A" onChange={(v) => set('panelImppA', v)} />
                    <NumberField label="NOCT" value={form.panelNoct} min={0} max={80} unit="°C" onChange={(v) => set('panelNoct', v)} />
                    <NumberField label="Coeficiente térmico Voc" value={form.panelTempCoeffVoc} min={-0.02} max={0} unit="1/°C" onChange={(v) => set('panelTempCoeffVoc', v)} />
                    <NumberField label="Coeficiente térmico de potencia" value={form.panelTempCoeffPmpp} min={-0.02} max={0} unit="1/°C" onChange={(v) => set('panelTempCoeffPmpp', v)} />
                  </div>
                </details>
              </>
            )}
          </section>
          {!canContinuePanel && <p className="field__hint" role="status">Selecciona un panel o introduce su potencia nominal.</p>}
          <div className="action-bar"><div className="action-bar__buttons">
            <Button variant="quiet" onClick={() => goToStep(2)}>Volver a batería / estación</Button>
            <Button icon="chevron" trailing disabled={!canContinuePanel || !canContinueOffer} onClick={() => continueEquipmentStep(4)}>
              Revisar compatibilidad
            </Button>
          </div></div>
        </>
      )}

      {step === 4 && (
        <>
          <ScreenHeading label="Comprobación de oferta · 4/5" icon="shield" title="Revisemos los equipos">
            Antes de preguntarte qué tienes en casa, comprobamos la conexión de los paneles con el inversor o controlador solar integrado.
          </ScreenHeading>
          <div className="offer-equipment-review">
            {equipmentMode === 'station' && selectedPowerStation ? (
              <Panel tone="paper">
                <span className="field__hint">ESTACIÓN DE ENERGÍA · UNIDAD INTEGRADA</span>
                <strong>{selectedPowerStation.brand} · {selectedPowerStation.model}</strong>
                <span>{fmtKwh(selectedPowerStation.battery.nominalKwh)} · salida {fmtW(selectedPowerStation.inverter.ratedW)} · entrada FV {fmtW(selectedPowerStation.inverter.maxPvInputW)}</span>
                <Button variant="quiet" onClick={() => editEquipmentStep(1)}>Cambiar estación</Button>
              </Panel>
            ) : (
              <>
                <Panel tone="paper">
                  <span className="field__hint">INVERSOR</span>
                  <strong>{form.inverterBrand || 'Inversor'} · {form.inverterModel || 'Modelo manual'}</strong>
                  <span>{fmtW(form.inverterRatedW)} · banco {form.inverterBatteryVoltageV || '—'} V · 1 unidad</span>
                  <Button variant="quiet" onClick={() => editEquipmentStep(1)}>Cambiar inversor</Button>
                </Panel>
                <Panel tone="paper">
                  <span className="field__hint">BATERÍA</span>
                  <strong>{form.batteryBrand || 'Batería'} · {form.batteryModel || 'Modelo manual'}</strong>
                  <span>{form.batteryCount} × {fmtKwh(form.batteryKwhEach)} · {form.batteryV || '—'} V por módulo</span>
                  <Button variant="quiet" onClick={() => editEquipmentStep(2)}>Cambiar batería</Button>
                </Panel>
              </>
            )}
            <Panel tone="paper">
              <span className="field__hint">PANELES</span>
              <strong>{form.panelBrand || 'Panel'} · {form.panelModel || 'Modelo manual'}</strong>
              <span>{form.panelCount} × {fmtW(form.panelW)} · {fmtW(form.panelCount * form.panelW)} instalados</span>
              <Button variant="quiet" onClick={() => editEquipmentStep(3)}>Cambiar paneles</Button>
            </Panel>
          </div>
          <Panel tone="paper" className="offer-equipment-verification">
            <div className="row row--between">
              <strong>Compatibilidad eléctrica</strong>
              <Badge tone={equipmentReport?.status === 'verified' ? 'solar' : 'warning'}>
                {equipmentReport?.status === 'incompatible' ? 'Incompatible' : equipmentReport?.status === 'verified' ? 'Sin incompatibilidades detectadas' : 'Verificación parcial'}
              </Badge>
            </div>
            {equipmentReport?.status === 'incompatible' ? (
              <>
                <Note level="error" title="No continúes con esta combinación">
                  Hay conexiones eléctricas incompatibles entre los equipos seleccionados. Corrige el elemento indicado antes de describir tu vivienda.
                </Note>
                <div className="stack offer-equipment-errors">
                  {equipmentReport.diagnostics.filter((item) => item.level === 'error').map((item, index) => (
                    <div key={`${item.code}-${index}`}>
                      <strong>{item.message}</strong>
                      <p>{item.code === 'BATT_VOLTAGE'
                        ? 'Cambia la batería por un banco de la tensión admitida, o el inversor por un modelo compatible con esa batería.'
                        : item.code === 'PV_INPUT'
                          ? 'Reduce la cantidad/potencia de paneles o elige un inversor que admita una entrada fotovoltaica mayor.'
                          : item.code === 'MPPT'
                            ? 'Cambia el inversor o el modelo/cantidad de paneles para que las tensiones, corrientes y potencias de los strings estén dentro de los límites MPPT.'
                            : 'Revisa la especificación que aparece en el mensaje y sustituye el equipo que impone el límite incompatible.'}</p>
                    </div>
                  ))}
                </div>
              </>
            ) : equipmentReport?.status === 'verified' ? (
              <Note level="success">No detectamos incompatibilidades eléctricas entre los equipos con los datos declarados. La demanda de tu vivienda se comprobará en el paso siguiente.</Note>
            ) : (
              <>
                <Note level="warning">No encontramos una incompatibilidad conocida. Hay datos de las fichas que no se han podido verificar, pero puedes continuar; no vamos a pedirte que inventes esos valores.</Note>
                {equipmentReport?.missing.length ? (
                  <details className="offer-unverified-details">
                    <summary>Ver datos pendientes de confirmar ({equipmentReport.missing.length})</summary>
                    <ul>{equipmentReport.missing.map((item) => <li key={item}>{item}</li>)}</ul>
                  </details>
                ) : null}
              </>
            )}
          </Panel>
          <div className="action-bar"><div className="action-bar__buttons">
            <Button variant="quiet" onClick={() => goToStep(3)}>Volver a paneles</Button>
            <Button icon="chevron" trailing disabled={equipmentReport?.status === 'incompatible'} onClick={() => goToStep(5)}>
              {equipmentReport?.status === 'incompatible' ? 'Corrige la incompatibilidad' : 'Continuar a tu casa'}
            </Button>
          </div></div>
        </>
      )}

      {step === 5 && (
        <>
          <ScreenHeading label="Comprobación de oferta · 5/5" icon="house" title="¿Qué equipos tienes en casa?">
            Partimos de los equipos de tu vivienda o, si aún no la has configurado, de la selección inicial. Añade los demás equipos que quieras incluir en la comprobación y ajusta sus cantidades.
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
              <p className="field__hint">Partimos de los equipos de esta vivienda para comprobar la oferta. Tu vivienda guardada no se modifica.</p>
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
            onBack={() => goToStep(4)}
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