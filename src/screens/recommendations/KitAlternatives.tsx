import { useEffect, useState } from 'react';
import { alternativeSearch, type KitChoice } from '../../domain/recommender/alternatives';
import { kitKey } from '../../domain/recommender/groups';
import type { CatalogInput } from '../../domain/recommender/recommend';
import type { HouseholdProfile } from '../../domain/household/types';
import { systemParams } from '../../domain/system/types';
import { Button } from '../../ui/components';
import { InfoTip } from '../../ui/InfoTip';
import { KitCard } from './KitCard';

export function KitAlternatives({ household, panels, batteries, inverters, powerStations, main, omittedKeys, omittedModelKeys, onSelect }: CatalogInput & {
  household: HouseholdProfile;
  main: KitChoice;
  omittedKeys: readonly string[];
  omittedModelKeys: readonly string[];
  onSelect: (choice: KitChoice) => void;
}) {
  const [alternatives, setAlternatives] = useState<KitChoice[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const { kit, tier } = main;

  useEffect(() => {
    setAlternatives(null);
    setShowAll(false);
    const search = alternativeSearch(household, { panels, batteries, inverters, powerStations }, systemParams(),
      { kit, tier }, new Set(omittedKeys), new Set(omittedModelKeys));
    let timer = 0;
    const next = () => {
      timer = window.setTimeout(() => {
        const result = search.next();
        if (result.done) setAlternatives(result.value);
        else next();
      }, 16);
    };
    next();
    return () => window.clearTimeout(timer);
  }, [household, panels, batteries, inverters, powerStations, kit, tier, omittedKeys, omittedModelKeys]);

  const visible = alternatives?.slice(0, showAll ? undefined : 2) ?? [];

  return (
    <>
      <section className="rec-kit-section" aria-labelledby="rec-kit-alternatives-title">
        <header className="rec-kit-section__header">
          <div className="rec-kit-section__title">
            <h2 id="rec-kit-alternatives-title">Otros modelos</h2>
            <InfoTip label="Más información sobre otros modelos">
              <p>Búsqueda complementaria: prioriza modelos cercanos al kit principal y un balance energético orientativo. Cada alternativa también debe superar las comprobaciones eléctricas y la simulación.</p>
            </InfoTip>
          </div>
          {alternatives && <span className="rec-kit-section__count">{alternatives.length} opciones</span>}
        </header>
        {alternatives === null && (
          <p className="field__hint" role="status">Buscando otros modelos…</p>
        )}
        {visible.length > 0 && (
          <ul className="rec-kit-list">
            {visible.map((choice) => (
              <li key={kitKey(choice.kit)}>
                <KitCard kit={choice.kit} title={tier === 'essential' ? 'Lo imprescindible' : tier === 'blackout' ? 'Todo, aun sin corriente' : 'Casa normal'}
                  onSelect={() => onSelect(choice)} />
              </li>
            ))}
          </ul>
        )}
        {alternatives && alternatives.length > 2 && (
          <Button variant="outline" full onClick={() => setShowAll((current) => !current)}>
            {showAll ? 'Ver menos kits' : 'Ver más kits'}
          </Button>
        )}
      </section>
    </>
  );
}
