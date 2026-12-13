import { ScreenHeading } from '../ui/ScreenHeading';
import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../app/AppContext';
import { TIER_IDS, TIER_INFO } from '../domain/household/tiers';
import { createQuickHouseholdProfile, type QuickProfileId } from '../domain/household/quickProfiles';
import { groupRecommendations, groupTitle, kitKey } from '../domain/recommender/groups';
import { createRecommendationSequence, type Recommendation } from '../domain/recommender/recommend';
import { systemParams } from '../domain/system/types';
import { uid } from '../domain/persistence/storage';
import { Button, Note } from '../ui/components';

import { KitCard } from './recommendations/KitCard';
import { KitAlternatives } from './recommendations/KitAlternatives';
import './recommendations/kits.css';

function RecommendationsScreen({ navigate, householdId, quickProfileId }: { navigate: (path: string) => void; householdId?: string; quickProfileId?: string }) {
  const { state, patch } = useApp();
  const quickHousehold = useMemo(
    () => (quickProfileId && ['essential', 'comfort', 'whole'].includes(quickProfileId)
      ? createQuickHouseholdProfile(quickProfileId as QuickProfileId)
      : null),
    [quickProfileId],
  );
  const storedHousehold = state.households.find((h) => h.id === (householdId ?? state.activeHouseholdId)) ?? null;
  const household = householdId ? storedHousehold : quickHousehold ?? storedHousehold;
  const { panels, batteries, inverters } = state;
  const [results, setResults] = useState<Recommendation[]>([]);

  // Un nivel por turno del navegador: la pantalla se pinta entre cálculos.
  useEffect(() => {
    setResults([]);
    if (!household) return;
    let timer = 0;
    const done: Recommendation[] = [];
    const sequence = createRecommendationSequence(household, { panels, batteries, inverters }, systemParams());
    const next = () => {
      timer = window.setTimeout(() => {
        // Se comparte la generación de candidatos y se pinta cada nivel al terminarlo.
        const result = sequence.next();
        if (!result) return;
        done.push(result);
        setResults([...done]);
        if (done.length < TIER_IDS.length) next();
      }, 30);
    };
    next();
    return () => window.clearTimeout(timer);
  }, [household, panels, batteries, inverters]);

  const groups = useMemo(() => groupRecommendations(results), [results]);
  const configurations = groups.flatMap(({ tiers, result }) =>
    result.kit ? [{ tiers, choice: { kit: result.kit, tier: result.tier } }] : []);
  const omittedKeys = useMemo(() => groups.flatMap(({ result }) => result.kit ? [kitKey(result.kit)] : []), [groups]);
  const [main, ...otherLevels] = configurations;
  const complete = results.length === TIER_IDS.length;

  if (!household) {
    return (
      <div className="stack kits-screen">
        <Note level="info">Primero elige qué necesitas mantener funcionando. Después podrás comprobar un kit con los equipos de tu casa.</Note>
        <Button onClick={() => navigate('/necesidades')}>Elegir mis necesidades</Button>
      </div>
    );
  }

  const select = ({ kit, tier }: Pick<Recommendation, 'kit' | 'tier'>) => {
    if (!kit) return;
    // El mismo kit ya guardado se abre; no se duplica.
    const existing = state.installations.find((i) =>
      i.householdProfileId === household.id && i.recommendationTier === tier &&
      i.panelId === kit.panel.id && i.panelCount === kit.panelCount &&
      i.batteryId === kit.battery.id && i.batteryCount === kit.batteryCount && i.inverterId === kit.inverter.id);
    if (existing) {
      patch({ activeHouseholdId: household.id, activeInstallationId: existing.id });
      navigate(`/comprobar?id=${existing.id}&desde=${encodeURIComponent(`/recomendar?hogar=${household.id}`)}`);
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
          name: `Kit: ${TIER_INFO[tier].label}`,
          panelId: kit.panel.id,
          panelCount: kit.panelCount,
          batteryId: kit.battery.id,
          batteryCount: kit.batteryCount,
          inverterId: kit.inverter.id,
          installationType: 'hybrid' as const,
          params: systemParams(),
          origin: 'user' as const,
          recommendationTier: tier,
          createdAt: now,
          updatedAt: now,
        },
      ],
      activeHouseholdId: household.id,
      activeInstallationId: id,
    }));
    navigate(`/comprobar?id=${id}&desde=${encodeURIComponent(`/recomendar?hogar=${household.id}`)}`);
  };

  return (
    <div className="stack kits-screen">
      <ScreenHeading label="CATÁLOGO ORIENTATIVO" icon="shopping-cart" title="Kits recomendados">
        {quickProfileId
          ? 'Opciones orientativas según tu selección.'
          : 'Opciones orientativas para ' + household.name + '.'}
      </ScreenHeading>
      <Button
        variant="quiet"
        icon="doc"
        className="rec-kit-learn-link"
        onClick={() => navigate('/aprender?tema=sistema&desde=' + encodeURIComponent(
          quickProfileId ? '/recomendar?perfil=' + quickProfileId : '/recomendar?hogar=' + household.id,
        ))}
      >
        Aprender: conoce tu kit solar
      </Button>

      {!complete && (
        <p className="field__hint" role="status">{results.length === 0 ? 'Calculando…' : `Calculando nivel ${results.length + 1} de ${TIER_IDS.length}…`}</p>
      )}

      {main && (
        <KitCard feature kit={main.choice.kit} title={groupTitle(main.tiers)}
          onSelect={() => select(main.choice)} />
      )}


      {main && complete && (
        <KitAlternatives household={household} panels={panels} batteries={batteries} inverters={inverters}
          main={main.choice} omittedKeys={omittedKeys} onSelect={select} />
      )}

      {otherLevels.length > 0 && (
        <details className="rec-kit-more">
          <summary>Ver kits de mayor capacidad ({otherLevels.length})</summary>
          <section className="rec-kit-section" aria-labelledby="rec-kit-other-title">
            <header className="rec-kit-section__header">
              <div>
                <h2 id="rec-kit-other-title">Más capacidad</h2>
              </div>
            </header>
            <ul className="rec-kit-list">
              {otherLevels.map(({ tiers, choice }) => (
                <li key={kitKey(choice.kit)}>
                  <KitCard kit={choice.kit} title={groupTitle(tiers)} onSelect={() => select(choice)} />
                </li>
              ))}
            </ul>
          </section>
        </details>
      )}

      {groups.filter(({ result }) => !result.kit).map(({ tiers, result }) => (
        <details className="rec-kit-unavailable" key={tiers.join('-')}>
          <summary>Sin kit disponible: {groupTitle(tiers)}</summary>
          <p>{result.reason}</p>
        </details>
      ))}

      {complete && (
        <>
          <p className="kits-screen__catalog-note">Catálogo orientativo · Precio, componentes y disponibilidad por confirmar.</p>
          <Button variant="quiet" full icon="phone" onClick={() => navigate('/contacto')}>Consultar al instalador</Button>
        </>
      )}
    </div>
  );
}

export function Recommendations(props: Parameters<typeof RecommendationsScreen>[0]) {
  return <EquipmentBoundary><RecommendationsScreen {...props} /></EquipmentBoundary>;
}
