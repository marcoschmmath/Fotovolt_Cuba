import { useState } from 'react';
import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { useApp } from '../app/AppContext';
import { applianceVoltageRequirements, checkInverterCompatibility } from '../domain/calculator/inverter';
import { electricalDemand, householdEnergySummary } from '../domain/calculator/loads';
import { hasUnservedEnergy, evaluateSystem } from '../domain/simulator/scenarioGrid';
import { createRecommendationSequence, type Recommendation } from '../domain/recommender/recommend';
import { groupRecommendations, groupTitle, kitKey } from '../domain/recommender/groups';
import { TIER_IDS } from '../domain/household/tiers';
import { uid } from '../domain/persistence/storage';
import { Button, Note, fmt, fmtKwh, fmtW } from '../ui/components';
import { ScreenHeading } from '../ui/ScreenHeading';
import { StepAppliances } from './wizard/StepAppliances';
import { KitCard } from './recommendations/KitCard';
import type { HouseholdProfile } from '../domain/household/types';
import type { Kit } from '../domain/recommender/meets';
import { PUBLIC_INSTALLER_CONTACT, phoneConfigured, telHref, whatsappHref } from '../domain/config/installerContact';
import './kit-check.css';
import './recommendations/kits.css';

type CheckState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'passed'; dailyKwh: number; peakW: number; blackoutPassed: boolean; blackoutRequired: boolean }
  | { kind: 'searching'; reason: string }
  | { kind: 'failed'; reason: string; recommendations: Recommendation[] }
  | { kind: 'error'; message: string };

function SelectedKit({ kit }: { kit: Kit }) {
  return (
    <section className="kit-check-selected" aria-label="Kit que quieres comprobar">
      <div className="kit-check-selected__head">
        <span className="eyebrow">Kit seleccionado</span>
        <strong>{kit.batteryCount * kit.battery.nominalKwh} kWh de batería</strong>
      </div>
      <p>{kit.inverter.brand} {kit.inverter.model} · inversor {fmtW(kit.inverter.ratedW)}</p>
      <p>{kit.batteryCount} × {kit.battery.brand} {kit.battery.model}</p>
      <p>{kit.panelCount} × {kit.panel.brand} {kit.panel.model} · {fmt(kit.panelCount * kit.panel.powerW / 1000, 2)} kWp</p>
    </section>
  );
}

