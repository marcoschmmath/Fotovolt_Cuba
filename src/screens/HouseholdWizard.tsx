import { ScreenHeading } from '../ui/ScreenHeading';
import { MAX_NAME_LENGTH } from '../domain/core/names';
import { KitPromo } from '../ui/KitPromo';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../app/AppContext';
import { DEFAULT_PARAMS } from '../domain/core/defaults';
import { createCustomKitInstallation, type CustomKitSelection } from '../domain/catalog/customKit';
import { createEssentialHouseholdProfile } from '../domain/household/quickProfiles';
import { householdEnergySummary } from '../domain/calculator/loads';
import { hasCookingAppliances } from '../domain/catalog/appliances';
import type { HouseholdProfile } from '../domain/household/types';
import { nightEssentialKwh } from '../domain/simulator/bridge';
import { uid } from '../domain/persistence/storage';
import { formatHour } from '../ui/charts';
import { Button, Field, Stepper, Toast, fmtKwh, fmtW, plural } from '../ui/components';
import { LearnLink } from '../ui/LearnLink';
import { loadText } from '../ui/applianceText';
import { learnPath, type LearnTopicId } from '../domain/learn/topics';
import { StepAppliances } from './wizard/StepAppliances';
import { StepHabits } from './wizard/StepHabits';
import './recommendations/kits.css';

const LABELS = ['Equipos', 'Costumbres', 'Revisar'];

