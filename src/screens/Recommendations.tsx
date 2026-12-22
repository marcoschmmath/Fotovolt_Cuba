import { ScreenHeading } from '../ui/ScreenHeading';
import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../app/AppContext';
import { TIER_IDS, TIER_INFO, type RecommendationTierId } from '../domain/household/tiers';
import { createQuickHouseholdProfile, type QuickProfileId } from '../domain/household/quickProfiles';
import { groupRecommendations, groupTitle, kitKey, kitModelKey } from '../domain/recommender/groups';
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

// Caché de sesión: volver desde Comprobar no debe repetir una búsqueda costosa.
// La clave incluye hogar, catálogo, parámetros y niveles; cualquier cambio real invalida la entrada.
const recommendationCache = new Map<string, Recommendation[]>();

/** Limpia la caché entre escenarios de prueba aislados. */
export function clearRecommendationCache(): void {
  recommendationCache.clear();
}

function recommendationCacheKey(household: unknown, catalog: unknown, params: unknown, tiers: readonly RecommendationTierId[], province: string): string {
  return JSON.stringify({ household, catalog, params, tiers, province });
}

function storeRecommendationCache(key: string, results: Recommendation[]): void {
  recommendationCache.delete(key);
  recommendationCache.set(key, results);
  if (recommendationCache.size > 8) {
    const oldest = recommendationCache.keys().next().value;
    if (oldest) recommendationCache.delete(oldest);
  }
}

const QUICK_PROFILE_TIER: Record<QuickProfileId, RecommendationTierId> = {
  essential: 'essential',
  comfort: 'normal',
  whole: 'blackout',
};

const QUICK_PROFILE_TIERS: Record<QuickProfileId, readonly RecommendationTierId[]> = {
  essential: ['essential'],
  // «Más comodidad» compara su kit con el esencial y muestra ambos:
  // el segundo debe representar un aumento real, no solo cambiar la etiqueta.
  comfort: ['essential', 'normal'],
  whole: TIER_IDS,
};

const QUICK_PROFILE_TITLE: Record<QuickProfileId, string> = {
  essential: 'Lo esencial',
  comfort: 'Más comodidad',
  whole: '24 horas sin red',
};