function KitCheckScreen({ navigate, installationId }: { navigate: (path: string) => void; installationId?: string }) {
  const { state, patch } = useApp();
  const system = state.installations.find((item) => item.id === installationId) ?? null;
  const household = system
    ? state.households.find((item) => item.id === system.householdProfileId) ?? null
    : null;
  const panel = system ? state.panels.find((item) => item.id === system.panelId) ?? null : null;
  const battery = system ? state.batteries.find((item) => item.id === system.batteryId) ?? null : null;
  const inverter = system ? state.inverters.find((item) => item.id === system.inverterId) ?? null : null;
  const [appliances, setAppliances] = useState(() => household?.appliances ?? []);
  const [check, setCheck] = useState<CheckState>({ kind: 'idle' });
  const contact = PUBLIC_INSTALLER_CONTACT;

  if (!system || !household || !panel || !battery || !inverter) {
    return (
      <div className="stack wizard-page">
        <Note level="warning" title="No encontramos el kit o la vivienda">
          Vuelve a las recomendaciones y selecciona un kit para continuar.
        </Note>
        <Button full onClick={() => navigate('/necesidades')}>Buscar un kit</Button>
      </div>
    );
  }

  const selectedKit: Kit = { panel, panelCount: system.panelCount, battery, batteryCount: system.batteryCount, inverter };

  function saveHouseholdAndSystem(fullHousehold: HouseholdProfile) {
    const fullSystem = { ...system!, updatedAt: new Date().toISOString() };
    patch((current) => ({
      households: current.households.map((item) => item.id === fullHousehold.id ? fullHousehold : item),
      installations: current.installations.map((item) => item.id === fullSystem.id ? fullSystem : item),
      activeHouseholdId: fullHousehold.id,
      activeInstallationId: fullSystem.id,
    }));
    return fullSystem;
  }

  function checkSelectedKit() {
    if (check.kind === 'checking' || check.kind === 'searching') return;
    const fullHousehold: HouseholdProfile = {
      ...household!,
      appliances,
      updatedAt: new Date().toISOString(),
    };
    const fullSystem = saveHouseholdAndSystem(fullHousehold);
    setCheck({ kind: 'checking' });

    // Permitimos que React pinte el estado antes de ejecutar la evaluación.
    // Los errores del motor se muestran aquí: un fallo nunca debe parecer que
    // el botón no respondió.
    window.setTimeout(() => {
      try {
        const evaluation = evaluateSystem({
          household: fullHousehold,
          system: fullSystem,
          panel: panel!,
          battery: battery!,
          inverter: inverter!,
        });
        const outcome = evaluation.behaviors.usual;
        const technical = checkInverterCompatibility({
          inverter: inverter!,
          battery: battery!,
          panel: panel!,
          panelCount: fullSystem.panelCount,
          batteryCount: fullSystem.batteryCount,
          ...electricalDemand(fullHousehold, fullSystem.params),
          ...applianceVoltageRequirements(fullHousehold.appliances),
          params: fullSystem.params,
        });

        const returnScenariosPass =
          outcome.balanceValid &&
          !hasUnservedEnergy(outcome.unservedKwhWorst) &&
          outcome.cookingMealsUnmetWorst === 0 &&
          outcome.energySustainable;
        const blackoutPass =
          outcome.blackout.balanceValid &&
          !hasUnservedEnergy(outcome.blackout.unservedKwh) &&
          outcome.blackout.cookingMealsUnmet === 0;
        // Los niveles esencial y normal se diseñan para ventanas diarias de
        // red. Sólo «Todo, aun sin corriente» exige además un apagón de 24 h.
        const blackoutRequired = fullSystem.recommendationTier === 'blackout';
        const needsAlternative =
          !returnScenariosPass ||
          (blackoutRequired && !blackoutPass) ||
          technical.status === 'incompatible';
        const energy = householdEnergySummary(fullHousehold, fullSystem.params);
        const demand = electricalDemand(fullHousehold, fullSystem.params);

        if (!needsAlternative) {
          setCheck({
            kind: 'passed',
            dailyKwh: energy.dailyKwh,
            peakW: demand.peakW,
            blackoutPassed: blackoutPass,
            blackoutRequired,
          });
          return;
        }

        const reasons = [
          !returnScenariosPass ? 'La energía o la potencia del kit no cubre todos los horarios de retorno de la corriente.' : '',
          blackoutRequired && !blackoutPass ? 'El kit no cubre todas las cargas estimadas durante 24 horas sin red.' : '',
          technical.status === 'incompatible' ? 'Hay una restricción eléctrica que necesita otra configuración.' : '',
        ].filter(Boolean);
        setCheck({ kind: 'searching', reason: reasons.join(' ') });

        const sequence = createRecommendationSequence(
          fullHousehold,
          { panels: state.panels, batteries: state.batteries, inverters: state.inverters },
          fullSystem.params,
          selectedKit,
        );
        const recommendations: Recommendation[] = [];
        const next = () => {
          window.setTimeout(() => {
            try {
              const result = sequence.next();
              if (result) recommendations.push(result);
              if (recommendations.length < TIER_IDS.length) {
                next();
                return;
              }
              setCheck({ kind: 'failed', reason: reasons.join(' '), recommendations });
            } catch (error) {
              setCheck({
                kind: 'error',
                message: error instanceof Error ? error.message : 'Ocurrió un error al buscar una configuración alternativa.',
              });
            }
          }, 30);
        };
        next();
      } catch (error) {
        setCheck({
          kind: 'error',
          message: error instanceof Error ? error.message : 'Ocurrió un error al evaluar este kit. Revisa los equipos y vuelve a intentarlo.',
        });
      }
    }, 30);
  }

  function chooseAlternative(recommendation: Recommendation) {
    if (!recommendation.kit) return;
    const kit = recommendation.kit;
    const id = uid('inst');
    const now = new Date().toISOString();
    patch((current) => ({
      installations: [
        ...current.installations,
        {
          id,
          householdProfileId: household!.id,
          name: 'Kit ajustado a mi casa',
          panelId: kit.panel.id,
          panelCount: kit.panelCount,
          batteryId: kit.battery.id,
          batteryCount: kit.batteryCount,
          inverterId: kit.inverter.id,
          installationType: 'hybrid' as const,
          params: system!.params,
          origin: 'user' as const,
          recommendationTier: recommendation.tier,
          createdAt: now,
          updatedAt: now,
        },
      ],
      activeHouseholdId: household!.id,
      activeInstallationId: id,
    }));
    navigate(`/comprobar?id=${id}&hogar=${household!.id}&desde=${encodeURIComponent(`/recomendar?hogar=${household!.id}`)}`);
  }

  const contactActions = phoneConfigured(contact.phone) ? (
    <div className="kit-check-contact__actions">
      <a className="btn btn--primary" href={whatsappHref(contact.phone)} target="_blank" rel="noreferrer">Contactar por WhatsApp</a>
      <a className="btn btn--outline" href={telHref(contact.phone)}>Llamar al instalador</a>
    </div>
  ) : (
    <Button full onClick={() => navigate('/contacto')}>Contactar al instalador</Button>
  );

  return (
    <div className="stack wizard-page kit-check">
      <ScreenHeading label="05 / Comprobar kit" icon="check-circle" title="¿Este kit se adapta a tu casa?">
        Añade los equipos que tienes. Usaremos consumos medios y tensiones asumidas para una primera comprobación.
      </ScreenHeading>

      <SelectedKit kit={selectedKit} />

      <StepAppliances
        household={household}
        appliances={appliances}
        params={system.params}
        simpleMode
        startOpen
        onChange={(change) => {
          setAppliances((current) => typeof change === 'function' ? change(current) : change);
          setCheck({ kind: 'idle' });
        }}
        nextDisabled={check.kind === 'checking' || check.kind === 'searching'}
        onNext={checkSelectedKit}
      />

      {check.kind === 'checking' && (
        <div className="kit-check-status" role="status">
          <strong>Comprobando tu kit…</strong>
          <span>Estamos evaluando el consumo estimado de los equipos seleccionados.</span>
        </div>
      )}

      {check.kind === 'passed' && (
        <section className="kit-check-result kit-check-result--passed" aria-live="polite">
          <span className="kit-check-result__icon">✓</span>
          <h2>Este kit parece cubrir tus necesidades</h2>
          <p>Consumo estimado: <strong>{fmtKwh(check.dailyKwh)} al día</strong>. Potencia simultánea estimada: <strong>{fmtW(check.peakW)}</strong>.</p>
          <p>Con las potencias medias y los consumos aproximados de los equipos seleccionados, este kit cubre el perfil y los escenarios de red exigidos por su nivel. Contacta al instalador para confirmar las potencias de placa, los arranques y las conexiones antes de instalar.</p>
          {!check.blackoutRequired && (
            <Note level="info">
              La autonomía de 24 horas sin red es una prueba adicional, no un requisito de este nivel. {check.blackoutPassed ? 'Este kit también supera esa prueba.' : 'Este kit no supera esa prueba de autonomía completa; no invalida su resultado para el nivel seleccionado.'}
            </Note>
          )}
          <Note level="info">
            Esta orientación no es una certificación de compatibilidad eléctrica. El instalador debe revisar la instalación y los datos reales antes de confirmar el kit.
          </Note>
          <div className="kit-check-contact">
            <strong>{contact.businessName}</strong>
            {contactActions}
          </div>
        </section>
      )}

      {check.kind === 'searching' && (
        <div className="kit-check-status" role="status">
          <strong>Este kit necesita una solución mayor.</strong>
          <span>{check.reason} Buscando alternativas con los datos completos de tu casa…</span>
        </div>
      )}

      {check.kind === 'error' && (
        <section className="kit-check-result" aria-live="assertive">
          <h2>No se pudo completar la comprobación</h2>
          <p>{check.message}</p>
          <Button variant="outline" onClick={() => setCheck({ kind: 'idle' })}>Volver a intentarlo</Button>
        </section>
      )}

      {check.kind === 'failed' && (
        <section className="kit-check-result" aria-live="polite">
          <h2>Este kit no cubre todas tus necesidades estimadas</h2>
          <p>{check.reason}</p>
          {groupRecommendations(check.recommendations)
            .filter(({ result }) => result.kit && kitKey(result.kit) !== kitKey(selectedKit))
            .map(({ tiers, result }, index) => (
              <KitCard
                key={kitKey(result.kit!)}
                feature={index === 0}
                kit={result.kit!}
                title={groupTitle(tiers)}
                onSelect={() => chooseAlternative(result)}
              />
            ))}
          {!groupRecommendations(check.recommendations)
            .some(({ result }) => result.kit && kitKey(result.kit) !== kitKey(selectedKit)) && (
            <Note level="warning">
              {check.recommendations.find((result) => result.reason)?.reason ??
                'No encontramos en el catálogo una configuración mayor que supere las comprobaciones actuales.'}
            </Note>
          )}
          <p className="field__hint">Los consumos son aproximados. El instalador debe confirmar las potencias, el voltaje y los arranques antes de cerrar la instalación.</p>
          <div className="kit-check-contact">
            <strong>{contact.businessName}</strong>
            {contactActions}
          </div>
        </section>
      )}
    </div>
  );
}


export function KitCheck(props: Parameters<typeof KitCheckScreen>[0]) {
  return <EquipmentBoundary><KitCheckScreen {...props} /></EquipmentBoundary>;
}
