import { useState } from 'react';
import { APPLIANCE_TEMPLATES, CLASS_CATEGORY, CLASS_LABELS, applianceClass, templateToAppliance, type ApplianceClass, type ApplianceTemplate } from '../../domain/catalog/appliances';
import type { Appliance, DesignParams, Priority, Schedule } from '../../domain/core/types';
import { uid } from '../../domain/persistence/storage';
import { analyzeEnergy, effectivePowerW, labelDailyKwh, labelEnergyCompatibility, peakDesignW } from '../../domain/calculator/energy';
import { Button, Chip, Field, NumberField, Note, QtyStepper, Segmented, fmtKwh, fmtW } from '../../ui/components';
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
const COMMON_NAMES = ['Nevera', 'Ventilador', 'Bombillas LED', 'Televisión', 'Carga de teléfonos móviles', 'Router', 'Split inverter', 'Arrocera', 'Bomba de agua'];
const SHORT_NAMES: Record<string, string> = {
  'Carga de teléfonos móviles': 'Móviles',
  'Aire acondicionado convencional': 'Aire acondicionado',
  'Olla Reina / presión eléctrica': 'Olla Reina',
  'Calentador de agua eléctrico': 'Calentador de agua',
};

function ApplianceEditor({ appliance, params, onChange, onRemove, navigate }: { appliance: Appliance; params: DesignParams; onChange: (patch: Partial<Appliance>) => void; onRemove: () => void; navigate: (path: string) => void }) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const input = effectivePowerW(appliance, params);
  return (
    <div className="editor">
      <div className="editor__body">
        <div style={{ marginBottom: '.8rem' }}>
          <span className="field__label">Cómo introducir el consumo</span>
          <Segmented
            value={appliance.energyLabel ? 'label' : 'power'}
            options={[{ value: 'power', label: 'Potencia en W' }, { value: 'label', label: 'Etiqueta energética' }]}
            label="Modalidad de consumo"
            onChange={(value) => {
              if (value === 'label') {
                const period = appliance.energyLabel?.period ?? 'year';
                const valueKwh = appliance.energyLabel?.valueKwh ?? 365;
                onChange({
                  energyLabel: { valueKwh, period, dailyKwh: labelDailyKwh(valueKwh, period) },
                  instantPowerSource: appliance.instantPowerSource ?? 'unknown',
                });
              } else {
                onChange({ energyLabel: undefined, instantPowerSource: appliance.powerIsEstimate ? 'estimated' : 'known', powerIsEstimate: false });
              }
            }}
          />
          <button type="button" className="linkish" style={{ marginTop: '.55rem' }} onClick={() => {
            const volver = window.location.hash.replace(/^#/, '') || '/hogar';
            navigate(`/aprender?tema=potencia&volver=${encodeURIComponent(volver)}`);
          }}>¿Cómo encontrar o medir la potencia del equipo?</button>
        </div>
        {appliance.energyLabel ? (
          <div>
            <div className="field-grid">
              <NumberField
                label="Consumo en la etiqueta"
                value={appliance.energyLabel.valueKwh}
                min={0.1}
                step={1}
                unit="kWh"
                onChange={(v) => onChange({ energyLabel: { valueKwh: v, period: appliance.energyLabel!.period, dailyKwh: labelDailyKwh(v, appliance.energyLabel!.period) } })}
              />
              <Segmented
                value={appliance.energyLabel.period}
                options={[{ value: 'month', label: 'Por mes' }, { value: 'year', label: 'Por año' }]}
                label="Periodo del consumo"
                onChange={(period) => onChange({ energyLabel: { valueKwh: appliance.energyLabel!.valueKwh, period, dailyKwh: labelDailyKwh(appliance.energyLabel!.valueKwh, period) } })}
              />
            </div>
            <p className="field__hint">Promedio: {appliance.energyLabel.dailyKwh.toFixed(3)} kWh/día. Es acumulado, no una medición exacta de cada día.</p>
            <button type="button" className="linkish" onClick={() => {
              const volver = window.location.hash.replace(/^#/, '') || '/hogar';
              navigate(`/aprender?tema=etiquetas&volver=${encodeURIComponent(volver)}`);
            }}>¿Cómo leer la etiqueta energética?</button>
            <div style={{ marginTop: '.8rem' }}>
              <span className="field__label">Potencia instantánea conocida</span>
              <Segmented
                value={appliance.instantPowerSource ?? 'unknown'}
                options={[{ value: 'unknown', label: 'No la sé' }, { value: 'known', label: 'De la placa' }, { value: 'estimated', label: 'Estimada' }]}
                label="Fuente de la potencia instantánea"
                onChange={(source) => onChange({ instantPowerSource: source, powerW: source === 'unknown' ? 0 : appliance.powerW, powerIsEstimate: source === 'estimated' })}
              />
            </div>
            {(appliance.instantPowerSource === 'known' || appliance.instantPowerSource === 'estimated') && (
              <div style={{ marginTop: '.6rem' }}>
                <NumberField label={appliance.instantPowerSource === 'estimated' ? 'Potencia estimada' : 'Potencia de placa'} value={appliance.powerW} min={1} step={10} unit="W" onChange={(v) => onChange({ powerW: v, instantPowerSource: appliance.instantPowerSource, powerIsEstimate: appliance.instantPowerSource === 'estimated' })} />
              </div>
            )}
            {appliance.instantPowerSource === 'unknown' && (
              <Note level="warning" title="No se puede verificar el inversor completamente">
                Solo tenemos energía diaria. No se usará una potencia inventada para comprobar picos o arranque.
              </Note>
            )}
            {(() => {
              const compatibility = labelEnergyCompatibility(appliance);
              return compatibility.warning && !compatibility.compatible ? (
                <Note level="warning" title="La etiqueta y la potencia parecen incompatibles">
                  {compatibility.warning}
                </Note>
              ) : null;
            })()}
            <NumberField label="Horas al día" value={appliance.hoursPerDay} min={0} max={24} step={0.25} unit="h" onChange={(v) => onChange({ hoursPerDay: v })} />
          </div>
        ) : (
          <div className="field-grid">
            <NumberField label={appliance.btuPerHour ? 'Potencia de placa' : 'Potencia'} value={appliance.powerW} min={0} step={10} unit="W" onChange={(v) => onChange({ powerW: v, powerIsEstimate: false, instantPowerSource: 'known' })} />
            <NumberField label="Horas al día" value={appliance.hoursPerDay} min={0} max={24} step={0.25} unit="h" onChange={(v) => onChange({ hoursPerDay: v })} />
            {appliance.schedule === 'custom' && (
              <NumberField label="Hora de inicio" value={appliance.startHour} min={0} max={23} step={0.5} unit="h" onChange={(v) => onChange({ startHour: v })} />
            )}
          </div>
        )}
        {appliance.custom && (
          <div style={{ marginTop: '.8rem' }}>
            <span className="field__label">¿Qué tipo de equipo es?</span>
            <Segmented value={applianceClass(appliance)} options={(Object.keys(CLASS_LABELS) as ApplianceClass[]).map((value) => ({ value, label: CLASS_LABELS[value] }))} label="Tipo de equipo" onChange={(v) => onChange({ category: CLASS_CATEGORY[v] })} />
            <p className="field__hint">Si es de cocina, te preguntaremos por las comidas y el combustible.</p>
          </div>
        )}
        <div style={{ marginTop: '.8rem' }}>
          <span className="field__label">Cuándo lo usas</span>
          <Segmented value={appliance.schedule} options={SCHEDULE_OPTIONS} label="Franja de uso" onChange={(v) => onChange({ schedule: v })} />
        </div>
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
              <span className="field__label">Perfil de consumo</span>
              <Segmented
                value={appliance.profile}
                options={[{ value: 'constant', label: 'Constante' }, { value: 'cyclic', label: 'Cíclico' }, { value: 'modulated', label: 'Variable' }]}
                label="Perfil de consumo"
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
  navigate,
}: {
  appliances: Appliance[];
  params: DesignParams;
  onChange: (appliances: Appliance[] | ((current: Appliance[]) => Appliance[])) => void;
  onNext: () => void;
  /** Casa nueva: primero se eligen equipos; al editar, primero los que ya hay. */
  startOpen?: boolean;
  navigate: (path: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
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

  const energy = analyzeEnergy(appliances, params);
  const peak = peakDesignW(energy);

  function toggleTemplate(template: ApplianceTemplate) {
    const created = templateToAppliance(template, uid('app'));
    const existing = appliances.find((a) => a.name === template.name && !a.custom);
    patch((current) => {
      const found = current.find((a) => a.name === template.name && !a.custom);
      if (found) return current.filter((a) => a.id !== found.id);
      return [...current, created];
    });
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
      <h2 id="anadir-equipos">Toca para añadir</h2>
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
        {showAll && (
          <button type="button" className="linkish" onClick={() => setAdding(!adding)} aria-expanded={adding}>
            {adding ? 'Cerrar formulario' : 'Añadir otro que no aparece'}
          </button>
        )}
      </div>
      {adding && (
        <div className="editor editor--manual">
          <Field label="Nombre del equipo" htmlFor="manual-name">
            <input id="manual-name" value={manual.name} placeholder="Ej.: plancha, taladro, bomba…" onChange={(e) => setManual({ ...manual, name: e.target.value })} />
          </Field>
          <div className="field-grid">
            <NumberField label="Potencia" value={manual.powerW} min={1} step={10} unit="W" onChange={(v) => setManual({ ...manual, powerW: v })} />
            <NumberField label="Horas al día" value={manual.hoursPerDay} min={0} max={24} step={0.25} unit="h" onChange={(v) => setManual({ ...manual, hoursPerDay: v })} />
          </div>
          <span className="field__label">¿Qué tipo de equipo es?</span>
          <Segmented value={manual.kind} options={(Object.keys(CLASS_LABELS) as ApplianceClass[]).map((value) => ({ value, label: CLASS_LABELS[value] }))} label="Tipo de equipo" onChange={(v) => setManual({ ...manual, kind: v })} />
          <p className="field__hint">Si es de cocina, te preguntaremos por las comidas y el combustible.</p>
          <span className="field__label">Cuándo lo usas</span>
          <Segmented value={manual.schedule} options={SCHEDULE_OPTIONS.slice(0, 3)} label="Franja de uso" onChange={(v) => setManual({ ...manual, schedule: v })} />
          <span className="field__label">Prioridad</span>
          <div className="chip-grid">
            {PRIORITY_OPTIONS.map((o) => <Chip key={o.value} active={manual.priority === o.value} onClick={() => setManual({ ...manual, priority: o.value })}>{o.label}</Chip>)}
          </div>
          <Button full icon="plus" onClick={addManual} disabled={!manual.name.trim()}>Añadir equipo</Button>
        </div>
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
                <button
                  type="button"
                  className="gear-row__main"
                  onClick={() => setExpanded(open ? null : appliance.id)}
                  aria-expanded={open}
                >
                  <strong>{appliance.name}</strong>
                  <small>{appliance.energyLabel ? `${(appliance.energyLabel.dailyKwh * appliance.quantity).toFixed(3)} kWh/día · etiqueta` : `${fmtW(effectivePowerW(appliance, params))} · ${appliance.hoursPerDay} h al día`}</small>
                  <span className="gear-row__edit">{open ? 'Cerrar' : 'Ajustar'}</span>
                </button>
                <QtyStepper hideLabel label={`Cantidad de ${appliance.name}`} value={appliance.quantity} min={1} max={30} onChange={(v) => update(appliance.id, { quantity: v })} />
              </div>
              {open && (
                <ApplianceEditor
                  appliance={appliance}
                  params={params}
                  navigate={navigate}
                  onChange={(value) => update(appliance.id, value)}
                  onRemove={() => patch((current) => current.filter((a) => a.id !== appliance.id))}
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
      <header className="screen-head">
        <h1>¿Qué quieres mantener encendido?</h1>
        <p>Los valores son los habituales. Si conoces los de tu equipo, ajústalos.</p>
      </header>

      {startOpen ? <>{picker}{mine}</> : <>{mine}{picker}</>}

      {appliances.some((a) => a.powerIsEstimate) && (
        <Note level="warning" title="Hay potencias aproximadas">
          Algunos aires acondicionados se estimaron a partir de BTU/h. Si puedes, pon la potencia que dice la placa.
        </Note>
      )}

      <div className="action-bar">
        <p className="action-bar__summary" aria-live="polite">
          <span><strong>{fmtKwh(energy.dailyKwh)}</strong> al día</span>
          <span><strong>{fmtW(energy.peakSimultaneousW)}</strong> a la vez</span>
          <span><strong>{fmtW(peak)}</strong> al arrancar</span>
        </p>
        <div className="action-bar__buttons">
          <Button onClick={onNext} disabled={appliances.length === 0} icon="chevron" trailing>
            {appliances.length === 0 ? 'Añade un equipo' : 'Continuar'}
          </Button>
        </div>
      </div>
    </>
  );
}
