import { ScreenHeading } from '../ui/ScreenHeading';
import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../app/AppContext';
import type { RecommendationTierId } from '../domain/household/tiers';
import { kitKey, kitModelKey } from '../domain/recommender/groups';
import { createRecommendationSequence, recommendationKits, type Recommendation } from '../domain/recommender/recommend';
import { equipmentIdsWithOffersInProvince, equipmentIdsWithTestOffersInProvince, OFFERS } from '../domain/catalog/showcase';
import type { RecommendationWorkerRequest, RecommendationWorkerResponse } from '../domain/recommender/recommend.worker';
import { systemParams } from '../domain/system/types';
import { uid } from '../domain/persistence/storage';
import { Button, Note } from '../ui/components';
import { Icon } from '../ui/icons';
import { InfoTip } from '../ui/InfoTip';

import { KitCard } from './recommendations/KitCard';
import { CommercialKitCard } from './recommendations/CommercialKitCard';
import './recommendations/commercial-kits.css';
import { KitAlternatives } from './recommendations/KitAlternatives';
import './recommendations/kits.css';

const REQUESTED_TIERS: readonly RecommendationTierId[] = ['essential'];

// Caché de sesión: volver desde Comprobar no debe repetir una búsqueda costosa.
const recommendationCache = new Map<string, Recommendation[]>();

export function clearRecommendationCache(): void {
  recommendationCache.clear();
}

function recommendationCacheKey(household: unknown, catalog: unknown, params: unknown, province: string): string {
  return JSON.stringify({ household, catalog, params, province });
}

function storeRecommendationCache(key: string, results: Recommendation[]): void {
  recommendationCache.delete(key);
  recommendationCache.set(key, results);
  if (recommendationCache.size > 8) {
    const oldest = recommendationCache.keys().next().value;
    if (oldest) recommendationCache.delete(oldest);
  }
}

