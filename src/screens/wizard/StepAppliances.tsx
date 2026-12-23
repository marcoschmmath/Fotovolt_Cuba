import { ScreenHeading } from '../../ui/ScreenHeading';
import { MAX_NAME_LENGTH } from '../../domain/core/names';
import { useState, type ReactNode } from 'react';
import { APPLIANCE_TEMPLATES, CLASS_CATEGORY, CLASS_LABELS, applianceClass, templateToAppliance, type ApplianceClass, type ApplianceTemplate } from '../../domain/catalog/appliances';
import { estimatedApplianceVoltage } from '../../domain/core/applianceVoltage';
import type { Appliance, DesignParams, Priority, Schedule } from '../../domain/core/types';
import { uid } from '../../domain/persistence/storage';
import { analyzeEnergy, effectivePowerW, peakDesignW } from '../../domain/calculator/energy';
import { electricalDemand, householdEnergySummary } from '../../domain/calculator/loads';
import type { HouseholdProfile } from '../../domain/household/types';
import { updateApplianceMealLinks } from '../../domain/household/cookingLinks';
import { startLabelInput, startPowerInput } from '../../domain/calculator/applianceInput';
import { PERIOD_LABELS, conservativeUsageDailyKwh, convertConsumption, wattsFromLabel } from '../../domain/calculator/consumption';
import type { ConsumptionPeriod } from '../../domain/core/types';
import type { LearnTopicId } from '../../domain/learn/topics';
import { Button, Chip, Field, NumberField, Note, QtyStepper, Segmented, fmt, fmtKwh, fmtW } from '../../ui/components';
import { LearnLink } from '../../ui/LearnLink';
import { loadText } from '../../ui/applianceText';
import { Icon, type IconName } from '../../ui/icons';

const PRIORITY_OPTIONS: Array<{ value: Priority; label: string }> = [
  { value: 'critical', label: 'Imprescindible' },
  { value: 'important', label: 'Importante' },
  { value: 'discretionary', label: 'Opcional' },
];

const SCHEDULE_OPTIONS: Array<{ value: Schedule; label: string }> = [
  { value: 'day', label: 'Día' },
  { value: 'night', label: 'Noche' },
  { value: 'both', label: 'Ambos' },
  { value: 'custom', label: 'Otro' },
];

/** Equipos que casi toda casa tiene; el resto aparece al pedirlo. */
const COMMON_NAMES = ['Nevera', 'Ventilador', 'Bombillas LED', 'Televisión', 'Carga de teléfonos móviles', 'Router', 'Aire acondicionado convencional', 'Arrocera familiar'];
const SHORT_NAMES: Record<string, string> = {
  'Carga de teléfonos móviles': 'Móviles',
  'Aire acondicionado convencional': 'Aire acondicionado',
  'Olla Reina / presión eléctrica': 'Olla Reina',
  'Calentador de agua eléctrico': 'Calentador de agua',
};

const PERIOD_OPTIONS: Array<{ value: ConsumptionPeriod; label: string }> = [
  { value: 'year', label: 'Por año' },
  { value: 'month', label: 'Por mes' },
  { value: 'day', label: 'Por día' },
];

/** Por encima de esta potencia deducida se avisa: casi siempre es un periodo o unas horas mal puestos. */
const HIGH_DERIVED_W = 5000;

