import { useEffect, useState } from 'react';
import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { useApp } from '../app/AppContext';
import type { Recommendation } from '../domain/recommender/recommend';
import { groupRecommendations, kitKey } from '../domain/recommender/groups';
import { uid } from '../domain/persistence/storage';
import type { Kit } from '../domain/recommender/meets';
import { equipmentIdsWithOffersInProvince, OFFERS } from '../domain/catalog/showcase';
import { kitPrices } from '../domain/recommender/kitPrice';
import type { Offer } from '../domain/catalog/offers';
import { ProvinceSelector } from '../ui/ProvinceSelector';
import type { CatalogInput } from '../domain/recommender/candidateGeneration';
import type { KitCheckWorkerRequest, KitCheckWorkerResponse } from '../domain/recommender/kitCheck.worker';
import { COMMERCIAL_KITS, type CommercialKit } from '../domain/catalog/commercialKits';
import { CommercialKitSummary } from './recommendations/CommercialKitSummary';
import { Button, Note, fmt, fmtKwh, fmtW } from '../ui/components';
import { Icon } from '../ui/icons';
import { InfoTip } from '../ui/InfoTip';
import { ScreenHeading } from '../ui/ScreenHeading';
import { KitCard } from './recommendations/KitCard';
import { PUBLIC_INSTALLER_CONTACT, phoneConfigured, telHref } from '../domain/config/installerContact';
import './kit-check.css';
import './recommendations/kits.css';