/** Workflow A — vivienda independiente de cualquier instalación fotovoltaica. */
export function HouseholdWizard({
  navigate,
  householdId,
  initialStep,
  recommendAfterAppliances = false,
  initialRequireBlackout = false,
  customKitSelection,
}: {
  navigate: (path: string) => void;
  householdId?: string;
  initialStep?: number;
  recommendAfterAppliances?: boolean;
  initialRequireBlackout?: boolean;
  customKitSelection?: CustomKitSelection;
}) {
  const { state, patch, setKitCheckResult, setCustomKitSelection } = useApp();
  // Se fija al entrar: el autoguardado crea el registro y no debe convertir
  // una casa nueva en «edición» a mitad del recorrido.
  const [existing] = useState(() => (householdId ? state.households.find((h) => h.id === householdId) ?? null : null));
  const [draft, setDraft] = useState<HouseholdProfile>(
    () =>
      existing ?? createEssentialHouseholdProfile(),
  );
  const [step, setStep] = useState(() => Math.min(Math.max(initialStep ?? 1, 1), LABELS.length));
  const [saved, setSaved] = useState('');
  const [requireBlackout, setRequireBlackout] = useState(initialRequireBlackout);
  const params = useMemo(() => state.installations[0]?.params ?? { ...DEFAULT_PARAMS }, [state.installations]);
  const energy = useMemo(() => householdEnergySummary(draft, params), [draft, params]);
  const nightKwh = useMemo(() => nightEssentialKwh(draft, params), [draft, params]);

  function persist(source: HouseholdProfile) {
    const now = new Date().toISOString();
    const record: HouseholdProfile = {
      ...source,
      name: source.name.trim() || 'Mi vivienda',
      id: source.id || uid('hogar'),
      updatedAt: now,
      createdAt: source.createdAt ?? now,
    };
    patch((current) => {
      const exists = current.households.some((h) => h.id === record.id);
      return {
        households: exists ? current.households.map((h) => (h.id === record.id ? record : h)) : [...current.households, record],
        activeHouseholdId: record.id,
      };
    });
    return record;
  }

  // Cada cambio se guarda solo: salir a mitad del recorrido no pierde nada.
  // Una casa nueva que no se ha tocado no se crea.
  const untouched = useRef(draft);
  useEffect(() => {
    if (draft !== untouched.current) persist(draft);
    // `patch` cambia de identidad con cada estado: sólo interesa el borrador.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  /** Abre «Aprender» recordando esta casa y este paso, para volver justo aquí. */
  const learn = (topic: LearnTopicId) => navigate(learnPath(topic, `/hogar?id=${draft.id}&paso=${step}`));

  function goTo(next: number) {
    setStep(next);
    window.scrollTo?.({ top: 0 });
  }

  function finishRecommendationSetup() {
    const record = persist(draft);
    if (customKitSelection) {
      const system = createCustomKitInstallation(state, record.id, customKitSelection);
      if (!system) {
        setSaved('No pudimos preparar el kit con los modelos seleccionados. Vuelve al catálogo y revisa tu selección.');
        return;
      }
      patch((current) => ({
        installations: [...current.installations, system],
        activeHouseholdId: record.id,
        activeInstallationId: system.id,
      }));
      setKitCheckResult(null);
      setCustomKitSelection(null);
      navigate(`/resultado-kit?id=${encodeURIComponent(system.id)}&desde=${encodeURIComponent('/equipos')}`);
      return;
    }
    navigate(`/recomendar?hogar=${encodeURIComponent(record.id)}${requireBlackout ? '&exigir24=1' : ''}`);
  }

  const hasSystem = state.installations.some((i) => i.householdProfileId === draft.id);

  function finish() {
    const record = persist(draft);
    setSaved(hasSystem ? 'Casa actualizada.' : 'Casa guardada. Ahora elige tu sistema.');
    window.setTimeout(() => navigate(hasSystem ? '/' : `/instalacion?hogar=${record.id}`), 700);
  }

  return (
    <div className="stack wizard-page household-wizard">
      {!recommendAfterAppliances && <Stepper step={step} labels={LABELS} onStep={goTo} canGoTo={(target) => Boolean(existing) || target <= step} />}

      {step === 1 && (
        <>
        <StepAppliances
          household={draft}
          appliances={draft.appliances}
          params={params}
          onActivitiesChange={(activities) => setDraft((current) => ({ ...current, activities }))}
          onChange={(appliances) =>
            setDraft((current) => {
              // Resolver una actualización funcional una sola vez evita aplicar
              // dos veces el mismo cambio al depurar los esenciales nocturnos.
              const nextAppliances =
                typeof appliances === 'function'
                  ? (appliances as (items: HouseholdProfile['appliances']) => HouseholdProfile['appliances'])(current.appliances)
                  : appliances;
              return {
                ...current,
                appliances: nextAppliances,
                night: {
                  essentialIds: current.night.essentialIds.filter((id) => nextAppliances.some((item) => item.id === id)),
                },
              };
            })
          }
          startOpen={!existing}
          onNext={() => recommendAfterAppliances ? finishRecommendationSetup() : goTo(2)}
          nextLabel={recommendAfterAppliances ? (customKitSelection ? 'Comprobar mi kit' : 'Ver kits recomendados') : undefined}
          onLearn={learn}
          beforeAction={recommendAfterAppliances && !customKitSelection ? (
            <label className="rec-kit-blackout-option">
              <input type="checkbox" checked={requireBlackout} onChange={(event) => setRequireBlackout(event.currentTarget.checked)} />
              <span><strong>Exigir 24 horas continuas sin red</strong><small>La búsqueda solo mostrará kits que superen una simulación de 24 horas con todos los equipos seleccionados.</small></span>
            </label>
          ) : undefined}
        />
        </>
      )}

      {step === 2 && (
        <StepHabits
          household={draft}
          params={params}
          onHousehold={(change) => setDraft((current) => ({ ...current, ...change }))}
          onNext={() => goTo(3)}
          onBack={() => goTo(1)}
          onLearn={learn}
        />
      )}

      {step === 3 && (
        <div className="stack">
          <ScreenHeading label="01 / Mi casa · Revisión" icon="check" title="Revisa tu casa">
        Con estos datos se prueban todos los sistemas que quieras comparar.
      </ScreenHeading>

          <section className="block">
            <Field label="Nombre de la casa" htmlFor="household-name">
              <input
                id="household-name"
                maxLength={MAX_NAME_LENGTH}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="Ej.: Casa de Centro Habana"
              />
            </Field>
          </section>

          <dl className="figures">
            <div><dt>Consumo al día</dt><dd>{fmtKwh(energy.dailyKwh)}</dd></div>
            <div><dt>A la vez, como máximo</dt><dd>{fmtW(energy.peakSimultaneousW)}</dd></div>
            <div><dt>Reserva para la noche</dt><dd>{fmtKwh(nightKwh)}</dd></div>
          </dl>

          <section className="block">
            <div className="block__head">
              <h2>{draft.appliances.length} {plural(draft.appliances.length, 'equipo')}</h2>
              <button type="button" className="linkish" onClick={() => goTo(1)}>Cambiar equipos</button>
            </div>
            <ul className="plain-list">
              {draft.appliances.map((appliance) => (
                <li key={appliance.id}>
                  <span><strong>{appliance.name}</strong><small>{appliance.quantity} × {loadText(appliance, params)}</small></span>
                  {draft.night.essentialIds.includes(appliance.id) && <span className="tag">De noche</span>}
                </li>
              ))}
            </ul>
          </section>

          {hasCookingAppliances(draft.appliances) && (
            <section className="block">
              <div className="block__head">
                <h2>Cocina</h2>
                <button type="button" className="linkish" onClick={() => goTo(2)}>Cambiar costumbres</button>
              </div>
              <ul className="plain-list">
                {draft.activities.filter((activity) => activity.enabled).map((activity) => (
                  <li key={activity.id}>
                    <span><strong>{activity.label}</strong><small>Se sirve a las {formatHour(activity.mealHour)}</small></span>
                    <span className="tag">{fmtW(activity.powerW)}</span>
                  </li>
                ))}
              </ul>
              <p className="field__hint">
                Alternativa para cocinar sin electricidad: {draft.cooking.hasAlternativeFuel ? 'sí' : 'no'}. Puedes adelantar la cocción: {draft.cooking.allowFlexibleTiming ? 'sí' : 'no'}.
              </p>
            </section>
          )}

          <KitPromo disabled={draft.appliances.length === 0} onClick={() => navigate(`/recomendar?hogar=${draft.id}`)} />

          <LearnLink topic="basico" onOpen={learn} />

          <div className="action-bar">
            <div className="action-bar__buttons">
              <Button variant="quiet" onClick={() => goTo(2)}>Atrás</Button>
              <Button icon="check" onClick={finish} disabled={draft.appliances.length === 0}>
                {hasSystem ? 'Listo' : 'Elegir mi sistema'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <Toast message={saved} tone="info" />
    </div>
  );
}