function ApplianceEditor({ appliance, params, onChange, onRemove, onLearn }: { appliance: Appliance; params: DesignParams; onChange: (patch: Partial<Appliance>) => void; onRemove: () => void; onLearn?: (topic: LearnTopicId) => void }) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const label = appliance.consumption;
  const input = label
    ? wattsFromLabel(label, appliance.hoursPerDay, appliance.dutyCycle)
    : effectivePowerW(appliance, params);
  const dailyKwh = label ? convertConsumption(label.kwh, label.per, 'day') : 0;
  // Los usos de comidas toman el horario de la comida. Los adicionales
  // mantienen su propio horario, configurable aquí.
  const meals = appliance.cookingMealIds ?? [];
  const hasExtraUses = !label && appliance.usage?.kind === 'per-use' && appliance.usage.usesPerDay > meals.length;
  const startHourField = meals.length > 0 && !hasExtraUses ? (
    <p className="field__hint">La hora de uso la fijan las comidas a las que está asociado (en el paso «Costumbres»).</p>
  ) : (
    <NumberField label={meals.length > 0 ? "Hora de los usos adicionales" : "Hora de uso"} value={appliance.startHour} min={0} max={23.75} step={0.25} unit="h" hint="Cuándo empieza a usarse; con varios usos al día se reparten desde esta hora." onChange={(v) => onChange({ startHour: v })} />
  );
  const usage = appliance.usage;
  // Si el equipo se asocia a comidas, cada comida implica al menos un uso.
  // La cifra que mostramos debe coincidir con la que resolverá el simulador.
  const usageForDisplay = usage?.kind === 'per-use' && meals.length > 0
    ? { ...appliance, usage: { ...usage, usesPerDay: Math.max(usage.usesPerDay, meals.length) } }
    : appliance;
  return (
    <div className="editor">
      <div className="editor__body">
        <div className="editor__mode">
          <span className="field__label">¿Qué dato tienes del equipo?</span>
          <Segmented
            value={label ? 'label' : 'power'}
            options={[{ value: 'power', label: 'Potencia (W)' }, { value: 'label', label: 'Consumo (kWh)' }]}
            label="Dato del equipo"
            onChange={(mode) => {
              if (mode === (label ? 'label' : 'power')) return;
              onChange(mode === 'label' ? startLabelInput(appliance, params) : startPowerInput(appliance, params));
            }}
          />
          <p className="field__hint">
            {label
              ? 'Escribe el consumo tal como lo dice la etiqueta o la ficha: no hace falta convertir nada.'
              : 'Escribe la potencia de la placa. Si sólo tienes el consumo por año o por mes, cámbialo arriba.'}
          </p>
        </div>
        <div className="field-grid">
          {label ? (
            <NumberField label="Consumo de la etiqueta" value={label.kwh} min={0} step={1} unit="kWh" hint="De UN equipo; la cantidad los suma" onChange={(v) => onChange({ consumption: { kwh: v, per: label.per } })} />
          ) : (!appliance.usage || appliance.usage.kind === 'time-window') ? (
            <NumberField label={appliance.btuPerHour ? 'Potencia de placa' : 'Potencia'} value={appliance.powerW} min={0} step={10} unit="W" onChange={(v) => onChange({ powerW: v, powerIsEstimate: false })} />
          ) : null}
          {!appliance.usage && (
            <>
              <NumberField label="Horas al día" value={appliance.hoursPerDay} min={0} max={24} step={0.25} unit="h" onChange={(v) => onChange({ hoursPerDay: v })} />
              {appliance.schedule === 'custom' && (
                <NumberField label="Hora de inicio" value={appliance.startHour} min={0} max={23} step={0.5} unit="h" onChange={(v) => onChange({ startHour: v })} />
              )}
            </>
          )}
        </div>
        {label && (
          <>
            <div style={{ marginTop: '.8rem' }}>
              <span className="field__label">¿A qué periodo se refiere?</span>
              <Segmented value={label.per} options={PERIOD_OPTIONS} label="Periodo del consumo" onChange={(per) => onChange({ consumption: { kwh: label.kwh, per } })} />
            </div>
            <p className="editor__derived" aria-live="polite">
              <strong>
                Equivale a {fmt(dailyKwh, 2)} kWh al día · {fmt(convertConsumption(label.kwh, label.per, 'month'), 1)} kWh al mes · {fmt(convertConsumption(label.kwh, label.per, 'year'), 0)} kWh al año
              </strong>
              <small>{input > 0 ? `Potencia media equivalente: ${fmtW(input)}. No representa necesariamente la potencia instantánea real.` : 'Indica las horas de uso para estimar la energía; la potencia instantánea sigue desconocida.'}</small>
            </p>
            <div style={{ marginTop: '.8rem' }}>
              <NumberField
                label="Potencia instantánea conocida (opcional)"
                value={appliance.instantaneousPowerSource === 'known' ? appliance.powerW : 0}
                min={0}
                step={10}
                unit="W"
                hint="Si no la conoces, déjala en 0. La etiqueta no permite demostrarla."
                onChange={(v) => onChange({
                  powerW: v > 0 ? v : 0,
                  instantaneousPowerSource: v > 0 ? 'known' : 'unknown',
                })}
              />
            </div>
            {appliance.instantaneousPowerSource !== 'known' && (
              <Note level="warning" title="Compatibilidad del inversor incompleta">
                Falta la potencia instantánea real. La energía de la etiqueta se tendrá en cuenta, pero no se puede comprobar picos o arranque con esta potencia.
              </Note>
            )}
            {input > HIGH_DERIVED_W && (
              <Note level="warning" title="Potencia muy alta para un solo equipo">
                Con estas horas de uso saldrían {fmtW(input)}. Comprueba si el consumo es {PERIOD_LABELS[label.per]} o de otro periodo, y las horas al día.
              </Note>
            )}
          </>
        )}
        {usage && (
          <div style={{ marginTop: '.8rem' }}>
            {usage.kind === 'continuous' && (
              <>
                <NumberField label="Consumo diario estimado" value={usage.dailyKwh} min={0.01} step={0.1} unit="kWh" hint="El equipo trabaja en ciclos: no consume siempre a su potencia máxima." onChange={(v) => onChange({ usage: { kind: 'continuous', dailyKwh: v } })} />
                <NumberField label="Potencia de funcionamiento" value={appliance.powerW} min={1} step={10} unit="W" hint="Potencia del compresor mientras funciona; no confundirla con el promedio diario." onChange={(v) => onChange({ powerW: v, instantaneousPowerSource: 'known', dutyCycle: Math.min(1, Math.max(0, usage.dailyKwh * 1000 / (v * 24))) })} />
                <p className="field__hint">Conectado las 24 horas. Consumo conservador calculado: {fmtKwh(conservativeUsageDailyKwh(appliance))} al día.</p>
              </>
            )}
            {usage.kind === 'time-window' && (
              <>
                <div className="field-grid">
                  <NumberField label="Desde" value={usage.startHour} min={0} max={23.75} step={0.25} unit="h" onChange={(v) => onChange({ usage: { kind: 'time-window', startHour: v, endHour: usage.endHour } })} />
                  <NumberField label="Hasta" value={usage.endHour} min={0} max={24} step={0.25} unit="h" onChange={(v) => onChange({ usage: { kind: 'time-window', startHour: usage.startHour, endHour: v } })} />
                </div>
                <p className="field__hint">Consumo conservador calculado: {fmtKwh(conservativeUsageDailyKwh(appliance, input))} al día.</p>
              </>
            )}
            {usage.kind === 'per-use' && (
              <>
                <div className="field-grid">
                  <NumberField label="Utilizaciones al día" value={Math.max(usage.usesPerDay, meals.length)} min={Math.max(1, meals.length)} max={20} step={1} unit="vez" hint={meals.length > 0 ? `Cada comida asociada cuenta como un uso mínimo (${meals.length}). Los usos adicionales siguen el horario del equipo.` : undefined} onChange={(v) => onChange({ usage: { kind: 'per-use', usesPerDay: Math.max(meals.length, Math.round(v)), energyPerUseKwh: usage.energyPerUseKwh, durationMinutes: usage.durationMinutes, powerW: usage.powerW } })} />
                  <NumberField label="Energía por utilización" value={usage.energyPerUseKwh} min={0.01} step={0.01} unit="kWh" onChange={(v) => onChange({ usage: { kind: 'per-use', usesPerDay: usage.usesPerDay, energyPerUseKwh: v, durationMinutes: usage.durationMinutes, powerW: usage.powerW } })} />
                </div>
                <NumberField label="Potencia máxima" value={usage.powerW || appliance.powerW} min={1} step={10} unit="W" onChange={(v) => onChange({ powerW: v, usage: { kind: 'per-use', usesPerDay: usage.usesPerDay, energyPerUseKwh: usage.energyPerUseKwh, durationMinutes: usage.durationMinutes, powerW: v } })} />
                {startHourField}
                <p className="field__hint">Consumo conservador calculado: {fmtKwh(conservativeUsageDailyKwh(usageForDisplay))} al día. Potencia máxima: {fmtW(usage.powerW || appliance.powerW)}.</p>
              </>
            )}
            {usage.kind === 'weekly-cycle' && (
              <>
                <div className="field-grid">
                  <NumberField label="Ciclos por semana" value={usage.cyclesPerWeek} min={0.25} max={50} step={1} unit="vez" onChange={(v) => onChange({ usage: { kind: 'weekly-cycle', cyclesPerWeek: v, energyPerCycleKwh: usage.energyPerCycleKwh, durationMinutes: usage.durationMinutes, powerW: usage.powerW } })} />
                  <NumberField label="Energía por ciclo" value={usage.energyPerCycleKwh} min={0.01} step={0.01} unit="kWh" onChange={(v) => onChange({ usage: { kind: 'weekly-cycle', cyclesPerWeek: usage.cyclesPerWeek, energyPerCycleKwh: v, durationMinutes: usage.durationMinutes, powerW: usage.powerW } })} />
                </div>
                <NumberField label="Potencia máxima" value={usage.powerW || appliance.powerW} min={1} step={10} unit="W" onChange={(v) => onChange({ powerW: v, usage: { kind: 'weekly-cycle', cyclesPerWeek: usage.cyclesPerWeek, energyPerCycleKwh: usage.energyPerCycleKwh, durationMinutes: usage.durationMinutes, powerW: v } })} />
                {startHourField}
                <p className="field__hint">Promedio diario conservador: {fmtKwh(conservativeUsageDailyKwh(appliance))}. La potencia máxima sigue siendo {fmtW(usage.powerW || appliance.powerW)}.</p>
              </>
            )}
          </div>
        )}
        {onLearn && (
          <LearnLink
            topic="etiquetas"
            label={label ? '¿Cómo leo y convierto el consumo de la etiqueta?' : '¿Cómo encuentro o mido la potencia del equipo?'}
            onOpen={onLearn}
          />
        )}
        {appliance.custom && (
          <div style={{ marginTop: '.8rem' }}>
            <span className="field__label">¿Qué tipo de equipo es?</span>
            <Segmented value={applianceClass(appliance)} options={(Object.keys(CLASS_LABELS) as ApplianceClass[]).map((value) => ({ value, label: CLASS_LABELS[value] }))} label="Tipo de equipo" onChange={(v) => onChange({ category: CLASS_CATEGORY[v] })} />
            <p className="field__hint">Si es de cocina, te preguntaremos por las comidas y por una alternativa para cocinar sin electricidad.</p>
          </div>
        )}
        {/* Los modelos de uso fijan su propio horario (ventana, hora de uso o comida): la franja sólo vale para los demás. */}
        {!usage && (
          <div style={{ marginTop: '.8rem' }}>
            <span className="field__label">Cuándo lo usas</span>
            <Segmented value={appliance.schedule} options={SCHEDULE_OPTIONS} label="Franja de uso" onChange={(v) => onChange({ schedule: v })} />
          </div>
        )}
        <div style={{ marginTop: '.8rem' }}>
          <span className="field__label">Prioridad</span>
          <div className="chip-grid" style={{ marginTop: '.35rem' }}>
            {PRIORITY_OPTIONS.map((option) => (
              <Chip key={option.value} active={appliance.priority === option.value} onClick={() => onChange({ priority: option.value })}>{option.label}</Chip>
            ))}
          </div>
        </div>
        {appliance.btuPerHour && (
          <Note level="warning" title="Potencia estimada desde BTU/h">
            {appliance.btuPerHour.toLocaleString('es-CU')} BTU/h ÷ EER {appliance.eer ?? params.acEer} ≈ {Math.round(input)} W. Es una aproximación: corrígela con la potencia de la placa técnica.
            <div className="row" style={{ marginTop: '.5rem' }}>
              <NumberField label="BTU/h" value={appliance.btuPerHour} min={0} step={1000} onChange={(v) => onChange({ btuPerHour: v, powerIsEstimate: true })} />
            </div>
          </Note>
        )}
        <button type="button" className="linkish" onClick={() => setShowAdvanced(!showAdvanced)} aria-expanded={showAdvanced}>
          {showAdvanced ? 'Ocultar detalles técnicos' : 'Ver detalles técnicos'}
        </button>
        {showAdvanced && (
          <div style={{ marginTop: '.6rem' }}>
            <div className="field-grid">
              <NumberField label="Factor de arranque" value={appliance.surgeFactor} min={1} max={10} step={0.1} onChange={(v) => onChange({ surgeFactor: v })} hint="1 si no tiene motor" />
              <NumberField label="Ciclo de trabajo" value={appliance.dutyCycle} min={0} max={1} step={0.05} onChange={(v) => onChange({ dutyCycle: v })} hint="1 = siempre encendido" />
            </div>
            <div style={{ marginTop: '.6rem' }}>
              <span className="field__label">Comportamiento del consumo</span>
              <Segmented
                value={appliance.profile}
                options={[{ value: 'constant', label: 'Constante' }, { value: 'cyclic', label: 'Cíclico' }, { value: 'modulated', label: 'Variable' }]}
                label="Comportamiento del consumo"
                onChange={(v) => onChange({ profile: v })}
              />
            </div>
          </div>
        )}
        <button type="button" className="linkish linkish--danger" onClick={onRemove}>Quitar de mi casa</button>
      </div>
    </div>
  );
}

