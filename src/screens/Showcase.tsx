import { useState } from 'react';
import { useApp } from '../app/AppContext';
import { availableProvincesForItem, datasheet, offersFor, SHOWCASE, OFFERS, type Offer, type ShowcaseItem, type ShowcaseKind } from '../domain/catalog/showcase';
import { provinceName } from '../domain/geography/provinces';
import { SHOWCASE_FEATURED, SHOWCASE_KITS } from '../domain/catalog/showcaseMerchandising';
import { Icon } from '../ui/icons';
import { EquipmentDetail, KitDetail, money } from './showcase/details';
import { CatalogLink, ContactLink, equipmentPath, EquipmentMedia, KINDS, kitPath } from './showcase/presentation';
import './showcase/showcase.css';

/** Catálogo público: se consulta sin casa, sin cuenta y sin tocar los datos guardados. */
export function Showcase({ navigate, itemId, kitId, explain }: {
  navigate: (path: string) => void;
  itemId?: string;
  kitId?: string;
  explain?: boolean;
}) {
  const { state } = useApp();
  const commercialOffers = [...OFFERS, ...state.offers];
  const [kind, setKind] = useState<ShowcaseKind | 'all'>('all');
  const [query, setQuery] = useState('');

  if (kitId !== undefined || itemId !== undefined) {
    const kit = SHOWCASE_KITS.find((entry) => entry.id === kitId);
    const item = SHOWCASE.find((entry) => entry.id === itemId);
    if (kit) return <KitDetail kit={kit} navigate={navigate} />;
    if (item && kitId === undefined) return <EquipmentDetail key={`${item.id}-${explain}`} item={item} offers={commercialOffers} navigate={navigate} explain={explain} />;
    return <section className="stack showcase-detail">
      <h1>No encontramos {kitId === undefined ? 'el equipo' : 'el kit'}</h1>
      <p>Puede que el enlace haya cambiado. Consulta el catálogo para ver los modelos actuales.</p>
      <CatalogLink to="/equipos" navigate={navigate} className="btn btn--primary">Volver al catálogo</CatalogLink>
    </section>;
  }

  const search = query.trim().toLowerCase();
  const items = SHOWCASE.filter((item) =>
    search ? `${item.brand} ${item.model}`.toLowerCase().includes(search) : kind === 'all' || item.kind === kind,
  );

  return (
    <div className="stack showcase">
      <header className="showcase__intro">
        <span className="showcase__eyebrow"><Icon name="sun" size={18} /> Catálogo solar</span>
        <h1>Equipa tu casa para el próximo apagón</h1>
        <p>Compara paneles, inversores, baterías y estaciones de energía. Estas últimas integran batería, inversor y controlador solar en un solo equipo.</p>
      </header>

      {SHOWCASE_FEATURED.length > 0 && (
        <section className="stack" aria-labelledby="showcase-featured-title">
          <h2 className="showcase__section-title" id="showcase-featured-title">Equipos que destacamos</h2>
          <div className="showcase__featured">
            {SHOWCASE_FEATURED.slice(0, 3).map((featured) => {
              const item = SHOWCASE.find(({ id }) => id === featured.equipmentId);
              if (!item) return null;
              return <article className="showcase__feature" key={item.id}>
                <EquipmentMedia item={item} eager />
                <div className="showcase__feature-copy">
                  <span className="showcase__eyebrow">{KINDS[item.kind].singular} destacado</span>
                  <h3>{featured.title}</h3>
                  <CatalogLink to={equipmentPath(item.id)} navigate={navigate} className="showcase__model">{item.brand} {item.model}</CatalogLink>
                  <p>{featured.description}</p>
                  <div className="showcase__actions">
                    <CatalogLink to={equipmentPath(item.id, true)} navigate={navigate} className="btn showcase__explain"><Icon name="info" size={18} /> Ver cómo funciona</CatalogLink>
                    {featured.kitId ? (
                      <CatalogLink to={kitPath(featured.kitId)} navigate={navigate} className="btn btn--primary">Ver el kit <Icon name="chevron" size={18} /></CatalogLink>
                    ) : (
                      <CatalogLink to={equipmentPath(item.id)} navigate={navigate} className="btn btn--primary">Ver ficha, fotos y precios <Icon name="chevron" size={18} /></CatalogLink>
                    )}
                  </div>
                </div>
              </article>;
            })}
          </div>
        </section>
      )}

      <section className="stack" aria-labelledby="showcase-catalog-title">
        <h2 className="showcase__section-title" id="showcase-catalog-title">Explora todos los equipos</h2>
        <input className="showcase__search" type="search" aria-label="Buscar por marca o modelo" placeholder="Buscar por marca o modelo" value={query} onChange={(event) => setQuery(event.target.value)} />
        {!search && <div className="showcase__filters" role="group" aria-label="Tipo de equipo">
          <button type="button" aria-pressed={kind === 'all'} onClick={() => setKind('all')}>Todos</button>
          {(Object.keys(KINDS) as ShowcaseKind[]).map((option) => (
            <button type="button" key={option} aria-pressed={kind === option} onClick={() => setKind(option)}>{KINDS[option].label}</button>
          ))}
        </div>}
        {items.length === 0 ? (
          <p className="field__hint" role="status">{kind === 'powerStation' && !search
            ? 'Aún no hay estaciones con ficha técnica verificada publicadas. Añadiremos modelos cuando podamos confirmar sus límites de batería, salida AC y entrada solar.'
            : 'No hay equipos que coincidan. Prueba con otra marca o modelo.'}</p>
        ) : (
          <ul className="showcase__list">
            {items.map((item) => <li key={item.id}><EquipmentCard item={item} offers={commercialOffers} navigate={navigate} /></li>)}
          </ul>
        )}
      </section>

      <section className="block">
        <h2>¿Vendes equipos?</h2>
        <p className="field__hint">Escríbenos para publicar tus precios en el catálogo.</p>
        <ContactLink variant="quiet" message="Hola, vendo equipos solares y quiero publicar mis precios en Fotovolt Cuba. Equipos y precios:">Publicar mis precios</ContactLink>
      </section>

      <section className="showcase__learn" aria-labelledby="showcase-learn-title">
        <div className="showcase__learn-mark" aria-hidden="true">
          <Icon name="spark" size={25} />
        </div>
        <div className="showcase__learn-copy">
          <span className="showcase__eyebrow">Aprendizaje solar</span>
          <h2 id="showcase-learn-title">Aprende sobre energía solar, paso a paso.</h2>
          <p>Descubre cómo funcionan los paneles, las baterías y los inversores, entiende el consumo de tu vivienda y aprende a interpretar una instalación fotovoltaica.</p>
        </div>
        <CatalogLink to="/aprender" navigate={navigate} className="btn btn--primary">
          Ir a Aprender <Icon name="chevron" size={18} />
        </CatalogLink>
      </section>
    </div>
  );
}

