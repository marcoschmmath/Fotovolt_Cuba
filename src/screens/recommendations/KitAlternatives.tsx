import { useEffect, useState } from 'react';
import { alternativeSearch, type KitChoice } from '../../domain/recommender/alternatives';
import { kitKey } from '../../domain/recommender/groups';
import type { CatalogInput } from '../../domain/recommender/recommend';
import type { HouseholdProfile } from '../../domain/household/types';
import { systemParams } from '../../domain/system/types';
import { KitCard } from './KitCard';

export function KitAlternatives({ household, panels, batteries, inverters, main, omittedKeys, onSelect }: CatalogInput & {
  household: HouseholdProfile;
  main: KitChoice;
  omittedKeys: readonly string[];
  onSelect: (choice: KitChoice) => void;
}) {
  const [alternatives, setAlternatives] = useState<KitChoice[] | null>(null);
  const { kit, tier } = main;

  useEffect(() => {
    setAlternatives(null);
    const search = alternativeSearch(household, { panels, batteries, inverters }, systemParams(),
      { kit, tier }, new Set(omittedKeys));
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
  }, [household, panels, batteries, inverters, kit, tier, omittedKeys]);

  return (
    <>
      <section className="rec-kit-section" aria-labelledby="rec-kit-alternatives-title">
        <header className="rec-kit-section__header">
          <div>
            <h2 id="rec-kit-alternatives-title">Alternativas de tamaño similar</h2>
            <p>{alternatives?.length
              ? 'Para los mismos consumos que el kit principal, con otras combinaciones de equipos.'
              : alternatives
                ? 'No encontramos otras configuraciones de capacidad similar en tu catálogo.'
                : 'Buscando otras combinaciones de equipos…'}</p>
          </div>
          {alternatives && <span className="rec-kit-section__count">{alternatives.length} opciones</span>}
        </header>
        {alternatives && alternatives.length > 0 && (
          <ul className="rec-kit-list">
            {alternatives.map((choice, index) => (
              <li key={kitKey(choice.kit)}>
                <KitCard kit={choice.kit} title={`Alternativa ${index + 1}`}
                  description={`${choice.kit.inverter.brand} ${choice.kit.inverter.model}`}
                  onSelect={() => onSelect(choice)} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className={alternatives === null ? 'field__hint' : 'sr-only'} role="status">
        {alternatives === null ? 'Buscando alternativas en tu catálogo…' :
          alternatives.length ? `Alternativas encontradas: ${alternatives.length}.` : 'No se encontraron alternativas de tamaño similar.'}
      </p>
    </>
  );
}