export function StepAppliances({
  appliances,
  params,
  onChange,
  onNext,
  startOpen,
  onLearn,
  household,
  onActivitiesChange,
  simpleMode = false,
  nextDisabled = false,
  hideHeading = false,
  onBack,
  nextLabel,
  beforeAction,
}: {
  appliances: Appliance[];
  params: DesignParams;
  onChange: (appliances: Appliance[] | ((current: Appliance[]) => Appliance[])) => void;
  onNext: () => void;
  /** Casa nueva: primero se eligen equipos; al editar, primero los que ya hay. */
  startOpen?: boolean;
  /** Selección breve posterior a elegir un kit: sólo equipos y cantidades. */
  simpleMode?: boolean;
  /** Evita envíos dobles mientras la pantalla padre calcula la comprobación. */
  nextDisabled?: boolean;
  /** Permite que la pantalla contenedora presente un único encabezado. */
  hideHeading?: boolean;
  /** Acción opcional para volver al paso anterior del flujo contenedor. */
  onBack?: () => void;
  /** Texto alternativo para el botón principal de este paso. */
  nextLabel?: string;
  /** Contenido opcional junto a la selección, antes de continuar. */
  beforeAction?: ReactNode;
  /** Abre «Aprender» en un tema; la pantalla que lo pasa decide a dónde se vuelve. */
  onLearn?: (topic: LearnTopicId) => void;
  household?: HouseholdProfile;
  /** Sincroniza las actividades cuando se agrega o quita un equipo de cocina predeterminado. */
  onActivitiesChange?: (activities: HouseholdProfile['activities']) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [showPicker, setShowPicker] = useState(() => !simpleMode || appliances.length === 0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [manual, setManual] = useState({ name: '', powerW: 600, hoursPerDay: 4, schedule: 'day' as Schedule, priority: 'important' as Priority, kind: 'other' as ApplianceClass });
  const common = COMMON_NAMES
    .map((name) => APPLIANCE_TEMPLATES.find((t) => t.name === name))
    .filter((t): t is ApplianceTemplate => Boolean(t));
  const templates = showAll ? [...common, ...APPLIANCE_TEMPLATES.filter((t) => !COMMON_NAMES.includes(t.name))] : common;

  // Delegamos la transformación funcional al padre para que React la aplique
  // sobre el estado más reciente, incluso ante varios cambios rápidos.
  const patch = (change: (current: Appliance[]) => Appliance[]) => onChange(change);

  const energy = household
    ? householdEnergySummary({ ...household, appliances }, params)
    : householdEnergySummary({ appliances, activities: [], cooking: { enabled: true, hasAlternativeFuel: false, substitution: 'electric-first', allowFlexibleTiming: true } }, params);
  const peak = household
    ? electricalDemand({ ...household, appliances }, params).peakW
    : peakDesignW(analyzeEnergy(appliances, params));

  function toggleTemplate(template: ApplianceTemplate) {
    const existing = appliances.find((a) => a.name === template.name && !a.custom);
    const isRiceCooker = template.name === 'Arrocera familiar';
    const applianceId = existing?.id ?? uid('app');
    const mealIds = ['lunch', 'dinner'] as const;
    const nextActivities = household && isRiceCooker
      ? updateApplianceMealLinks(household.activities, applianceId, mealIds, !existing)
      : undefined;
    const created = {
      ...templateToAppliance(template, applianceId),
      ...(isRiceCooker && !existing ? { cookingMealIds: [...mealIds] } : {}),
    };

    patch((current) => {
      const found = current.find((a) => a.name === template.name && !a.custom);
      if (found) return current.filter((a) => a.id !== found.id);
      return [...current, created];
    });
    if (nextActivities) onActivitiesChange?.(nextActivities);
    // Al desmarcar no debe quedar `expanded` apuntando a un equipo borrado.
    if (existing) setExpanded((current) => (current === existing.id ? null : current));
  }

  function update(id: string, value: Partial<Appliance>) {
    // Forma funcional: dos cambios rápidos (p. ej. cantidad y potencia) no se
    // pisan entre ellos por un `state` obsoleto del render.
    patch((current) => current.map((a) => (a.id === id ? { ...a, ...value } : a)));
  }

  function addManual() {
    if (!manual.name.trim() || manual.powerW <= 0) return;
    const created: Appliance = {
      id: uid('custom'),
      name: manual.name.trim(),
      category: CLASS_CATEGORY[manual.kind],
      icon: manual.kind === 'cooking' ? 'stove' : manual.kind === 'refrigeration' ? 'fridge' : 'plug',
      quantity: 1,
      voltage: estimatedApplianceVoltage({ name: manual.name.trim(), category: CLASS_CATEGORY[manual.kind] }),
      powerW: manual.powerW,
      hoursPerDay: manual.hoursPerDay,
      schedule: manual.schedule,
      startHour: 8,
      priority: manual.priority,
      surgeFactor: 1,
      dutyCycle: 1,
      profile: 'constant',
      custom: true,
    };
    patch((current) => [...current, created]);
    setExpanded(created.id);
    setAdding(false);
    setManual({ name: '', powerW: 600, hoursPerDay: 4, schedule: 'day', priority: 'important', kind: 'other' });
  }

  const picker = (
    <section className="block" aria-labelledby="anadir-equipos">
      <div className="household-equipment__picker-head">
        <h2 id="anadir-equipos">{simpleMode ? 'Añadir equipos' : 'Toca para añadir'}</h2>
        {simpleMode && (
          <button
            type="button"
            className="linkish"
            onClick={() => setShowPicker((visible) => !visible)}
            aria-expanded={showPicker}
          >
            {showPicker ? 'Cerrar' : 'Añadir o quitar'}
          </button>
        )}
      </div>
      {(!simpleMode || showPicker) && (
        <>
          <div className="pick-grid">
        {templates.map((template) => {
          const selected = appliances.some((a) => a.name === template.name && !a.custom);
          return (
            <button
              type="button"
              key={template.name}
              className={`pick ${selected ? 'is-selected' : ''}`}
              aria-pressed={selected}
              onClick={() => toggleTemplate(template)}
            >
              <Icon name={template.icon as IconName} size={24} />
              <span>{SHORT_NAMES[template.name] ?? template.name}</span>
              {selected && <i className="pick__check"><Icon name="check" size={12} /></i>}
            </button>
          );
        })}
      </div>
      <div className="link-row">
        <button
          type="button"
          className="more-btn"
          onClick={() => { setShowAll(!showAll); if (showAll) setAdding(false); }}
          aria-expanded={showAll}
        >
          {showAll ? 'Ver sólo los habituales' : 'Ver todos los equipos'}
          <Icon name="chevron" size={18} />
        </button>
        {showAll && !simpleMode && (
          <button type="button" className="linkish" onClick={() => setAdding(!adding)} aria-expanded={adding}>
            {adding ? 'Cerrar formulario' : 'Añadir otro que no aparece'}
          </button>
        )}
      </div>
      {adding && !simpleMode && (
        <div className="editor editor--manual">
          <Field label="Nombre del equipo" htmlFor="manual-name">
            <input id="manual-name" maxLength={MAX_NAME_LENGTH} value={manual.name} placeholder="Ej.: plancha, taladro, bomba…" onChange={(e) => setManual({ ...manual, name: e.target.value })} />
          </Field>
          <div className="field-grid">
            <NumberField label="Potencia" value={manual.powerW} min={1} step={10} unit="W" onChange={(v) => setManual({ ...manual, powerW: v })} />
            <NumberField label="Horas al día" value={manual.hoursPerDay} min={0} max={24} step={0.25} unit="h" onChange={(v) => setManual({ ...manual, hoursPerDay: v })} />
          </div>
          <span className="field__label">¿Qué tipo de equipo es?</span>
          <Segmented value={manual.kind} options={(Object.keys(CLASS_LABELS) as ApplianceClass[]).map((value) => ({ value, label: CLASS_LABELS[value] }))} label="Tipo de equipo" onChange={(v) => setManual({ ...manual, kind: v })} />
          <p className="field__hint">Si es de cocina, te preguntaremos por las comidas y por una alternativa para cocinar sin electricidad.</p>
          <span className="field__label">Cuándo lo usas</span>
          <Segmented value={manual.schedule} options={SCHEDULE_OPTIONS.slice(0, 3)} label="Franja de uso" onChange={(v) => setManual({ ...manual, schedule: v })} />
          <span className="field__label">Prioridad</span>
          <div className="chip-grid">
            {PRIORITY_OPTIONS.map((o) => <Chip key={o.value} active={manual.priority === o.value} onClick={() => setManual({ ...manual, priority: o.value })}>{o.label}</Chip>)}
          </div>
          <Button full icon="plus" onClick={addManual} disabled={!manual.name.trim()}>Añadir equipo</Button>
        </div>
      )}
        </>
      )}
    </section>
  );

  const mine = appliances.length > 0 && (
    <section className="block" aria-labelledby="en-casa">
      <h2 id="en-casa">En tu casa ({appliances.length})</h2>
      <ul className="gear-list">
        {appliances.map((appliance) => {
          const open = expanded === appliance.id;
          return (
            <li key={appliance.id} className={open ? 'is-open' : ''}>
              <div className="gear-row">
                {simpleMode ? (
                  <div className="gear-row__main">
                    <span className="gear-row__icon" aria-hidden="true"><Icon name={(appliance.icon || 'plug') as IconName} size={21} /></span>
                    <span className="gear-row__copy">
                      <strong>{appliance.name}</strong>
                      <small>{loadText(appliance, params)} · consumo aproximado</small>
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="gear-row__main"
                    onClick={() => setExpanded(open ? null : appliance.id)}
                    aria-expanded={open}
                  >
                    <span className="gear-row__icon" aria-hidden="true"><Icon name={(appliance.icon || 'plug') as IconName} size={21} /></span>
                    <span className="gear-row__copy">
                      <strong>{appliance.name}</strong>
                      <small>{loadText(appliance, params)}</small>
                      <span className="gear-row__edit">{open ? 'Cerrar' : 'Ajustar'}</span>
                    </span>
                  </button>
                )}
                <QtyStepper hideLabel label={`Cantidad de ${appliance.name}`} value={appliance.quantity} min={1} max={30} onChange={(v) => update(appliance.id, { quantity: v })} />
              </div>
              {open && !simpleMode && (
                <ApplianceEditor
                  appliance={appliance}
                  params={params}
                  onChange={(value) => update(appliance.id, value)}
                  onRemove={() => patch((current) => current.filter((a) => a.id !== appliance.id))}
                  onLearn={onLearn}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <>
      {!hideHeading && (
        <ScreenHeading
          label={simpleMode ? '05 / Comprobar kit' : '01 / Mi casa · Equipos'}
          icon="plug"
          title={simpleMode ? 'Ajusta los equipos de tu casa' : '¿Qué quieres mantener encendido?'}
        >
          {simpleMode
            ? 'Partimos de una estimación. Quita lo que no tienes y añade los equipos que sí utilizas.'
            : 'Los valores son los habituales. Si conoces los de tu equipo, ajústalos.'}
        </ScreenHeading>
      )}

      {!simpleMode && (
        <p className="field__hint">
          Empezamos con nevera, ventilador, bombillas LED, móviles y router seleccionados. Añade o quita cualquier equipo según lo que quieras respaldar; una selección más pequeña puede reducir el tamaño del sistema.
        </p>
      )}

      <div className="household-equipment">
        {simpleMode ? <>{mine}{picker}</> : startOpen ? <>{picker}{mine}</> : <>{mine}{picker}</>}
      </div>

      {simpleMode && (
        <Note level="info" title="Estimación inicial">
          Usamos consumos medios y asumimos 110 V en los equipos habituales y 220 V en los aires acondicionados. El instalador confirmará los datos reales antes de instalar.
        </Note>
      )}

      {!simpleMode && appliances.some((a) => a.powerIsEstimate) && (
        <Note level="warning" title="Hay potencias aproximadas">
          Algunos aires acondicionados se estimaron a partir de BTU/h. Si puedes, pon la potencia que dice la placa.
        </Note>
      )}

      {beforeAction}

      <div className="action-bar">
        <p className="action-bar__summary" aria-live="polite">
          <span><strong>{fmtKwh(energy.dailyKwh)}</strong> al día</span>
          <span><strong>{fmtW(energy.peakSimultaneousW)}</strong> a la vez</span>
          <span><strong>{fmtW(peak)}</strong> al arrancar</span>
        </p>
        <div className="action-bar__buttons">
          {onBack && <Button variant="quiet" onClick={onBack}>Atrás</Button>}
          <Button onClick={onNext} disabled={appliances.length === 0 || nextDisabled} icon="chevron" trailing>
            {appliances.length === 0 ? 'Añade un equipo' : nextLabel ?? (simpleMode ? 'Comprobar este kit' : 'Continuar')}
          </Button>
        </div>
      </div>
    </>
  );
}