function RecommendationsScreen({ navigate, householdId }: { navigate: (path: string) => void; householdId?: string }) {
  const { state, patch } = useApp();
  const household = state.households.find((item) => item.id === (householdId ?? state.activeHouseholdId)) ?? null;
  const { panels, batteries, inverters, powerStations } = state;
  const selectedProvince = state.province;
  const provinceCatalog = useMemo(() => {
    const allOffers = [...OFFERS, ...state.offers];
    if (!selectedProvince) return { panels: [], batteries: [], inverters: [], powerStations: [], offers: [] };
    const eligibleIds = equipmentIdsWithOffersInProvince(selectedProvince, allOffers);
    const testOnlyIds = equipmentIdsWithTestOffersInProvince(selectedProvince, allOffers);
    const selected = <T extends { id: string; isDemo?: boolean }>(items: T[]) =>
      items.filter((item) => eligibleIds.has(item.id)).map((item) =>
        testOnlyIds.has(item.id) ? { ...item, isDemo: true } : item,
      );
    return {
      panels: selected(panels),
      batteries: selected(batteries),
      inverters: selected(inverters),
      powerStations: selected(powerStations),
      offers: allOffers.filter((offer) => offer.provinces.includes(selectedProvince)),
    };
  }, [panels, batteries, inverters, powerStations, selectedProvince, state.offers]);
  const [results, setResults] = useState<Recommendation[]>([]);
  const [calculationError, setCalculationError] = useState<string | null>(null);

  useEffect(() => {
    setResults([]);
    setCalculationError(null);
    if (!household || !selectedProvince) return;

    const catalog = provinceCatalog;
    const params = systemParams();
    const cacheKey = recommendationCacheKey(household, catalog, params, selectedProvince);
    const cached = recommendationCache.get(cacheKey);
    if (cached) {
      setResults(cached);
      return;
    }
    const collected: Recommendation[] = [];
    const request: RecommendationWorkerRequest = {
      household,
      catalog,
      params,
      tiers: REQUESTED_TIERS,
      province: selectedProvince,
    };

    let worker: Worker | undefined;
    let timer: number | undefined;
    let fallbackStarted = false;

    const runFallback = () => {
      if (fallbackStarted) return;
      fallbackStarted = true;
      const sequence = createRecommendationSequence(
        household, catalog, params, REQUESTED_TIERS, false,
        { includeAllSelectedAppliances: true }, selectedProvince,
      );
      const next = () => {
        timer = window.setTimeout(() => {
          const result = sequence.next();
          if (!result) return;
          collected.push(result);
          setResults([...collected]);
          if (collected.length === REQUESTED_TIERS.length) storeRecommendationCache(cacheKey, [...collected]);
          next();
        }, 30);
      };
      next();
    };

    try {
      worker = new Worker(new URL('../domain/recommender/recommend.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<RecommendationWorkerResponse>) => {
        const message = event.data;
        if (message.type === 'result') {
          collected.push(message.recommendation);
          setResults([...collected]);
        } else if (message.type === 'complete') {
          if (collected.length === REQUESTED_TIERS.length) storeRecommendationCache(cacheKey, [...collected]);
        } else if (message.type === 'error') {
          setCalculationError(message.message);
          worker?.terminate();
          worker = undefined;
        }
      };
      worker.onerror = () => {
        worker?.terminate();
        worker = undefined;
        collected.length = 0;
        setResults([]);
        runFallback();
      };
      worker.postMessage(request);
    } catch {
      runFallback();
    }

    return () => {
      worker?.terminate();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [household, provinceCatalog, selectedProvince]);

  const recommendation = results[0];
  const recommendedKits = recommendation ? recommendationKits(recommendation) : [];
  const main = recommendedKits.length
    ? { tiers: REQUESTED_TIERS, choice: { kit: recommendedKits[0], tier: 'essential' as const } }
    : undefined;
  const sameLevelOptions = recommendedKits.slice(1).map((kit) => ({
    tiers: REQUESTED_TIERS,
    choice: { kit, tier: 'essential' as const },
  }));
  const commercialKits = recommendation?.commercialKits ?? [];
  const certifiedKits = recommendedKits.filter((kit) => kit.blackoutAssessment?.passed);
  const certifiedCommercialKits = commercialKits.filter(({ kit }) => kit.blackoutAssessment?.passed);
  const omittedKeys = useMemo(
    () => recommendedKits.map((kit) => kitKey(kit)),
    [results],
  );
  const omittedModelKeys = useMemo(
    () => recommendedKits.map((kit) => kitModelKey(kit)),
    [results],
  );
  const complete = results.length === REQUESTED_TIERS.length;

  const methodInfo = (
    <>
      <p><strong>Compatibilidad eléctrica.</strong> Descartamos combinaciones que incumplen tensiones, límites de potencia, sobrecarga o restricciones MPPT declaradas.</p>
      <p><strong>Funcionamiento.</strong> Simulamos los equipos que seleccionaste a lo largo del día y distintos horarios de disponibilidad de la red. La estimación diaria FV es un filtro de dimensionamiento, no sustituye la simulación temporal.</p>
      <p><strong>Comparación.</strong> Conservamos alternativas no dominadas dentro de cada tipo de solución. Así una estación de energía puede aparecer junto a kits modulares cuando ambas opciones cumplen. El precio sólo se compara cuando está disponible en la misma moneda.</p>
      <p><strong>Orden y heurísticas.</strong> La primera opción prioriza menos batería útil y menos potencia FV; después, menos paneles, menor inversor y menos baterías. El banco mínimo se estima con el consumo nocturno y la autonomía solicitada; su tamaño estándar se limita a una jornada de consumo total. El 80 % de carga continua es una reserva recomendada, no un límite físico.</p>
      <p><strong>Dimensionamiento FV.</strong> El mínimo de paneles se estima con HSP y el modelo conservador de producción del simulador; la simulación temporal sigue siendo la comprobación final.</p>
      <p><strong>Alcance.</strong> La búsqueda explora hasta 30 paneles y 5 baterías por combinación. Son límites prácticos, no máximos eléctricos universales. Los precios incompletos o en monedas distintas no se comparan.</p>
    </>
  );

  if (!selectedProvince) {
    return (
      <div className="stack kits-screen">
        <Note level="info">Antes de buscar kits, selecciona la provincia donde necesitas conseguir los equipos.</Note>
        <Button onClick={() => navigate('/necesidades')}>Seleccionar provincia</Button>
      </div>
    );
  }

  if (!household) {
    return (
      <div className="stack kits-screen">
        <Note level="info">Selecciona los equipos que quieres mantener funcionando para calcular los kits con esa demanda.</Note>
        <Button onClick={() => navigate('/hogar?nuevo=kit')}>Seleccionar equipos</Button>
      </div>
    );
  }

  const select = ({ kit }: { kit: Recommendation['kit'] }, commercialKitOfferId?: string) => {
    if (!kit) return;
    const existing = state.installations.find((item) =>
      item.householdProfileId === household.id &&
      item.panelId === kit.panel.id && item.panelCount === kit.panelCount &&
      item.batteryId === kit.battery.id && item.batteryCount === kit.batteryCount &&
      item.inverterId === kit.inverter.id && item.powerStationId === kit.powerStation?.id &&
      item.commercialKitOfferId === commercialKitOfferId);
    const returnPath = '/recomendar?hogar=' + household.id;

    if (existing) {
      patch((current) => ({
        installations: current.installations.map((item) => item.id === existing.id
          ? { ...item, recommendationTier: undefined, updatedAt: new Date().toISOString() }
          : item),
        activeHouseholdId: household.id,
        activeInstallationId: existing.id,
      }));
      navigate('/comprobar?id=' + existing.id + '&desde=' + encodeURIComponent(returnPath));
      return;
    }

    const now = new Date().toISOString();
    const id = uid('inst');
    const commercialName = commercialKits.find(({ offer }) => offer.id === commercialKitOfferId)?.offer.name;
    patch((current) => ({
      households: current.households.some((item) => item.id === household.id)
        ? current.households
        : [...current.households, household],
      installations: [
        ...current.installations,
        {
          id,
          householdProfileId: household.id,
          name: commercialKitOfferId ? 'Kit comercial: ' + (commercialName ?? 'paquete cerrado') : 'Kit recomendado',
          panelId: kit.panel.id,
          panelCount: kit.panelCount,
          batteryId: kit.battery.id,
          batteryCount: kit.batteryCount,
          inverterId: kit.inverter.id,
          ...(kit.powerStation ? { powerStationId: kit.powerStation.id } : {}),
          ...(commercialKitOfferId ? { commercialKitOfferId } : {}),
          installationType: 'hybrid' as const,
          params: systemParams(),
          origin: 'user' as const,
          requireBlackout: false,
          createdAt: now,
          updatedAt: now,
        },
      ],
      activeHouseholdId: household.id,
      activeInstallationId: id,
    }));
    navigate('/comprobar?id=' + id + '&desde=' + encodeURIComponent(returnPath));
  };

  return (
    <div className="stack kits-screen">
      <ScreenHeading
        label="CATÁLOGO ORIENTATIVO"
        icon="shopping-cart"
        title="Kits recomendados"
        infoLabel="Cómo seleccionamos estos kits"
        info={methodInfo}
      >
        Opciones orientativas calculadas para los equipos que seleccionaste en {household.name}.
      </ScreenHeading>
      <Button
        variant="quiet"
        icon="doc"
        className="rec-kit-learn-link"
        onClick={() => navigate('/aprender?tema=sistema&desde=' + encodeURIComponent('/recomendar?hogar=' + household.id))}
      >
        Aprender: conoce tu kit solar
      </Button>

      {!complete && !calculationError && (
        <div className="rec-loading" role="status" aria-live="polite">
          <div className="rec-loading__icon" aria-hidden="true"><Icon name="solar-panel" size={23} /></div>
          <div className="rec-loading__copy">
            <strong>{results.length === 0 ? 'Buscando kits para los equipos seleccionados...' : 'Comprobando otras opciones...'}</strong>
            <span>Estamos comparando equipos y verificando su compatibilidad.</span>
            <div className="rec-loading__track" aria-hidden="true"><span /></div>
          </div>
          <span className="sr-only">Búsqueda en curso</span>
        </div>
      )}
      {calculationError && (
        <Note level="warning" title="No se pudo completar la búsqueda">
          {calculationError}
        </Note>
      )}

      {main && (
        <KitCard feature featureLabel={sameLevelOptions.length > 0 ? 'Opción' : 'Recomendado'}
          kit={main.choice.kit}
          onSelect={() => select(main.choice)} />
      )}

      {(sameLevelOptions.length > 0 || (main && complete)) && (
        <>
          {sameLevelOptions.length > 0 && (
            <section className="rec-kit-section" aria-labelledby="rec-kit-compatible-title">
              <header className="rec-kit-section__header">
                <div className="rec-kit-section__title">
                  <h2 id="rec-kit-compatible-title">Otras configuraciones igualmente válidas</h2>
                  <InfoTip label="Más información sobre estas configuraciones">
                    <p>Todas cumplen las comprobaciones. Cada una representa un equilibrio distinto entre potencia FV, energía útil de batería, potencia del inversor y coste cuando es comparable.</p>
                  </InfoTip>
                </div>
              </header>
              <ul className="rec-kit-list">
                {sameLevelOptions.map(({ choice }) => (
                  <li key={kitKey(choice.kit)}>
                    <KitCard kit={choice.kit} onSelect={() => select(choice)} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {main && complete && (
            <KitAlternatives household={household} panels={provinceCatalog.panels} batteries={provinceCatalog.batteries} inverters={provinceCatalog.inverters} powerStations={provinceCatalog.powerStations} offers={provinceCatalog.offers}
              main={main.choice} omittedKeys={omittedKeys} omittedModelKeys={omittedModelKeys} onSelect={select} />
          )}
        </>
      )}

      {!main && complete && (
        <Note level="warning" title="No encontramos una configuración para los equipos seleccionados">
          {recommendation?.reason ?? 'El catálogo actual no contiene una configuración que supere las comprobaciones.'}
        </Note>
      )}

      {complete && commercialKits.length > 0 && (
        <section className="commercial-kits-section" aria-labelledby="commercial-kits-title">
          <header>
            <h2 id="commercial-kits-title">Kits completos de vendedores</h2>
            <p>Evaluados como paquetes cerrados para todos los equipos seleccionados. Sus componentes no se desarman ni se combinan con otros kits.</p>
          </header>
          <ul className="commercial-kits-list">
            {commercialKits.map(({ offer, kit }) => (
              <li key={offer.id}>
                <CommercialKitCard
                  offer={offer}
                  status={kit.status}
                  blackoutPassed={Boolean(kit.blackoutAssessment?.passed)}
                  onSelect={() => select({ kit }, offer.id)}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {complete && (certifiedKits.length > 0 || certifiedCommercialKits.length > 0) && (
        <section className="rec-kit-section rec-kit-certification" aria-labelledby="rec-kit-certification-title">
          <header className="rec-kit-section__header">
            <div className="rec-kit-section__title">
              <h2 id="rec-kit-certification-title">Kits con más de 24 horas de autonomía simulada</h2>
              <p>Estas opciones mantuvieron todos los equipos seleccionados durante 48 horas continuas sin conexión a la red, con la batería inicialmente cargada y sin aporte solar. Es una comprobación del escenario modelado, no una garantía para cualquier condición real.</p>
            </div>
          </header>
          <ul className="rec-kit-certification__list">
            {certifiedKits.map((kit) => (
              <li key={'cert-' + kitKey(kit)}>
                <Icon name="check-circle" size={17} />
                <span>{kit.powerStation
                  ? `Estación de energía ${kit.powerStation.brand} ${kit.powerStation.model}`
                  : `Kit ${kit.inverter.brand} ${kit.inverter.model}`}</span>
                <strong>Prueba de 48 h superada</strong>
              </li>
            ))}
            {certifiedCommercialKits.map(({ offer }) => (
              <li key={'cert-' + offer.id}>
                <Icon name="check-circle" size={17} />
                <span>{offer.name}</span>
                <strong>Prueba de 48 h superada</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      {complete && (
        <>
          <p className="kits-screen__catalog-note">
            En las configuraciones calculadas, los precios corresponden a los equipos y no incluyen estructura,
            cableado, protecciones ni montaje. En un kit comercial, el importe corresponde al paquete completo;
            confirma con el vendedor qué accesorios y servicios incluye.
          </p>
          <Button variant="quiet" full icon="phone" onClick={() => navigate('/contacto')}>Consultar al instalador</Button>
        </>
      )}
    </div>
  );
}

export function Recommendations(props: Parameters<typeof RecommendationsScreen>[0]) {
  return <EquipmentBoundary><RecommendationsScreen {...props} /></EquipmentBoundary>;
}
