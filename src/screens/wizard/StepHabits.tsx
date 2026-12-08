import { useMemo } from 'react';
import type { CookingActivity, CookingFuelKind, CookingSubstitution, HouseholdProfile } from '../../domain/household/types';
import { SUBSTITUTION_LABELS } from '../../domain/household/types';
import type { Appliance, DesignParams } from '../../domain/core/types';
import { nightEssentialKwh } from '../../domain/simulator/bridge';
import { formatHour } from '../../ui/charts';
import { Button, Chip, Note, NumberField, fmtKwh, fmtW } from '../../ui/components';
import { LearnLink } from '../../ui/LearnLink';
import { effectivePowerW } from '../../domain/calculator/energy';
import type { LearnTopicId } from '../../domain/learn/topics';
import { Icon } from '../../ui/icons';
import { hasCookingAppliances } from '../../domain/catalog/appliances';
import { resolveCookingEquipment } from '../../domain/calculator/consumption';
import { loadText } from '../../ui/applianceText';

/**
 * Paso 2 del hogar: cocina, comodidad nocturna y combustible alternativo.
 * Nada de esto depende de la instalación: son hábitos de la vivienda.
 */

const FUEL_OPTIONS: Array<{ value: CookingFuelKind | 'none'; label: string }> = [
  { value: 'gas', label: 'Gas' },
  { value: 'charcoal', label: 'Carbón' },
  { value: 'none', label: 'No tengo' },
];

const SUBSTITUTION_OPTIONS: Array<{ value: CookingSubstitution; label: string }> = [
  { value: 'electric-first', label: 'Eléctrico si se puede' },
  { value: 'fuel-first', label: 'Combustible si toca batería' },
  { value: 'never', label: 'Siempre eléctrico' },
];

/** Equipos que suelen ser esenciales de noche, para sugerirlos. */
const NIGHT_HINTS = ['fan', 'ac', 'fridge', 'light', 'router', 'freezer'];