function SelectedKit({ kit, commercialOffer }: { kit: Kit; commercialOffer: CommercialKit | null }) {
  return (
    <section className="kit-check-selected" aria-label={commercialOffer ? 'Contenido del paquete comercial' : 'Equipos de tu kit'}>
      <CommercialKitSummary offer={commercialOffer} />
      <div className="kit-check-selected__head">
        <span className="eyebrow">Equipos de tu kit</span>
        <strong>{fmt(kit.batteryCount * kit.battery.nominalKwh, 2)} kWh de almacenamiento</strong>
      </div>
      <div className="kit-check-selected__items">
        {kit.powerStation ? (
          <article className="kit-check-equipment kit-check-equipment--battery">
            <div className="kit-check-equipment__top">
              <span className="kit-check-equipment__icon kit-check-equipment__icon--battery"><Icon name="layers" size={27} /></span>
              <span className="kit-check-equipment__category">Estación de energía</span>
              <span className="kit-check-equipment__quantity">1 unidad integrada</span>
            </div>
            <div className="kit-check-equipment__details">
              <strong>{kit.powerStation.brand} {kit.powerStation.model}</strong>
              <span className="kit-check-equipment__value">{fmt(kit.battery.nominalKwh, 2)} kWh · {fmtW(kit.inverter.ratedW)} AC</span>
              <span className="kit-check-equipment__caption">Batería, inversor y MPPT en un solo equipo</span>
            </div>
          </article>
        ) : (
          <>
            <article className="kit-check-equipment kit-check-equipment--inverter">
              <div className="kit-check-equipment__top">
                <span className="kit-check-equipment__icon"><Icon name="inverter" size={27} /></span>
                <span className="kit-check-equipment__category">Inversor</span>
                <span className="kit-check-equipment__quantity">1 unidad</span>
              </div>
              <div className="kit-check-equipment__details">
                <strong>{kit.inverter.brand} {kit.inverter.model}</strong>
                <span className="kit-check-equipment__value">{fmtW(kit.inverter.ratedW)}</span>
                <span className="kit-check-equipment__caption">Potencia nominal</span>
              </div>
            </article>
            <article className="kit-check-equipment kit-check-equipment--battery">
              <div className="kit-check-equipment__top">
                <span className="kit-check-equipment__icon kit-check-equipment__icon--battery"><Icon name="battery" size={27} /></span>
                <span className="kit-check-equipment__category">Batería</span>
                <span className="kit-check-equipment__quantity">{kit.batteryCount} {kit.batteryCount === 1 ? 'unidad' : 'unidades'}</span>
              </div>
              <div className="kit-check-equipment__details">
                <strong>{kit.battery.brand} {kit.battery.model}</strong>
                <span className="kit-check-equipment__value">{fmt(kit.batteryCount * kit.battery.nominalKwh, 2)} kWh</span>
                <span className="kit-check-equipment__caption">Almacenamiento total</span>
              </div>
            </article>
          </>
        )}
        <article className="kit-check-equipment kit-check-equipment--solar">
          <div className="kit-check-equipment__top">
            <span className="kit-check-equipment__icon kit-check-equipment__icon--solar"><Icon name="solar-panel" size={27} /></span>
            <span className="kit-check-equipment__category">Paneles solares</span>
            <span className="kit-check-equipment__quantity">{kit.panelCount} {kit.panelCount === 1 ? 'panel' : 'paneles'}</span>
          </div>
          <div className="kit-check-equipment__details">
            <strong>{kit.panel.brand} {kit.panel.model}</strong>
            <span className="kit-check-equipment__value">{fmt(kit.panelCount * kit.panel.powerW / 1000, 2)} kWp</span>
            <span className="kit-check-equipment__caption">{fmtW(kit.panel.powerW)} por panel</span>
          </div>
        </article>
      </div>
    </section>
  );
}
function KitPriceSummary({
  kit,
  province,
  offers,
  onProvinceChange,
}: {
  kit: Kit;
  province: ReturnType<typeof useApp>['state']['province'];
  offers: readonly Offer[];
  onProvinceChange: (province: ReturnType<typeof useApp>['state']['province']) => void;
}) {
  const prices = province
    ? kitPrices(kit, offers.filter((offer) => offer.provinces.includes(province)))
    : [];
  const labels = new Map<string, string>();
  labels.set(kit.panel.id, `Panel solar · ${kit.panel.brand} ${kit.panel.model}`);
  labels.set(
    kit.powerStation?.id ?? kit.battery.id,
    kit.powerStation
      ? `Estación integrada · ${kit.powerStation.brand} ${kit.powerStation.model}`
      : `Batería · ${kit.battery.brand} ${kit.battery.model}`,
  );
  if (!kit.powerStation) labels.set(kit.inverter.id, `Inversor · ${kit.inverter.brand} ${kit.inverter.model}`);
  return (
    <section className="kit-price-summary" aria-labelledby="kit-price-summary-title">
      <div className="kit-price-summary__head">
        <div>
          <span className="eyebrow">Precio de los equipos</span>
          <h2 id="kit-price-summary-title">¿Cuánto cuesta este kit?</h2>
        </div>
        <ProvinceSelector id="kit-result-province" value={province} onChange={onProvinceChange} label="Provincia" compact />
      </div>
      {prices.length > 0 ? (
        <div className="kit-price-summary__options">
          {prices.map((price) => (
            <article key={price.currency}>
              <span>Total estimado · {price.currency}</span>
              <strong>{price.amount.toLocaleString('es-CU', { maximumFractionDigits: 2 })} {price.currency}</strong>
              <ul>
                {price.components.map((component) => (
                  <li key={component.equipmentId}>
                    <span>{component.quantity} × {labels.get(component.equipmentId) ?? component.equipmentId}</span>
                    <small>{(component.quantity * component.unitPrice).toLocaleString('es-CU', { maximumFractionDigits: 2 })} {price.currency} · {component.seller}</small>
                  </li>
                ))}
              </ul>
              <small>El total combina la oferta registrada más económica de cada componente en esta moneda.</small>
            </article>
          ))}
        </div>
      ) : (
        <p className="field__hint">
          {province
            ? 'No hay precios publicados para todos los componentes en una misma moneda y provincia. El kit puede comprobarse igualmente; confirma los precios con cada vendedor.'
            : 'Selecciona una provincia para consultar las ofertas de esa zona. No mezclamos precios de provincias ni convertimos entre USD y CUP.'}
        </p>
      )}
      {prices.length > 0 && <p className="field__hint">Son precios orientativos de catálogo, no un presupuesto ni una confirmación de existencias. Confirma vigencia, vendedor y disponibilidad antes de comprar.</p>}
    </section>
  );
}

type ResultCheckState = { kind: 'checking' } | { kind: 'searching'; reason: string };

