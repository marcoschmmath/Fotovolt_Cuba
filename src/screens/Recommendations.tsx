import { ScreenHeading } from '../ui/ScreenHeading';
import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { useEffect, useState } from 'react';
import { useApp } from '../app/AppContext';
import { TIER_IDS, TIER_INFO } from '../domain/household/tiers';
import { LearnLink } from '../ui/LearnLink';
import { learnPath } from '../domain/learn/topics';
import { groupDescription, groupRecommendations, groupTitle } from '../domain/recommender/groups';
import { lastKit, recommend, type Recommendation } from '../domain/recommender/recommend';
import { systemParams } from '../domain/system/types';
import { uid } from '../domain/persistence/storage';
import { Button, Note, fmtKwh, fmtMoney, fmtW } from '../ui/components';

/**
 * Hasta tres kits, cada uno mayor que el anterior, calculados en el teléfono a
 * partir de la casa guardada. Si varios niveles acaban en el mismo kit, se
 * muestra una sola tarjeta.
 */
function RecommendationsScreen({ navigate, householdId }: { navigate: (path: string) => void; householdId?: string }) {
  const { state, patch } = useApp();
  const household = state.households.find((h) => h.id === (householdId ?? state.activeHouseholdId)) ?? null;
  const { panels, batteries, inverters } = state;
  const [results, setResults] = useState<Recommendation[]>([]);

  // Un nivel por turno del navegador: la pantalla se pinta entre cálculos.
  useEffect(() => {
    setResults([]);
    if (!household) return;
    let timer = 0;
    const done: Recommendation[] = [];
    const next = (index: number) => {
      if (index >= TIER_IDS.length) {
        setResults(done);
        return;
      }
      timer = window.setTimeout(() => {
        // Cada nivel parte del kit del anterior para ser mayor que él.
        const result = recommend(household, { panels, batteries, inverters }, systemParams(), TIER_IDS[index], { previous: lastKit(done) });
        done.push(result);
        next(index + 1);
      }, 30);
    };
    next(0);
    return () => window.clearTimeout(timer);
  }, [household, panels, batteries, inverters]);

  if (!household) {
    return (
      <div className="stack kits-screen">
        <Note level="info">Primero guarda los equipos de tu casa.</Note>
        <Button onClick={() => navigate('/hogar')}>Configurar mi casa</Button>
      </div>
    );
  }

  const use = ({ kit, tier }: Recommendation) => {
    if (!kit) return;
    // El mismo kit ya guardado se abre; no se duplica.
    const existing = state.installations.find((i) =>
      i.householdProfileId === household.id && i.recommendationTier === tier &&
      i.panelId === kit.panel.id && i.panelCount === kit.panelCount &&
      i.batteryId === kit.battery.id && i.batteryCount === kit.batteryCount && i.inverterId === kit.inverter.id);
    if (existing) {
      patch({ activeHouseholdId: household.id, activeInstallationId: existing.id });
      navigate(`/resultado?id=${existing.id}`);
      return;
    }
    const now = new Date().toISOString();
    const id = uid('inst');
    patch((current) => ({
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
    navigate(`/resultado?id=${id}`);
  };

  return (
    <div className="stack kits-screen">
      <ScreenHeading label="Comparador · Kits recomendados" icon="layers" title="Kits para tu casa">
        Para «{household.name}», probados con la corriente volviendo 3 horas a cualquier hora del día.
      </ScreenHeading>

      {results.length === 0 && (
        <p className="field__hint" role="status">Calculando…</p>
      )}

      {groupRecommendations(results).map(({ tiers, result }) => {
        const title = groupTitle(tiers);
        const { kit } = result;
        return (
          <section className="block" key={tiers.join('-')} aria-label={title}>
            <h2>{title}</h2>
            <p className="field__hint">{groupDescription(tiers)}</p>
            {kit ? (
              <>
                <ul className="kit-list">
                  <li><strong>{kit.panelCount} × {kit.panel.powerW} W</strong>{kit.panel.brand} {kit.panel.model}</li>
                  <li><strong>{kit.batteryCount} × {fmtKwh(kit.battery.nominalKwh)}</strong>{kit.battery.brand} {kit.battery.model}</li>
                  <li><strong>Inversor de {fmtW(kit.inverter.ratedW)}</strong>{kit.inverter.brand} {kit.inverter.model}</li>
                </ul>
                {kit.equivalentBatteries.length > 0 && (
                  <p className="field__hint">Con los mismos datos sirve: {kit.equivalentBatteries.map((b) => `${b.brand} ${b.model}`).join('; ')}.</p>
                )}
                {kit.price && <p><strong>Equipos: {fmtMoney(kit.price.amount, kit.price.currency)}</strong></p>}
                {result.excluded.length > 0 && <p className="field__hint">No incluye: {result.excluded.join(', ')}.</p>}
                {kit.status !== 'verified' && <Note level="warning">Faltan datos para confirmar la conexión eléctrica. Que lo revise un instalador.</Note>}
                <Button full onClick={() => use(result)}>Ver cómo funciona</Button>
              </>
            ) : (
              <Note level="info">{result.reason}</Note>
            )}
          </section>
        );
      })}

      <LearnLink topic="sistema" onOpen={(topic) => navigate(learnPath(topic, `/recomendar?hogar=${household.id}`))} />

      {results.length === TIER_IDS.length && (
        <>
          <p className="field__hint">
            Es una orientación calculada con tu catálogo, no un presupuesto.
            {results.some((r) => r.kit?.price) ? '' : ' Como faltan precios, se elige el conjunto más pequeño, que puede no ser el más barato.'}
            {' '}Confirma disponibilidad y fichas antes de comprar.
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