function EquipmentCard({ item, offers: commercialOffers, navigate }: { item: ShowcaseItem; offers: readonly Offer[]; navigate: (path: string) => void }) {
  const sheet = datasheet(item);
  const offers = offersFor(item.id, [...commercialOffers]);
  // No se escoge un precio arbitrario si el equipo tiene ofertas de varios vendedores o provincias.
  const singleOffer = offers.length === 1 ? offers[0] : undefined;
  const availableIn = availableProvincesForItem(item.id, commercialOffers).map(provinceName);
  return <CatalogLink className="showcase__card" to={equipmentPath(item.id)} navigate={navigate}>
    <EquipmentMedia item={item} />
    <div className="showcase__card-copy">
      <span className="showcase__eyebrow">{KINDS[item.kind].singular}</span>
      <h3>{item.brand} {item.model}</h3>
      <small>{sheet.rows.slice(0, 2).map((row) => row.value).join(' · ')}</small>
      <div className="showcase__meta">
        {offers.length > 1
          ? <small>{offers.length} ofertas · Ver vendedores y precios</small>
          : singleOffer?.price !== undefined
            ? <b>{money(singleOffer)}</b>
            : <small>{singleOffer ? 'Precio a consultar' : 'Sin precio publicado'}</small>}
        {singleOffer?.isTestData && <span className="showcase__flag">Disponibilidad de prueba</span>}
        {item.provisionalSpecs
          ? <span className="showcase__flag">Datos provisionales</span>
          : sheet.missing.length > 0 && <span className="showcase__flag">Ficha incompleta</span>}
      </div>
      {availableIn.length > 0 && (
        <small className="showcase__availability">Disponible en {availableIn.join(', ')}</small>
      )}
      <span className="showcase__card-action">Ver equipo <Icon name="chevron" size={16} /></span>
    </div>
  </CatalogLink>;
}