function KitCheckResultView({
  navigate,
  installationId,
  fromPath,
}: {
  navigate: (path: string) => void;
  installationId?: string;
  fromPath: string;
}) {
  const { state, kitCheckResult, patch, setKitCheckResult } = useApp();
  const system = state.installations.find((item) => item.id === installationId) ?? null;
  const commercialOffer = system?.commercialKitOfferId
    ? COMMERCIAL_KITS.find((offer) => offer.id === system.commercialKitOfferId) ?? null
    : null;
  const household = system
    ? state.households.find((item) => item.id === system.householdProfileId) ?? null
    : null;
  const panel = system ? state.panels.find((item) => item.id === system.panelId) ?? null : null;
  const powerStation = system?.powerStationId
    ? state.powerStations.find((item) => item.id === system.powerStationId) ?? null
    : null;
  const battery = powerStation?.battery ??
    (system ? state.batteries.find((item) => item.id === system.batteryId) ?? null : null);
  const inverter = powerStation?.inverter ??
    (system ? state.inverters.find((item) => item.id === system.inverterId) ?? null : null);

  const [checkState, setCheckState] = useState<ResultCheckState>({ kind: 'checking' });

  useEffect(() => {
    if (kitCheckResult || !system || !household || !panel || !battery || !inverter) return;

    setCheckState({ kind: 'checking' });
    const eligibleIds = state.province ? equipmentIdsWithOffersInProvince(state.province) : new Set<string>();
    const catalog: CatalogInput = {
      panels: state.panels.filter((item) => eligibleIds.has(item.id)),
      batteries: state.batteries.filter((item) => eligibleIds.has(item.id)),
      inverters: state.inverters.filter((item) => eligibleIds.has(item.id)),
      powerStations: state.powerStations.filter((item) => eligibleIds.has(item.id)),
    };
    const request: KitCheckWorkerRequest = {
      household,
      system,
      panel,
      battery,
      inverter,
      catalog,
      province: state.province,
    };

    let worker: Worker | null = null;
    const setError = (message: string) => setKitCheckResult({ kind: 'error', message });
    try {
      worker = new Worker(
        new URL('../domain/recommender/kitCheck.worker.ts', import.meta.url),
        { type: 'module' },
      );
      worker.onmessage = (event: MessageEvent<KitCheckWorkerResponse>) => {
        const message = event.data;
        if (message.type === 'searching') {
          setCheckState({ kind: 'searching', reason: message.reason });
          return;
        }
        worker?.terminate();
        if (message.type === 'passed') {
          setKitCheckResult({
            kind: 'passed',
            dailyKwh: message.dailyKwh,
            continuousW: message.continuousW,
            peakW: message.peakW,
            blackoutPassed: message.blackoutPassed,
            blackoutRequired: message.blackoutRequired,
          });
        } else if (message.type === 'failed') {
          setKitCheckResult({
            kind: 'failed',
            reason: message.reason,
            recommendations: message.recommendations,
          });
        } else {
          setError(message.message);
        }
      };
      worker.onerror = () => {
        worker?.terminate();
        setError('El proceso de comprobación se interrumpió. Vuelve a intentarlo.');
      };
      worker.postMessage(request);
    } catch (error) {
      worker?.terminate();
      setError(error instanceof Error ? error.message : 'Este navegador no pudo iniciar el proceso de comprobación.');
    }

    return () => worker?.terminate();
  }, [
    kitCheckResult,
    system,
    household,
    panel,
    battery,
    inverter,
    state.province,
    state.panels,
    state.batteries,
    state.inverters,
    state.powerStations,
    setKitCheckResult,
  ]);

  if (!system || !household || !panel || !battery || !inverter) {
    return (
      <div className="stack kit-check-result-screen">
        <Note level="warning" title="No encontramos el kit o la vivienda">
          Vuelve a las recomendaciones y selecciona un kit para consultar sus resultados.
        </Note>
        <Button full onClick={() => navigate('/necesidades')}>Buscar un kit</Button>
      </div>
    );
  }

  const kit: Kit = {
    panel,
    panelCount: system.panelCount,
    battery,
    batteryCount: system.batteryCount,
    inverter,
    ...(powerStation ? { powerStation } : {}),
  };

  if (!kitCheckResult) {
    return (
      <div className="stack kit-check-result-screen">
        <ScreenHeading label="RESULTADO DEL KIT" icon="check-circle" title="Preparando el resultado de tu kit" />
        <SelectedKit kit={kit} commercialOffer={commercialOffer} />
        <KitPriceSummary
          kit={kit}
          province={state.province}
          offers={[...OFFERS, ...state.offers]}
          onProvinceChange={(province) => patch({ province })}
        />
        <div className="kit-check-status" role="status" aria-live="polite">
          <strong>{checkState.kind === 'searching' ? 'Buscando una configuración que se ajuste mejor…' : 'Comprobando la compatibilidad de tu kit…'}</strong>
          <span>{checkState.kind === 'searching' ? checkState.reason : 'Estamos verificando los equipos seleccionados y el comportamiento del sistema.'}</span>
        </div>
      </div>
    );
  }
  const alternativeGroups = kitCheckResult.kind === 'failed'
    ? groupRecommendations(kitCheckResult.recommendations)
      .filter(({ result }) => result.kit && kitKey(result.kit) !== kitKey(kit))
    : [];
  const [featuredAlternative, ...otherAlternatives] = alternativeGroups;
  const contact = PUBLIC_INSTALLER_CONTACT;

  function chooseAlternative(recommendation: Recommendation) {
    if (!recommendation.kit) return;
    const alternative = recommendation.kit;
    const id = uid('inst');
    const now = new Date().toISOString();
    patch((current) => ({
      installations: [
        ...current.installations,
        {
          id,
          householdProfileId: household!.id,
          name: 'Kit ajustado a mi casa',
          panelId: alternative.panel.id,
          panelCount: alternative.panelCount,
          batteryId: alternative.battery.id,
          batteryCount: alternative.batteryCount,
          inverterId: alternative.inverter.id,
          ...(alternative.powerStation ? { powerStationId: alternative.powerStation.id } : {}),
          installationType: 'hybrid' as const,
          params: system!.params,
          origin: 'user' as const,
          requireBlackout: system!.requireBlackout === true,
          createdAt: now,
          updatedAt: now,
        },
      ],
      activeHouseholdId: household!.id,
      activeInstallationId: id,
    }));
    setKitCheckResult(null);
    navigate(`/resultado-kit?id=${id}&desde=${encodeURIComponent(fromPath)}`);
  }

  const contactActions = phoneConfigured(contact.phone) ? (
    <div className="kit-check-contact__actions">
      <button className="btn btn--primary" type="button" onClick={() => navigate(`/contacto?id=${encodeURIComponent(system.id)}`)}>
        <Icon name="whatsapp" size={18} /> Contactar por WhatsApp
      </button>
      <a className="btn btn--outline" href={telHref(contact.phone)}>
        <Icon name="phone" size={18} /> Llamar al instalador
      </a>
    </div>
  ) : (
    <Button full onClick={() => navigate('/contacto')}>Contactar al instalador</Button>
  );

  const title = kitCheckResult.kind === 'passed'
    ? kitCheckResult.blackoutRequired && kitCheckResult.blackoutPassed
      ? '¡Tu kit puede mantener tu casa con electricidad durante al menos 24 horas sin red!'
      : '¡Tu kit es compatible con los equipos seleccionados!'
    : kitCheckResult.kind === 'failed'
      ? 'Este kit necesita una configuración diferente'
      : 'No pudimos comprobar el kit';
  const description = kitCheckResult.kind === 'passed'
    ? kitCheckResult.blackoutRequired && kitCheckResult.blackoutPassed
      ? 'La simulación mantuvo todos los equipos seleccionados durante 24 horas continuas sin conexión a la red.'
      : 'La simulación superó las comprobaciones para los equipos y hábitos que confirmaste.'
    : kitCheckResult.kind === 'failed'
      ? 'La configuración seleccionada no cubre todos los equipos que marcaste.'
      : 'Se produjo un problema durante el cálculo.';

  return (
    <div className="stack kit-check-result-screen">
      <ScreenHeading
        label={kitCheckResult.kind === 'passed' ? 'TU KIT SOLAR' : kitCheckResult.kind === 'failed' ? 'AJUSTE RECOMENDADO' : 'ESTADO DEL KIT'}
        icon={kitCheckResult.kind === 'passed' ? 'check-circle' : 'warning'}
        title={title}
        infoLabel="Más información sobre este resultado"
        info={<p>{description}</p>}
      />

      <SelectedKit kit={kit} commercialOffer={commercialOffer} />
        <KitPriceSummary
          kit={kit}
          province={state.province}
          offers={[...OFFERS, ...state.offers]}
          onProvinceChange={(province) => patch({ province })}
        />

      {kitCheckResult.kind === 'passed' && (
        <section className="kit-check-result kit-check-result--passed" aria-live="polite">
          <div className="kit-check-result__summary">
            <span className="kit-check-result__icon" aria-hidden="true">✓</span>
            <div>
              <div className="kit-check-result__headline-row">
                <strong className="kit-check-result__headline">{kitCheckResult.blackoutRequired && kitCheckResult.blackoutPassed
                  ? '¡Tu casa puede tener electricidad durante al menos 24 horas sin red!'
                  : '¡Tu kit cubre el consumo estimado de tu hogar!'}</strong>
                <InfoTip label="Más información sobre este resultado" align="end">

                  <p>Es una estimación, no una certificación eléctrica. Antes de instalar, el instalador debe confirmar las potencias de placa, los arranques, las tensiones y las conexiones reales.</p>
                </InfoTip>
              </div>
              <div className="kit-check-result__metrics">
                <div><span>Consumo diario</span><strong>{fmtKwh(kitCheckResult.dailyKwh)}</strong></div>
                <div><span>Potencia simultánea</span><strong>{fmtW(kitCheckResult.continuousW)}</strong></div>
                <div><span>Pico de diseño con arranques</span><strong>{fmtW(kitCheckResult.peakW)}</strong></div>
              </div>
            </div>
          </div>
          <p className="kit-check-result__disclaimer">Estimación orientativa. El instalador debe verificar los datos y las conexiones reales antes de instalar.</p>
          <section className="kit-check-contact" aria-label="Contacto del instalador">
            <div className="kit-check-contact__intro">
              <span className="kit-check-contact__eyebrow">¿Listo para dar el siguiente paso?</span>
              <h2>Instalemos tu sistema solar</h2>
              <p>Te ayudamos a revisar los equipos y preparar la instalación para tu vivienda.</p>
            </div>
            <div className="kit-check-contact__identity">
              <img src={import.meta.env.BASE_URL + 'images/chavez-mark.webp'} width={256} height={112} alt={`Logo de ${contact.businessName}`} />
              <div className="kit-check-contact__brand-copy">
                <strong>{contact.businessName}</strong>
                <span>Instalación y asesoramiento fotovoltaico</span>
                <small>{contact.installerName} · {contact.zones}</small>
              </div>
            </div>
            {contactActions}
          </section>
        </section>
      )}

      {kitCheckResult.kind === 'failed' && (
        <>
          <section className="kit-check-result kit-check-result--failed" aria-live="polite">
            <strong>Necesita una configuración diferente</strong>
            <p>{kitCheckResult.reason}</p>
          </section>

          {featuredAlternative && featuredAlternative.result.kit && (
            <section className="kit-check-result-alternative" aria-labelledby="kit-check-alternative-title">
              <h2 id="kit-check-alternative-title">Una alternativa que puede ajustarse mejor</h2>
              <KitCard
                feature
                kit={featuredAlternative.result.kit}
                onSelect={() => chooseAlternative(featuredAlternative.result)}
              />
            </section>
          )}

          {otherAlternatives.length > 0 && (
            <details className="kit-check-result__more">
              <summary>Ver otras alternativas ({otherAlternatives.length})</summary>
              <ul className="rec-kit-list">
                {otherAlternatives.map(({ result }) => result.kit && (
                  <li key={kitKey(result.kit)}>
                    <KitCard
                      kit={result.kit}
                      onSelect={() => chooseAlternative(result)}
                    />
                  </li>
                ))}
              </ul>
            </details>
          )}

          {!featuredAlternative && (
            <Note level="warning">
              {kitCheckResult.recommendations.find((item) => item.reason)?.reason ??
                'No encontramos en el catálogo una configuración que supere las comprobaciones actuales.'}
            </Note>
          )}
        </>
      )}

      {kitCheckResult.kind === 'error' && (
        <section className="kit-check-result" aria-live="assertive">
          <p>{kitCheckResult.message}</p>
          <Button full onClick={() => setKitCheckResult(null)}>Volver a intentar</Button>
        </section>
      )}

      <section className="kit-check-result-navigation" aria-label="Qué quieres hacer ahora">
        <div className="kit-check-result-navigation__heading">
          <strong>Tu siguiente paso</strong>
          <span>Continúa explorando o ajusta tu selección.</span>
        </div>
        <Button full icon="grid" onClick={() => navigate(`/resultado?id=${system.id}`)}>
          Ver gráficas y detalles del sistema
        </Button>
        {kitCheckResult.kind !== 'error' && (
          <div className="kit-check-result-navigation__secondary">
            <Button full variant="outline" onClick={() => navigate(`/hogar?id=${household.id}&nuevo=kit${system.requireBlackout ? '&exigir24=1' : ''}`)}>Modificar equipos</Button>
            <Button full variant="quiet" onClick={() => navigate(fromPath)}>Volver a los kits</Button>
          </div>
        )}
      </section>
    </div>
  );
}

export function KitCheckResultScreen(props: Parameters<typeof KitCheckResultView>[0]) {
  return <EquipmentBoundary><KitCheckResultView {...props} /></EquipmentBoundary>;
}