export function StepHabits({
  household,
  params,
  onHousehold,
  onNext,
  onBack,
  onLearn,
}: {
  household: HouseholdProfile;
  params: DesignParams;
  onHousehold: (change: Partial<HouseholdProfile>) => void;
  onNext: () => void;
  onBack: () => void;
  /** Abre «Aprender» en un tema; quien lo pasa decide a dónde se vuelve. */
  onLearn?: (topic: LearnTopicId) => void;
}) {
  const nightKwh = useMemo(() => nightEssentialKwh(household, params), [household, params]);

  const appliances = household.appliances;
  const cooks = hasCookingAppliances(appliances);
  // En perfiles guardados antes de esta versión, 'gas' era un valor por
  // defecto y no prueba que la familia realmente disponga de él.
  const confirmedFuel = household.cooking.fuelKind !== null && household.cooking.fuelConfirmed;
  const toggleNight = (appliance: Appliance) => {
    const next = household.night.essentialIds.includes(appliance.id)
      ? household.night.essentialIds.filter((id) => id !== appliance.id)
      : [...household.night.essentialIds, appliance.id];
    onHousehold({ night: { essentialIds: next } });
  };

  const cookingAppliances = appliances.filter((appliance) => hasCookingAppliances([appliance]));

  const toggleCookingAppliance = (activity: CookingActivity, appliance: Appliance) => {
    const selected = activity.applianceIds.includes(appliance.id);
    const applianceIds = selected
      ? activity.applianceIds.filter((id) => id !== appliance.id)
      : [...activity.applianceIds, appliance.id];
    const nextActivities = household.activities.map((item) => (item.id === activity.id ? { ...item, applianceIds } : item));
    onHousehold({
      activities: nextActivities,
      appliances: appliances.map((item) => {
        const mealIds = nextActivities.filter((meal) => meal.applianceIds.includes(item.id)).map((meal) => meal.id);
        if (item.usage?.kind === 'per-use' && mealIds.length > 0) {
          return {
            ...item,
            usage: { ...item.usage, usesPerDay: mealIds.length },
            cookingMealIds: mealIds,
          };
        }
        return { ...item, cookingMealIds: mealIds };
      }),
    });
  };

  const patchActivity = (id: CookingActivity['id'], change: Partial<CookingActivity>) => {
    onHousehold({
      activities: household.activities.map((a) => (a.id === id ? { ...a, ...change } : a)),
    });
  };

  return (
    <div className="stack">
      <header className="screen-head">
        <h1>Tus costumbres</h1>
        <p>{cooks ? 'Dos preguntas que cambian mucho el tamaño de la batería.' : 'Una pregunta que cambia mucho el tamaño de la batería.'}</p>
      </header>

      <section className="block" aria-labelledby="de-noche">
        <h2 id="de-noche">¿Qué debe seguir encendido de noche?</h2>
        <p className="field__hint">La batería guarda energía para lo que marques.</p>
        {appliances.length === 0 && <Note level="info">Añade equipos en el paso anterior para poder marcarlos.</Note>}
        <div className="check-list">
          {appliances.map((appliance) => {
            const selected = household.night.essentialIds.includes(appliance.id);
            const suggested = NIGHT_HINTS.some((hint) => appliance.icon.includes(hint));
            return (
              <label key={appliance.id} className={`list-row list-row--selectable ${selected ? 'is-on' : ''}`}>
                <input type="checkbox" checked={selected} onChange={() => toggleNight(appliance)} />
                <span className="list-row__body">
                  <strong>{appliance.name}</strong>
                  <span className="field__hint">
                    {loadText(appliance, params)} · {fmtW(effectivePowerW(appliance, params) * appliance.quantity)}
                    {suggested ? ' · suele usarse de noche' : ''}
                  </span>
                </span>
                {appliance.priority === 'critical' && !selected && <span className="tag tag--warn">Imprescindible</span>}
              </label>
            );
          })}
        </div>
        {nightKwh > 0 ? (
          <p className="inline-result" aria-live="polite">Reserva para la noche: <strong>{fmtKwh(nightKwh)}</strong></p>
        ) : (
          <Note level="warning" title="Sin reserva nocturna">
            Si no marcas nada, la batería no guarda energía para la madrugada.
          </Note>
        )}
      </section>

      {!cooks && appliances.length > 0 && (
        <Note level="info" title="Sin equipos de cocina">
          No añadiste equipos de cocina (cocina eléctrica, microondas, arrocera…), así que no contamos comidas en el consumo y no hace falta preguntar por el combustible. Si cocinas con electricidad, vuelve a «Equipos» y añádelo.
        </Note>
      )}

      {cooks && (
        <>
        <section className="block" aria-labelledby="combustible">
          <h2 id="combustible">¿Tienes gas o carbón para cocinar?</h2>
          <p className="field__hint">Marca sólo lo que de verdad tienes. Sin combustible, las comidas se calculan siempre con electricidad.</p>
          {household.cooking.fuelKind !== null && !household.cooking.fuelConfirmed && (
            <Note level="warning" title="Confirma el combustible de esta vivienda">
              Una versión anterior de SolarAPP guardaba «Gas» por defecto. No lo contamos como disponible hasta que vuelvas a tocar la opción correspondiente y confirmes que realmente tienes ese combustible. Si no tienes gas ni carbón, selecciona «No tengo».
            </Note>
          )}
          <div className="chip-grid fuel-options">
            {FUEL_OPTIONS.map((option) => (
              <Chip
                key={option.value}
                active={option.value === 'none' ? household.cooking.fuelKind === null : household.cooking.fuelKind === option.value}
                onClick={() => onHousehold({
                  cooking: {
                    ...household.cooking,
                    fuelKind: option.value === 'none' ? null : option.value,
                    fuelConfirmed: true,
                  },
                  ...(option.value === 'none' ? { activities: household.activities.map((activity) => ({ ...activity, enabled: true })) } : {}),
                })}
              >
                {option.label}
              </Chip>
            ))}
          </div>
          <button
            type="button"
            className={`linkish fuel-other ${household.cooking.fuelKind === 'other' ? 'is-active' : ''}`}
            aria-pressed={household.cooking.fuelKind === 'other'}
            onClick={() => onHousehold({
              cooking: {
                ...household.cooking,
                fuelKind: household.cooking.fuelKind === 'other' ? null : 'other',
                fuelConfirmed: true,
              },
              ...(household.cooking.fuelKind === 'other' ? { activities: household.activities.map((activity) => ({ ...activity, enabled: true })) } : {}),
            })}
          >
            {household.cooking.fuelKind === 'other' ? 'Otro combustible seleccionado' : 'Tengo otro combustible'}
          </button>
          {confirmedFuel && (
            <>
              <fieldset className="field field--group">
                <legend className="field__label">Cuando la cocción eléctrica no se pueda cubrir con el sol o la red</legend>
                <div
                  className="choice-list"
                  role="radiogroup"
                  aria-label="Política de cocción cuando falta el sol o la red"
                >
                  {SUBSTITUTION_OPTIONS.map((option) => {
                    const selected = household.cooking.substitution === option.value;
                    return (
                      <label key={option.value} className={`choice ${selected ? 'is-on' : ''}`}>
                        <input
                          type="radio"
                          name="cooking-policy"
                          value={option.value}
                          checked={selected}
                          onChange={() => onHousehold({ cooking: { ...household.cooking, substitution: option.value } })}
                        />
                        <span className="choice__body">
                          <strong className="choice__title">{option.label}</strong>
                          <span className="choice__desc">{SUBSTITUTION_LABELS[option.value]}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </>
          )}
          <label className="flex-toggle">
            <span>
              <strong>Puedo adelantar la preparación</strong>
              <span className="field__hint">
                Aprovecha el sol o la red dentro de la ventana permitida. La hora de servir la comida no cambia.
              </span>
            </span>
            <input
              type="checkbox"
              checked={household.cooking.allowFlexibleTiming}
              onChange={(event) => onHousehold({ cooking: { ...household.cooking, allowFlexibleTiming: event.target.checked } })}
            />
          </label>
          {!confirmedFuel && (
            <Note level="warning" title="Sin combustible alternativo">
              Las comidas se mantienen como demanda eléctrica obligatoria. El simulador puede usar la batería hasta su límite físico, incluso por debajo de la reserva nocturna; si aun así faltan potencia o energía, registrará el déficit en lugar de eliminar la comida del cálculo.
            </Note>
          )}
        </section>

        <section className="block" aria-labelledby="comidas">
          <h2 id="comidas">Horarios de las comidas</h2>
          <p className="field__hint">Ya traen horarios habituales. Toca una para cambiarla.</p>
          <div className="check-list">
            {household.activities.map((activity) => {
              // Con equipos asociados, la potencia, la duración y la energía salen de ellos.
              const resolved = resolveCookingEquipment(activity, appliances, household.activities);
              return (
              <details key={activity.id} className="meal">
                <summary className="meal__summary">
                  <span className="icon-tile"><Icon name={activity.id === 'breakfast' ? 'sun' : activity.id === 'lunch' ? 'rice' : 'stove'} size={18} /></span>
                  <strong>{activity.label}</strong>
                  <span className="meal__time">{formatHour(activity.mealHour)}</span>
                  <span className="field__hint">
                    {activity.id === 'breakfast' ? 'Calentar agua, café, leche' : `Cocción (≈ ${Math.round(resolved.durationMinutes)} min)`}
                  </span>
                </summary>
                <div className="meal__body">
                  <label className="meal__toggle">
                    <input
                      type="checkbox"
                      checked={activity.enabled || !confirmedFuel}
                      disabled={!confirmedFuel}
                      onChange={(event) => patchActivity(activity.id, { enabled: event.target.checked })}
                      aria-label={`Simular ${activity.label}`}
                    />
                    <span>{!confirmedFuel ? 'Comida obligatoria: se modela con electricidad' : 'Incluir esta comida en la simulación'}</span>
                  </label>
                  {cookingAppliances.length > 0 && (
                    <fieldset className="field field--group" style={{ marginTop: '.7rem' }}>
                      <legend className="field__label">Equipos que usan esta comida</legend>
                      <div className="chip-grid">
                        {cookingAppliances.map((appliance) => (
                          <Chip
                            key={appliance.id}
                            active={activity.applianceIds.includes(appliance.id)}
                            onClick={() => toggleCookingAppliance(activity, appliance)}
                          >
                            {appliance.name}
                          </Chip>
                        ))}
                      </div>
                      {activity.applianceIds.length > 0 && (
                        <p className="field__hint">La potencia y energía de estos equipos sustituyen la estimación genérica para esta comida.</p>
                      )}
                      {appliances.some((item) => activity.applianceIds.includes(item.id) && item.usage?.kind === 'weekly-cycle') && (
                        <p className="field__hint">Un equipo de ciclos semanales reparte su consumo medio del día entre las comidas en que lo uses: no repite un ciclo completo en cada una.</p>
                      )}
                    </fieldset>
                  )}
                  <div className="field-grid">
                    <NumberField
                      label="Hora de servir"
                      value={activity.mealHour}
                      min={6}
                      max={22}
                      step={0.25}
                      unit="h"
                      onChange={(v) => patchActivity(activity.id, { mealHour: v })}
                    />
                    {activity.applianceIds.length === 0 && (
                      <>
                        <NumberField
                          label="Potencia de cocción"
                          value={activity.powerW}
                          min={100}
                          max={5000}
                          step={50}
                          unit="W"
                          hint="Estimación declarada: corrígela con la placa"
                          onChange={(v) => patchActivity(activity.id, { powerW: v })}
                        />
                        <NumberField
                          label="Duración"
                          value={activity.durationMinutes}
                          min={10}
                          max={240}
                          step={5}
                          unit="min"
                          onChange={(v) => patchActivity(activity.id, { durationMinutes: v })}
                        />
                      </>
                    )}
                  </div>
                  {activity.applianceIds.length > 0 && (
                    <p className="field__hint">
                      Con estos equipos: hasta {fmtW(resolved.powerW)} durante unos {Math.round(resolved.durationMinutes)} min ({fmtKwh(resolved.energyPerEventKwh)} por comida). Se calculan a partir de ellos; para cambiarlos, edita los equipos.
                    </p>
                  )}
                  <div className="field-grid">
                    <NumberField
                      label="Ventana: desde"
                      value={activity.windowStartHour}
                      min={0}
                      max={23.75}
                      step={0.25}
                      unit="h"
                      onChange={(v) => patchActivity(activity.id, { windowStartHour: v })}
                    />
                    <NumberField
                      label="Ventana: hasta"
                      value={activity.windowEndHour}
                      min={0.25}
                      max={24}
                      step={0.25}
                      unit="h"
                      onChange={(v) => patchActivity(activity.id, { windowEndHour: v })}
                    />
                  </div>
                  <div className="chip-grid">
                    <Chip
                      active={activity.essential}
                      onClick={() => patchActivity(activity.id, { essential: !activity.essential })}
                      icon="warning"
                    >
                      {activity.essential ? 'Imprescindible' : 'Marcar como imprescindible'}
                    </Chip>
                  </div>
                  {activity.applianceIds.length === 0 && (
                    <Note level="info">
                      Los {activity.powerW} W y {activity.durationMinutes} min son una estimación declarada. Añade el equipo de cocina en «Equipos» con su potencia real para afinar este cálculo.
                    </Note>
                  )}
                </div>
              </details>
              );
            })}
          </div>
          <details className="more-info">
            <summary>Supuestos de cálculo</summary>
            <p>Franja nocturna {params.nightStart}:00 a {params.nightEnd}:00 · paso de simulación {params.stepMinutes} min · EER de referencia {params.acEer}. La preparación puede adelantarse dentro de su ventana sin cambiar la hora de comer.</p>
          </details>
        </section>
        </>
      )}

      {onLearn && <LearnLink topic="uso" onOpen={onLearn} />}

      <div className="action-bar">
        <div className="action-bar__buttons">
          <Button variant="quiet" onClick={onBack}>Atrás</Button>
          <Button onClick={onNext} icon="chevron" trailing disabled={household.appliances.length === 0}>
            Revisar
          </Button>
        </div>
      </div>
    </div>
  );
}