function RecommendationsScreen({ navigate, householdId, quickProfileId }: { navigate: (path: string) => void; householdId?: string; quickProfileId?: string }) {
  const { state, patch } = useApp();
  const validQuickProfile = quickProfileId && ['essential', 'comfort', 'whole'].includes(quickProfileId)
    ? quickProfileId as QuickProfileId
    : undefined;
  const quickHousehold = useMemo(
    () => validQuickProfile ? createQuickHouseholdProfile(validQuickProfile) : null,
    [validQuickProfile],
  );
  const storedHousehold = state.households.find((h) => h.id === (householdId ?? state.activeHouseholdId)) ?? null;
  const household = householdId ? storedHousehold : quickHousehold ?? storedHousehold;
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
  const requestedTiers = useMemo<readonly RecommendationTierId[]>(
    () => validQuickProfile ? QUICK_PROFILE_TIERS[validQuickProfile] : TIER_IDS,
    [validQuickProfile],
  );
  const [results, setResults] = useState<Recommendation[]>([]);
  const [calculationError, setCalculationError] = useState<string | null>(null);

  // Los perfiles rápidos seleccionan una cobertura orientativa. Los niveles
  // se calculan de forma independiente y no representan bandas de potencia.
  // El cálculo se ejecuta en un Worker para que la pantalla no quede bloqueada.
  useEffect(() => {
    setResults([]);
    setCalculationError(null);
    if (!household || !selectedProvince) return;

    const catalog = provinceCatalog;
    const params = systemParams();
    const cacheKey = recommendationCacheKey(household, catalog, params, requestedTiers, selectedProvince);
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
      tiers: requestedTiers,
      province: selectedProvince,
    };

    let worker: Worker | undefined;
    let timer: number | undefined;
    let fallbackStarted = false;

    const runFallback = () => {
      if (fallbackStarted) return;
      fallbackStarted = true;
      const sequence = createRecommendationSequence(household, catalog, params, requestedTiers, false, {}, selectedProvince);
      const next = () => {
        timer = window.setTimeout(() => {
          const result = sequence.next();
          if (!result) return;
          collected.push(result);
          setResults([...collected]);
          if (collected.length === requestedTiers.length) storeRecommendationCache(cacheKey, [...collected]);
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
          if (collected.length === requestedTiers.length) storeRecommendationCache(cacheKey, [...collected]);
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
  }, [household, provinceCatalog, requestedTiers, selectedProvince]);

  // Cada nivel conserva la frontera no dominada por Wp FV, kWh AC útiles de
  // batería, W nominales del inversor y precio comparable. La prioridad sólo ordena.
  const visibleResults = results;
  const groups = useMemo(() => groupRecommendations(visibleResults), [visibleResults]);
  // Sólo se destaca el nivel que la persona eligió. Si no existe un kit para
  // ese nivel, nunca se promociona uno inferior como sustituto silencioso.
  const preferredTier = validQuickProfile ? QUICK_PROFILE_TIER[validQuickProfile] : 'essential';
  const preferredGroup = groups.find(({ tiers }) => tiers.includes(preferredTier));
  const preferredCommercialKits = results.find((result) => result.tier === preferredTier)?.commercialKits ?? [];
  const preferredKits = preferredGroup ? recommendationKits(preferredGroup.result) : [];
  const main = preferredGroup && preferredKits.length
    ? { tiers: preferredGroup.tiers, choice: { kit: preferredKits[0], tier: preferredGroup.result.tier } }
    : undefined;
  const sameLevelOptions = preferredKits.slice(1).map((kit) => ({
    tiers: preferredGroup!.tiers,
    choice: { kit, tier: preferredGroup!.result.tier },
  }));
  const otherLevels = groups
    .filter((group) => group !== preferredGroup)
    .flatMap(({ tiers, result }) => recommendationKits(result).map((kit) => ({
      tiers,
      choice: { kit, tier: result.tier },
    })));
  // Excluye todos los kits ya incluidos en la frontera de recomendaciones
  // para que no reaparezcan como duplicados en «Otros modelos».
  const omittedKeys = useMemo(
    () => results.flatMap((result) => recommendationKits(result).map((kit) => kitKey(kit))),
    [results],
  );
  const omittedModelKeys = useMemo(
    () => results.flatMap((result) => recommendationKits(result).map((kit) => kitModelKey(kit))),
    [results],
  );
  const complete = results.length === requestedTiers.length;
  const unavailablePreferred = groups.find(({ tiers, result }) =>
    tiers.includes(preferredTier) && !result.kit,
  );

  const titleFor = (tiers: RecommendationTierId[]) => (
    validQuickProfile && tiers.includes(QUICK_PROFILE_TIER[validQuickProfile])
      ? QUICK_PROFILE_TITLE[validQuickProfile]
      : groupTitle(tiers)
  );

  const methodInfo = (
    <>
      <p><strong>Compatibilidad eléctrica.</strong> Descartamos combinaciones que incumplen tensiones, límites de potencia, sobrecarga o restricciones MPPT declaradas.</p>
      <p><strong>Funcionamiento.</strong> Simulamos las cargas a lo largo del día y los escenarios de disponibilidad de red. La estimación diaria FV es un filtro de dimensionamiento, no sustituye la simulación temporal.</p>
      <p><strong>Comparación.</strong> Conservamos alternativas no dominadas dentro de cada tipo de solución. Así una estación de energía puede aparecer junto a kits modulares cuando ambas opciones cumplen, sin obligar a que la estación sea la primera. El precio sólo se compara cuando está disponible en la misma moneda.</p>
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
        <Note level="info">Primero elige qué necesitas mantener funcionando. Después podrás comprobar un kit con los equipos de tu casa.</Note>
        <Button onClick={() => navigate('/necesidades')}>Elegir mis necesidades</Button>
      </div>
    );
  }

  const select = ({ kit, tier }: Pick<Recommendation, 'kit' | 'tier'>, commercialKitOfferId?: string) => {
    if (!kit) return;
    // El mismo kit ya guardado se abre; no se duplica.
    const existing = state.installations.find((i) =>
      i.householdProfileId === household.id && i.recommendationTier === tier &&
      i.panelId === kit.panel.id && i.panelCount === kit.panelCount &&
      i.batteryId === kit.battery.id && i.batteryCount === kit.batteryCount && i.inverterId === kit.inverter.id &&
      i.powerStationId === kit.powerStation?.id &&
      i.commercialKitOfferId === commercialKitOfferId);
    // Una vez guardada la selección rápida, conservar también el ID de
    // la vivienda para no generar otro perfil al volver desde la comprobación.
    const returnPath = validQuickProfile
      ? '/recomendar?hogar=' + household.id + '&perfil=' + validQuickProfile
      : '/recomendar?hogar=' + household.id;
    if (existing) {
      patch((current) => ({
        ...current,
        installations: tier === 'blackout'
          ? current.installations.map((item) => item.id === existing.id
            ? { ...item, requireBlackout: true, updatedAt: new Date().toISOString() }
            : item)
          : current.installations,
        activeHouseholdId: household.id,
        activeInstallationId: existing.id,
      }));
      navigate('/comprobar?id=' + existing.id + '&desde=' + encodeURIComponent(returnPath));
      return;
    }
    const now = new Date().toISOString();
    const id = uid('inst');
    patch((current) => ({
      households: current.households.some((item) => item.id === household.id)
        ? current.households
        : [...current.households, household],
      installations: [
        ...current.installations,
        {
          id,
          householdProfileId: household.id,
          name: commercialKitOfferId
            ? 'Kit comercial: ' + (preferredCommercialKits.find(({ offer }) => offer.id === commercialKitOfferId)?.offer.name ?? 'paquete cerrado')
            : 'Kit: ' + TIER_INFO[tier].label,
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
          recommendationTier: tier,
          requireBlackout: tier === 'blackout',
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
        {validQuickProfile
          ? 'Opciones orientativas para ' + QUICK_PROFILE_TITLE[validQuickProfile].toLocaleLowerCase('es') + '.'
          : 'Opciones orientativas para ' + household.name + '.'}
      </ScreenHeading>
      <Button
        variant="quiet"
        icon="doc"
        className="rec-kit-learn-link"
        onClick={() => navigate('/aprender?tema=sistema&desde=' + encodeURIComponent(
          validQuickProfile
            ? householdId
              ? '/recomendar?hogar=' + household.id + '&perfil=' + validQuickProfile
              : '/recomendar?perfil=' + validQuickProfile
            : '/recomendar?hogar=' + household.id,
        ))}
      >
        Aprender: conoce tu kit solar
      </Button>



      {!complete && !calculationError && (
        <div className="rec-loading" role="status" aria-live="polite">
          <div className="rec-loading__icon" aria-hidden="true"><Icon name="solar-panel" size={23} /></div>
          <div className="rec-loading__copy">
            <strong>{results.length === 0 ? 'Buscando Kits que se ajusten a su nivel de consumo...' : 'Comprobando otras opciones...'}</strong>
            <span>Estamos comparando equipos y verificando su compatibilidad.</span>
            <div className="rec-loading__track" aria-hidden="true"><span /></div>
          </div>
          <span className="sr-only">{results.length} de {requestedTiers.length} niveles comprobados</span>
        </div>
      )}
      {calculationError && (
        <Note level="warning" title="No se pudo completar la búsqueda">
          {calculationError}
        </Note>
      )}

      {main && (
        <KitCard feature featureLabel={sameLevelOptions.length > 0 ? 'Opción' : 'Recomendado'}
          kit={main.choice.kit} title={titleFor(main.tiers)}
          onSelect={() => select(main.choice)} />
      )}



      {(sameLevelOptions.length > 0 || (main && complete) || otherLevels.length > 0) && (
        <>
          {sameLevelOptions.length > 0 && (
            <section className="rec-kit-section" aria-labelledby="rec-kit-compatible-title">
              <header className="rec-kit-section__header">
                <div className="rec-kit-section__title">
                  <h2 id="rec-kit-compatible-title">Otras configuraciones igualmente válidas</h2>
                  <InfoTip label="Más información sobre estas configuraciones">
                    <p>Todas cumplen los requisitos. Cada una representa un equilibrio distinto entre potencia FV, energía útil de batería, potencia del inversor y coste cuando es comparable.</p>
                  </InfoTip>
                </div>
              </header>
              <ul className="rec-kit-list">
                {sameLevelOptions.map(({ choice }) => (
                  <li key={kitKey(choice.kit)}>
                    <KitCard kit={choice.kit} title={titleFor(main!.tiers)} onSelect={() => select(choice)} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {main && complete && (
            <KitAlternatives household={household} panels={provinceCatalog.panels} batteries={provinceCatalog.batteries} inverters={provinceCatalog.inverters} powerStations={provinceCatalog.powerStations} offers={provinceCatalog.offers}
              main={main.choice} omittedKeys={omittedKeys} omittedModelKeys={omittedModelKeys} onSelect={select} />
          )}
          {otherLevels.length > 0 && (
            <section className="rec-kit-section" aria-labelledby="rec-kit-other-title">
              <header className="rec-kit-section__header">
                <div><h2 id="rec-kit-other-title">{main ? 'Otros niveles de respaldo' : 'Niveles inferiores disponibles'}</h2></div>
              </header>
              <ul className="rec-kit-list">
                {otherLevels.map(({ tiers, choice }) => (
                  <li key={kitKey(choice.kit)}>
                    <KitCard kit={choice.kit} title={titleFor(tiers)} onSelect={() => select(choice)} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {!main && complete && (
        <Note level="warning" title={
          validQuickProfile
            ? 'No encontramos un kit para ' + QUICK_PROFILE_TITLE[validQuickProfile].toLocaleLowerCase('es')
            : 'No encontramos un kit para el nivel esencial'
        }>
          {unavailablePreferred?.result.reason ??
            'El catálogo actual no contiene una configuración que supere las comprobaciones para este nivel.'}
          {otherLevels.length > 0
            ? ' Los kits de niveles inferiores se muestran aparte como referencia; no cubren el nivel que seleccionaste.'
            : ''}
        </Note>
      )}





      {groups.filter(({ result }) => !result.kit).map(({ tiers, result }) => (
        <details className="rec-kit-unavailable" key={tiers.join('-')}>
          <summary>Sin kit disponible: {titleFor(tiers)}</summary>
          <p>{result.reason}</p>
        </details>
      ))}

      {complete && (
        <section className="commercial-kits-section" aria-labelledby="commercial-kits-title">
          <header>
            <h2 id="commercial-kits-title">Kits completos de vendedores</h2>
            <p>Evaluados como paquetes cerrados para {titleFor([preferredTier]).toLocaleLowerCase('es')}. Sólo aparecen los que superan las comprobaciones y no están dominados por otra oferta.</p>
          </header>
          {preferredCommercialKits.length > 0 ? (
            <ul className="commercial-kits-list">
              {preferredCommercialKits.map(({ offer, kit }) => (
                <li key={offer.id}>
                  <CommercialKitCard
                    offer={offer}
                    status={kit.status}
                    tierLabel={titleFor([preferredTier])}
                    onSelect={() => select({ kit, tier: preferredTier }, offer.id)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="commercial-kits-section__empty">No hay paquetes de vendedores registrados en esta provincia que superen las comprobaciones de este nivel.</p>
          )}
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

      {complete && (
        <section className="rec-change-level" aria-label="Cambiar nivel de consumo">
          <div>
            <strong>{validQuickProfile === 'whole' ? '¿Prefieres una solución intermedia?' : '¿Quieres cambiar el nivel de consumo?'}</strong>
            <p>{validQuickProfile === 'whole'
              ? 'También puedes explorar el nivel mediano: Más comodidad.'
              : validQuickProfile
                ? 'Puedes explorar el siguiente nivel de consumo y comparar otra selección de kits.'
                : 'Vuelve a elegir qué necesitas mantener funcionando para actualizar las recomendaciones.'}</p>
          </div>
          <Button variant="quiet" full icon="chevron" trailing onClick={() => navigate(
            validQuickProfile
              ? '/recomendar?perfil=' + (validQuickProfile === 'essential' ? 'comfort' : validQuickProfile === 'comfort' ? 'whole' : 'comfort')
              : '/necesidades',
          )}>
            {validQuickProfile === 'essential' ? 'Cambiar a Más comodidad' : validQuickProfile === 'comfort' ? 'Cambiar a 24 horas sin red' : validQuickProfile === 'whole' ? 'Cambiar a Más comodidad' : 'Cambiar nivel de consumo'}
          </Button>
        </section>
      )}
    </div>
  );
}

export function Recommendations(props: Parameters<typeof RecommendationsScreen>[0]) {
  return <EquipmentBoundary><RecommendationsScreen {...props} /></EquipmentBoundary>;
}
