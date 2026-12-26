import { useEffect, useState } from 'react';
import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { useApp } from '../app/AppContext';
import type { Recommendation } from '../domain/recommender/recommend';
import { groupRecommendations, kitKey } from '../domain/recommender/groups';
import { uid } from '../domain/persistence/storage';
import type { Kit } from '../domain/recommender/meets';
import { equipmentIdsWithOffersInProvince, filterEquipmentByProvince, OFFERS } from '../domain/catalog/showcase';
import { kitPrices } from '../domain/recommender/kitPrice';
import { applianceVoltageRequirements, checkInverterCompatibility } from '../domain/calculator/inverter';
import { electricalDemand } from '../domain/calculator/loads';
import { compatibilityParameter, findElectricalAlternatives, type ElectricalAlternative } from '../domain/calculator/compatibilityAlternatives';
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
import { CatalogLink, equipmentPath } from './showcase/presentation';
import { PUBLIC_INSTALLER_CONTACT, phoneConfigured, telHref } from '../domain/config/installerContact';
import './kit-check.css';
import './recommendations/kits.css';

type KitEquipmentLink = {
  id: string;
  kind: 'inverter' | 'battery' | 'panel' | 'powerStation';
  brand: string;
  model: string;
  quantity: string;
  value: string;
  caption: string;
};

function SelectedKit({
  kit,
  commercialOffer,
  navigate,
  returnPath,
}: {
  kit: Kit;
  commercialOffer: CommercialKit | null;
  navigate: (path: string) => void;
  returnPath: string;
}) {
  const parts: KitEquipmentLink[] = kit.powerStation
    ? [
        {
          id: kit.powerStation.id,
          kind: 'powerStation',
          brand: kit.powerStation.brand,
          model: kit.powerStation.model,
          quantity: '1 unidad integrada',
          value: `${fmt(kit.battery.nominalKwh, 2)} kWh · ${fmtW(kit.inverter.ratedW)} AC`,
          caption: 'Batería, inversor y MPPT en un solo equipo',
        },
      ]
    : [
        {
          id: kit.inverter.id,
          kind: 'inverter',
          brand: kit.inverter.brand,
          model: kit.inverter.model,
          quantity: '1 unidad',
          value: fmtW(kit.inverter.ratedW),
          caption: 'Potencia nominal',
        },
        {
          id: kit.battery.id,
          kind: 'battery',
          brand: kit.battery.brand,
          model: kit.battery.model,
          quantity: `${kit.batteryCount} ${kit.batteryCount === 1 ? 'unidad' : 'unidades'}`,
          value: `${fmt(kit.batteryCount * kit.battery.nominalKwh, 2)} kWh`,
          caption: 'Almacenamiento total',
        },
      ];

  parts.push({
    id: kit.panel.id,
    kind: 'panel',
    brand: kit.panel.brand,
    model: kit.panel.model,
    quantity: `${kit.panelCount} ${kit.panelCount === 1 ? 'panel' : 'paneles'}`,
    value: `${fmt(kit.panelCount * kit.panel.powerW / 1000, 2)} kWp`,
    caption: `${fmtW(kit.panel.powerW)} por panel`,
  });

  return (
    <section className="kit-check-selected kit-check-selected--flat" aria-label={commercialOffer ? 'Contenido del paquete comercial' : 'Equipos de tu kit'}>
      <CommercialKitSummary offer={commercialOffer} />
      <div className="kit-check-selected__head">
        <span className="eyebrow">Equipos de tu kit</span>
        <strong>{fmt(kit.batteryCount * kit.battery.nominalKwh, 2)} kWh de almacenamiento</strong>
      </div>
      <div className="kit-check-selected__items">
        {parts.map((part) => {
          const category = part.kind === 'powerStation'
            ? 'Estación de energía'
            : part.kind === 'inverter' ? 'Inversor'
              : part.kind === 'battery' ? 'Batería' : 'Paneles solares';
          const icon = part.kind === 'powerStation'
            ? 'layers'
            : part.kind === 'inverter' ? 'inverter'
              : part.kind === 'battery' ? 'battery' : 'solar-panel';
          const tone = part.kind === 'powerStation' ? 'battery' : part.kind;

          return (
            <CatalogLink
              key={part.kind}
              to={equipmentPath(part.id, false, returnPath)}
              navigate={navigate}
              className={`kit-check-equipment kit-check-equipment--${tone} kit-check-equipment--link`}
              aria-label={`Ver ficha técnica de ${part.brand} ${part.model}`}
            >
              <span className={`kit-check-equipment__icon kit-check-equipment__icon--${tone}`}>
                <Icon name={icon} size={24} />
              </span>
              <span className="kit-check-equipment__details">
                <small>{category} · {part.quantity}</small>
                <strong>{part.brand} {part.model}</strong>
                <span className="kit-check-equipment__value">{part.value}</span>
                <span className="kit-check-equipment__caption">{part.caption}</span>
              </span>
              <span className="kit-check-equipment__open">
                Ficha técnica <Icon name="chevron" size={16} />
              </span>
            </CatalogLink>
          );
        })}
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
    <section className="kit-price-summary kit-price-summary--flat" aria-labelledby="kit-price-summary-title">
      <div className="kit-price-summary__head">
        <div>
          
          <h2 id="kit-price-summary-title">Precio del kit</h2>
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
      {prices.length > 0 && <p className="field__hint">Precio orientativo. Confírmalo con el vendedor.</p>}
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
      <div className="stack kit-check-result-screen kit-check-result-screen--flat">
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

  const resultReturnPath = `/resultado-kit?id=${encodeURIComponent(system.id)}`;

  // Igual que en /resultado, comprobar restricciones físicas antes de mostrar
  // el estado del kit. Esta verificación es local y no espera al worker.
  const technicalCheck = checkInverterCompatibility({
    inverter,
    battery,
    panel,
    panelCount: system.panelCount,
    batteryCount: system.batteryCount,
    ...electricalDemand(household, system.params),
    ...applianceVoltageRequirements(household.appliances),
    params: system.params,
  });
  const electricalErrors = technicalCheck.diagnostics.filter((diagnostic) => diagnostic.level === 'error');
  const isElectricalFailure = technicalCheck.status === 'incompatible';
  const provincialOffers = [...OFFERS, ...state.offers];
  // El generador prueba cambios de un componente cada vez y exige que la
  // combinación completa supere el mismo comprobador eléctrico.
  const electricalAlternatives: ElectricalAlternative[] = isElectricalFailure
    ? findElectricalAlternatives({
        household,
        system,
        panel,
        battery,
        inverter,
        panels: filterEquipmentByProvince(state.panels, state.province, provincialOffers),
        batteries: filterEquipmentByProvince(state.batteries, state.province, provincialOffers),
        inverters: filterEquipmentByProvince(state.inverters, state.province, provincialOffers),
        powerStations: filterEquipmentByProvince(state.powerStations, state.province, provincialOffers),
        params: system.params,
      })
    : [];

  if (!kitCheckResult && !isElectricalFailure) {
    return (
      <div className="stack kit-check-result-screen kit-check-result-screen--flat">
        <ScreenHeading label="RESULTADO DEL KIT" icon="check-circle" title="Preparando el resultado de tu kit" />


      <SelectedKit kit={kit} commercialOffer={commercialOffer} navigate={navigate} returnPath={resultReturnPath} />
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
  const alternativeGroups = kitCheckResult?.kind === 'failed'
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

// Capturar el ID ya validado fuera del callback de actualización.
  // TypeScript no conserva el narrowing de system dentro de closures.
  const activeSystemId = system.id;

  function applyElectricalAlternative(alternative: ElectricalAlternative) {
    const now = new Date().toISOString();
    patch((current) => ({
      installations: current.installations.map((installation) => installation.id === activeSystemId
        ? {
            ...installation,
            ...alternative.changes,
            commercialKitOfferId: undefined,
            updatedAt: now,
          }
        : installation),
    }));
    setKitCheckResult(null);
    navigate(`/resultado-kit?id=${encodeURIComponent(activeSystemId)}&desde=${encodeURIComponent(fromPath)}`);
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

  const title = kitCheckResult?.kind === 'passed'
    ? kitCheckResult.blackoutRequired && kitCheckResult.blackoutPassed
      ? '¡Tu kit cubre el consumo estimado y mantiene tu casa con electricidad durante al menos 24 horas sin red!'
      : '¡Tu kit es compatible y cubre el consumo estimado de tu hogar!'
    : kitCheckResult?.kind === 'failed'
      ? 'Este kit necesita una configuración diferente'
      : 'No pudimos comprobar el kit';
  const description = kitCheckResult?.kind === 'passed'
    ? kitCheckResult.blackoutRequired && kitCheckResult.blackoutPassed
      ? 'La simulación mantuvo todos los equipos seleccionados durante 24 horas continuas sin conexión a la red.'
      : 'La simulación superó las comprobaciones para los equipos y hábitos que confirmaste.'
    : kitCheckResult?.kind === 'failed'
      ? 'La configuración seleccionada no cubre todos los equipos que marcaste.'
      : 'Se produjo un problema durante el cálculo.';

  return (
    <div className="stack kit-check-result-screen kit-check-result-screen--flat">
      {kitCheckResult?.kind === 'passed' ? (
        <section className="kit-check-result kit-check-result--passed" aria-live="polite">
          <div className="kit-check-result__summary">
            <span className="kit-check-result__icon" aria-hidden="true">✓</span>
            <div>
              <div className="kit-check-result__headline-row">
                <div className="kit-check-result__heading">
                  <span className="kit-check-result__eyebrow">TU KIT SOLAR</span>
                  <h1 className="kit-check-result__headline">{title}</h1>
                </div>
                <InfoTip label="Más información sobre este resultado" align="end">
                  <p>{description}</p>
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
        </section>
      ) : isElectricalFailure ? null : (
        <ScreenHeading
          label={kitCheckResult?.kind === 'failed' ? 'AJUSTE RECOMENDADO' : 'ESTADO DEL KIT'}
          icon="warning"
          title={title}
          infoLabel="Más información sobre este resultado"
          info={<p>{description}</p>}
        />
      )}

      {isElectricalFailure && (
        <>
          <section className="result-blocked__hero" aria-labelledby="kit-check-blocked-title">
            <span className="eyebrow">COMPATIBILIDAD ELÉCTRICA</span>
            <h1 id="kit-check-blocked-title">Esta combinación de equipos no es compatible</h1>
            <p>Detuvimos la comprobación porque hay límites eléctricos que no se cumplen. Revisa los puntos indicados antes de evaluar la cobertura energética del kit.</p>
            <div className="result-blocked__kit">
              <strong>{system.panelCount} × {panel.brand} {panel.model}</strong>
              {powerStation
                ? <span>{powerStation.brand} {powerStation.model} · batería e inversor integrados</span>
                : <>
                    <span>{system.batteryCount} × {battery.brand} {battery.model}</span>
                    <span>{inverter.brand} {inverter.model}</span>
                  </>}
            </div>
          </section>

          <section className="result-blocked__issues" aria-labelledby="kit-check-blocked-issues">
            <div className="result-section-heading">
              <span className="eyebrow">QUÉ NO CUMPLE</span>
              <h2 id="kit-check-blocked-issues">{electricalErrors.length} {electricalErrors.length === 1 ? 'incompatibilidad' : 'incompatibilidades'} detectadas</h2>
            </div>
            {electricalErrors.map((diagnostic, index) => {
              const detail = compatibilityParameter(diagnostic.code);
              return (
                <article className="result-blocked__issue" key={`${diagnostic.code}-${index}`}>
                  <div className="result-blocked__issue-tags">
                    <span>{detail.equipment}</span>
                    <span>Parámetro: {detail.parameter}</span>
                  </div>
                  <p>{diagnostic.message}</p>
                </article>
              );
            })}
          </section>

          <section className="result-blocked__alternatives" aria-labelledby="kit-check-partial-repair">
            <div className="result-section-heading">
              <span className="eyebrow">RECOMENDADOR PARCIAL</span>
              <h2 id="kit-check-partial-repair">Cambios que corrigen la incompatibilidad</h2>
              <p>Probamos sustituciones de un solo equipo o ajustes en la cantidad de paneles, manteniendo el resto del kit. Cada opción que aparece supera la comprobación eléctrica completa. Después de aplicarla, volveremos a comprobar también el consumo y los escenarios de energía.</p>
            </div>
            {electricalAlternatives.length > 0 ? (
              <div className="result-blocked__options">
                {electricalAlternatives.map((alternative) => (
                  <article className="result-blocked__option" key={alternative.key}>
                    <div className="result-blocked__option-heading">
                      <strong>{alternative.title}</strong>
                      {alternative.provisional && <span className="result-blocked__provisional">Datos provisionales</span>}
                    </div>
                    <p>{alternative.detail}</p>
                    {alternative.provisional && (
                      <small>Esta opción supera la comprobación con los datos guardados, que son provisionales. Confirma el modelo exacto y su placa antes de comprar o instalar.</small>
                    )}
                    <Button full variant="outline" onClick={() => applyElectricalAlternative(alternative)}>
                      Aplicar cambio y volver a comprobar
                    </Button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="result-blocked__empty">
                <p>No encontramos en el catálogo de esta provincia una sustitución individual con datos suficientes que resuelva todos los límites eléctricos detectados.</p>
                <p>No mostramos como compatibles equipos que no hayan superado la comprobación ni combinaciones que requieran cambiar varias piezas a la vez.</p>
              </div>
            )}
          </section>
        </>
      )}

      <SelectedKit kit={kit} commercialOffer={commercialOffer} navigate={navigate} returnPath={resultReturnPath} />
        {!kitCheckResult && isElectricalFailure && checkState.kind === 'searching' && (
          <div className="kit-check-status" role="status" aria-live="polite">
            <strong>Buscando además una configuración completa…</strong>
            <span>{checkState.reason}</span>
          </div>
        )}
        <KitPriceSummary
          kit={kit}
          province={state.province}
          offers={[...OFFERS, ...state.offers]}
          onProvinceChange={(province) => patch({ province })}
        />

{kitCheckResult?.kind === 'passed' && (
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
      )}

      {kitCheckResult?.kind === 'failed' && !isElectricalFailure && (
        <>
          <section className="kit-check-result kit-check-result--failed" aria-live="polite">
            <strong>La simulación no cubre todos los equipos seleccionados</strong>
            <p>{kitCheckResult.reason}</p>
          </section>

          {featuredAlternative && featuredAlternative.result.kit && (
            <section className="kit-check-result-alternative" aria-labelledby="kit-check-alternative-title">
              <h2 id="kit-check-alternative-title">Una configuración completa que puede ajustarse mejor</h2>
              <KitCard
                feature
                kit={featuredAlternative.result.kit}
                onSelect={() => chooseAlternative(featuredAlternative.result)}
              />
            </section>
          )}

          {otherAlternatives.length > 0 && (
            <details className="kit-check-result__more">
              <summary>Ver otras configuraciones completas ({otherAlternatives.length})</summary>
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

      {kitCheckResult?.kind === 'failed' && isElectricalFailure && alternativeGroups.length > 0 && (
        <details className="kit-check-result__more">
          <summary>Ver kits completos alternativos ({alternativeGroups.length})</summary>
          <ul className="rec-kit-list">
            {alternativeGroups.map(({ result }) => result.kit && (
              <li key={kitKey(result.kit)}>
                <KitCard kit={result.kit} onSelect={() => chooseAlternative(result)} />
              </li>
            ))}
          </ul>
        </details>
      )}

      {kitCheckResult?.kind === 'error' && (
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
        <Button
          full
          icon={isElectricalFailure ? 'settings' : 'grid'}
          onClick={() => navigate(isElectricalFailure
            ? `/instalacion?id=${encodeURIComponent(system.id)}`
            : `/resultado?id=${system.id}`)}
        >
          {isElectricalFailure ? 'Cambiar equipos manualmente' : 'Ver gráficas y detalles del sistema'}
        </Button>
        {kitCheckResult?.kind !== 'error' && (
          <div className="kit-check-result-navigation__secondary">
            {!isElectricalFailure && (
              <Button full variant="outline" onClick={() => navigate(`/hogar?id=${household.id}&nuevo=kit${system.requireBlackout ? '&exigir24=1' : ''}`)}>Modificar equipos</Button>
            )}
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
