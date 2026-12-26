import { useState } from 'react';
import { useApp } from '../app/AppContext';
import { availableProvincesForItem, datasheet, offersFor, SHOWCASE, OFFERS, type Offer, type ShowcaseItem, type ShowcaseKind } from '../domain/catalog/showcase';
import { provinceName } from '../domain/geography/provinces';
import { SHOWCASE_FEATURED, SHOWCASE_KITS } from '../domain/catalog/showcaseMerchandising';
import { createCustomKitInstallation, type CustomKitSelection } from '../domain/catalog/customKit';
import { kitPrices } from '../domain/recommender/kitPrice';
import type { Kit } from '../domain/recommender/meets';
import { ProvinceSelector } from '../ui/ProvinceSelector';
import { Icon } from '../ui/icons';
import { EquipmentDetail, KitDetail, money } from './showcase/details';
import { CatalogLink, ContactLink, equipmentPath, EquipmentMedia, KINDS, kitPath } from './showcase/presentation';
import './showcase/showcase.css';

interface ShowcaseCartState {
  panelId: string | null;
  panelCount: number;
  batteryId: string | null;
  batteryCount: number;
  inverterId: string | null;
  powerStationId: string | null;
}

const EMPTY_CART: ShowcaseCartState = {
  panelId: null,
  panelCount: 1,
  batteryId: null,
  batteryCount: 1,
  inverterId: null,
  powerStationId: null,
};

function canAddToCustomKit(item: ShowcaseItem, state: ReturnType<typeof useApp>['state']): boolean {
  if (item.kind === 'panel') return state.panels.some((candidate) => candidate.id === item.id);
  if (item.kind === 'battery') return state.batteries.some((candidate) => candidate.id === item.id);
  if (item.kind === 'inverter') return state.inverters.some((candidate) => candidate.id === item.id);
  return state.powerStations.some((candidate) => candidate.id === item.id);
}

function cartKit(state: ReturnType<typeof useApp>['state'], cart: ShowcaseCartState): Kit | null {
  const panel = state.panels.find((item) => item.id === cart.panelId);
  const powerStation = cart.powerStationId
    ? state.powerStations.find((item) => item.id === cart.powerStationId)
    : undefined;
  const battery = powerStation?.battery ?? state.batteries.find((item) => item.id === cart.batteryId);
  const inverter = powerStation?.inverter ?? state.inverters.find((item) => item.id === cart.inverterId);
  if (!panel || !battery || !inverter) return null;
  return {
    panel,
    panelCount: cart.panelCount,
    battery,
    batteryCount: powerStation ? 1 : cart.batteryCount,
    inverter,
    ...(powerStation ? { powerStation } : {}),
  };
}

function selectionFromCart(cart: ShowcaseCartState): CustomKitSelection | null {
  if (!cart.panelId) return null;
  if (cart.powerStationId) {
    return { panelId: cart.panelId, panelCount: cart.panelCount, powerStationId: cart.powerStationId };
  }
  if (!cart.batteryId || !cart.inverterId) return null;
  return {
    panelId: cart.panelId,
    panelCount: cart.panelCount,
    batteryId: cart.batteryId,
    batteryCount: cart.batteryCount,
    inverterId: cart.inverterId,
  };
}

function cartFromSelection(selection: CustomKitSelection | null | undefined): ShowcaseCartState {
  if (!selection) return EMPTY_CART;
  return {
    panelId: selection.panelId,
    panelCount: selection.panelCount,
    batteryId: selection.batteryId ?? null,
    batteryCount: selection.batteryCount ?? 1,
    inverterId: selection.inverterId ?? null,
    powerStationId: selection.powerStationId ?? null,
  };
}

function CustomKitCart({
  state,
  cart,
  householdId,
  message,
  onCart,
  onHousehold,
  onContinue,
  onProvince,
}: {
  state: ReturnType<typeof useApp>['state'];
  cart: ShowcaseCartState;
  householdId: string;
  message: string;
  onCart: (next: ShowcaseCartState) => void;
  onHousehold: (id: string) => void;
  onContinue: () => void;
  onProvince: (province: ReturnType<typeof useApp>['state']['province']) => void;
}) {
  const panel = state.panels.find((item) => item.id === cart.panelId);
  const battery = state.batteries.find((item) => item.id === cart.batteryId);
  const inverter = state.inverters.find((item) => item.id === cart.inverterId);
  const station = state.powerStations.find((item) => item.id === cart.powerStationId);
  const complete = Boolean(panel && (station || (battery && inverter)));
  const progress = (panel ? 1 : 0) + (station ? 2 : (battery ? 1 : 0) + (inverter ? 1 : 0));
  const kit = complete ? cartKit(state, cart) : null;
  const selectedProvince = state.province;
  const offers = selectedProvince
    ? [...OFFERS, ...state.offers].filter((offer) => offer.provinces.includes(selectedProvince))
    : [];
  const prices = kit ? kitPrices(kit, offers) : [];
  const name = (item?: { brand: string; model: string }) => item ? `${item.brand} ${item.model}` : 'Todavía no seleccionado';

  return (
    <section className="showcase-cart" aria-labelledby="showcase-cart-title">
      <div className="showcase-cart__head">
        <div>
          <span className="showcase__eyebrow"><Icon name="layers" size={17} /> Tu selección</span>
          <h2 id="showcase-cart-title">Arma tu kit personalizado</h2>
          <p>Elige paneles y batería con inversor, o una estación.</p>
        </div>
        <strong className="showcase-cart__progress">{progress}/3</strong>
      </div>

      <div className="showcase-cart__slots">
        <article className={panel ? 'is-selected' : ''}>
          <span>Panel solar</span>
          <strong>{name(panel)}</strong>
          {panel && <small>{cart.panelCount} × {panel.powerW.toLocaleString('es-CU')} W</small>}
          <div className="showcase-cart__quantity">
            <button type="button" aria-label="Disminuir cantidad de paneles" disabled={!panel || cart.panelCount <= 1} onClick={() => onCart({ ...cart, panelCount: Math.max(1, cart.panelCount - 1) })}>−</button>
            <span>{cart.panelCount}</span>
            <button type="button" aria-label="Aumentar cantidad de paneles" disabled={!panel || cart.panelCount >= 30} onClick={() => onCart({ ...cart, panelCount: Math.min(30, cart.panelCount + 1) })}>+</button>
          </div>
        </article>
        <article className={(battery || station) ? 'is-selected' : ''}>
          <span>Batería</span>
          <strong>{station ? `${station.brand} ${station.model} · integrada` : name(battery)}</strong>
          {battery && <small>{cart.batteryCount} × {battery.nominalKwh.toLocaleString('es-CU')} kWh</small>}
          {station && <small>Incluida en la estación de energía</small>}
          {battery && <div className="showcase-cart__quantity">
            <button type="button" aria-label="Disminuir cantidad de baterías" disabled={cart.batteryCount <= 1} onClick={() => onCart({ ...cart, batteryCount: Math.max(1, cart.batteryCount - 1) })}>−</button>
            <span>{cart.batteryCount}</span>
            <button type="button" aria-label="Aumentar cantidad de baterías" disabled={cart.batteryCount >= 5} onClick={() => onCart({ ...cart, batteryCount: Math.min(5, cart.batteryCount + 1) })}>+</button>
          </div>}
        </article>
        <article className={(inverter || station) ? 'is-selected' : ''}>
          <span>Inversor</span>
          <strong>{station ? `${station.brand} ${station.model} · integrado` : name(inverter)}</strong>
          {inverter && <small>{inverter.ratedW.toLocaleString('es-CU')} W nominales</small>}
          {station && <small>Incluido en la estación de energía</small>}
          {!inverter && !station && <small>{SHOWCASE.some((item) => item.kind === 'inverter') ? 'Elige un inversor.' : 'No hay inversores disponibles ahora. Puedes elegir una estación.'}</small>}
        </article>
      </div>

      <div className="showcase-cart__settings">
        <ProvinceSelector id="showcase-kit-province" value={state.province} onChange={onProvince} label="Provincia para consultar precios" compact />
        {state.households.length > 0 ? (
          <label className="showcase-cart__house">
            <span>¿Para qué casa quieres comprobarlo?</span>
            <select value={householdId} onChange={(event) => onHousehold(event.currentTarget.value)}>
              <option value="">Crear una casa nueva para esta comprobación</option>
              {state.households.map((house) => <option key={house.id} value={house.id}>{house.name}</option>)}
            </select>
          </label>
        ) : (
          <p className="showcase-cart__new-house">Crearemos una casa nueva con lo básico marcado. Podrás cambiarlo.</p>
        )}
      </div>

      {complete && (
        <div className="showcase-cart__price" aria-live="polite">
          <strong>Precio estimado de los equipos</strong>
          {prices.length > 0 ? prices.map((price) => (
            <div className="showcase-cart__price-option" key={price.currency}>
              <span>{price.currency}</span>
              <strong>{price.amount.toLocaleString('es-CU', { maximumFractionDigits: 2 })}</strong>
              <small>{price.sellers.join(' · ')}</small>
            </div>
          )) : (
            <small>{state.province
              ? 'No hay precios publicados para todos los componentes en una misma moneda y provincia.'
              : 'Selecciona una provincia para calcular el total con las ofertas registradas.'}</small>
          )}
          {prices.length > 0 && <small>El total puede combinar vendedores. Confirma vigencia y existencias antes de comprar.</small>}
        </div>
      )}

      {message && <p className="showcase-cart__message" role="status">{message}</p>}
      <div className="showcase-cart__footer">
        <span>{complete ? 'Kit completo: ya puedes comprobarlo.' : 'Selecciona paneles, batería e inversor para continuar.'}</span>
        <button type="button" className="btn btn--primary" disabled={!complete} onClick={onContinue}>
          Comprobar mi kit <Icon name="chevron" size={18} />
        </button>
      </div>
    </section>
  );
}

/** Catálogo público: la cesta vive mientras se exploran fichas y modelos. */
export function Showcase({ navigate, itemId, kitId, explain, initialCustomKit, readOnly = false, returnPath }: {
  navigate: (path: string) => void;
  itemId?: string;
  kitId?: string;
  explain?: boolean;
  initialCustomKit?: CustomKitSelection;
  readOnly?: boolean;
  returnPath?: string;
}) {
  const { state, patch, setKitCheckResult, customKitSelection, setCustomKitSelection } = useApp();
  const commercialOffers = [...OFFERS, ...state.offers];
  const [kind, setKind] = useState<ShowcaseKind | 'all'>('all');
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<ShowcaseCartState>(() => cartFromSelection(customKitSelection ?? initialCustomKit));
  const [householdId, setHouseholdId] = useState(() =>
    state.households.some((house) => house.id === state.activeHouseholdId) ? state.activeHouseholdId : '',
  );
  const [cartMessage, setCartMessage] = useState('');

  const canAdd = (item: ShowcaseItem) => canAddToCustomKit(item, state);
  const isSelected = (item: ShowcaseItem) =>
    item.kind === 'panel' ? cart.panelId === item.id
      : item.kind === 'battery' ? cart.batteryId === item.id
        : item.kind === 'inverter' ? cart.inverterId === item.id
          : cart.powerStationId === item.id;

  const addToCart = (item: ShowcaseItem) => {
    if (!canAdd(item)) {
      setCartMessage('Este anuncio todavía no tiene una ficha técnica utilizable para comprobar un kit.');
      return;
    }
    const next = item.kind === 'panel'
      ? { ...cart, panelId: item.id }
      : item.kind === 'battery'
        ? { ...cart, batteryId: item.id, powerStationId: null }
        : item.kind === 'inverter'
          ? { ...cart, inverterId: item.id, powerStationId: null }
          : { ...cart, batteryId: null, inverterId: null, powerStationId: item.id, batteryCount: 1 };
    setCart(next);
    setCustomKitSelection(selectionFromCart(next));
    setCartMessage(`${item.brand} ${item.model} se añadió a tu kit.`);
  };

  const continueToCheck = () => {
    const selection = selectionFromCart(cart);
    if (!selection) return;
    if (householdId && state.households.some((house) => house.id === householdId)) {
      const system = createCustomKitInstallation(state, householdId, selection);
      if (!system) {
        setCartMessage('No pudimos preparar la instalación con estos modelos. Revisa la selección e inténtalo de nuevo.');
        return;
      }
      patch((current) => ({
        installations: [...current.installations, system],
        activeHouseholdId: householdId,
        activeInstallationId: system.id,
      }));
      setKitCheckResult(null);
      setCustomKitSelection(null);
      navigate(`/resultado-kit?id=${encodeURIComponent(system.id)}&desde=${encodeURIComponent('/equipos')}`);
      return;
    }

    const params = new URLSearchParams({
      nuevo: 'kit',
      kitcustom: '1',
      kitpanel: selection.panelId,
      kitpanelcount: String(selection.panelCount),
    });
    if (selection.powerStationId) {
      params.set('kitstation', selection.powerStationId);
    } else {
      params.set('kitbattery', selection.batteryId ?? '');
      params.set('kitbatterycount', String(selection.batteryCount ?? 1));
      params.set('kitinverter', selection.inverterId ?? '');
    }
    navigate(`/hogar?${params.toString()}`);
  };

  const updateCart = (next: ShowcaseCartState) => {
    setCart(next);
    setCustomKitSelection(selectionFromCart(next));
  };

  const cartProps = {
    state,
    cart,
    householdId,
    message: cartMessage,
    onCart: updateCart,
    onHousehold: setHouseholdId,
    onContinue: continueToCheck,
    onProvince: (province: typeof state.province) => patch({ province }),
  };

  if (kitId !== undefined || itemId !== undefined) {
    const kit = SHOWCASE_KITS.find((entry) => entry.id === kitId);
    const item = itemId
      ? (() => {
          // El estado guardado es la fuente de verdad: una ficha editada debe
          // mostrar los mismos valores que se usaron al comprobar el kit.
          const panel = state.panels.find((entry) => entry.id === itemId);
          if (panel) return { ...panel, kind: 'panel' as const };
          const battery = state.batteries.find((entry) => entry.id === itemId);
          if (battery) return { ...battery, kind: 'battery' as const };
          const inverter = state.inverters.find((entry) => entry.id === itemId);
          if (inverter) return { ...inverter, kind: 'inverter' as const };
          const station = state.powerStations.find((entry) => entry.id === itemId);
          if (station) return { ...station, kind: 'powerStation' as const };
          return SHOWCASE.find((entry) => entry.id === itemId);
        })()
      : undefined;
    if (kit) return <div className="stack showcase"><CustomKitCart {...cartProps} /><KitDetail kit={kit} navigate={navigate} /></div>;
    if (item && kitId === undefined) return (
      <div className={`stack showcase ${readOnly ? 'showcase--kit-equipment' : ''}`}>
        {!readOnly && <CustomKitCart {...cartProps} />}
        <EquipmentDetail
          key={`${item.id}-${explain}-${readOnly}`}
          item={item}
          offers={commercialOffers}
          navigate={navigate}
          explain={explain}
          readOnly={readOnly}
          returnPath={returnPath}
          canAddToKit={!readOnly && canAdd(item)}
          isAddedToKit={isSelected(item)}
          onAddToKit={readOnly ? undefined : () => addToCart(item)}
        />
      </div>
    );
    return <div className="stack showcase">
      <CustomKitCart {...cartProps} />
      <section className="stack showcase-detail">
        <h1>No encontramos {kitId === undefined ? 'el equipo' : 'el kit'}</h1>
        <p>Puede que el enlace haya cambiado. Consulta el catálogo para ver los modelos actuales.</p>
        <CatalogLink to="/equipos" navigate={navigate} className="btn btn--primary">Volver al catálogo</CatalogLink>
      </section>
    </div>;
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

      <CustomKitCart {...cartProps} />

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
                    <button type="button" data-add-kit={item.id} className="btn btn--outline" disabled={!canAdd(item)} onClick={() => addToCart(item)}>
                      <Icon name="plus" size={17} /> {isSelected(item) ? 'En tu kit' : 'Añadir al kit'}
                    </button>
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
            {items.map((item) => (
              <li key={item.id}>
                <EquipmentCard
                  item={item}
                  offers={commercialOffers}
                  navigate={navigate}
                  canAddToKit={canAdd(item)}
                  isAddedToKit={isSelected(item)}
                  onAddToKit={() => addToCart(item)}
                />
              </li>
            ))}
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

function EquipmentCard({
  item,
  offers: commercialOffers,
  navigate,
  canAddToKit,
  isAddedToKit,
  onAddToKit,
}: {
  item: ShowcaseItem;
  offers: readonly Offer[];
  navigate: (path: string) => void;
  canAddToKit: boolean;
  isAddedToKit: boolean;
  onAddToKit: () => void;
}) {
  const sheet = datasheet(item);
  const offers = offersFor(item.id, [...commercialOffers]);
  // No se escoge un precio arbitrario si el equipo tiene ofertas de varios vendedores o provincias.
  const singleOffer = offers.length === 1 ? offers[0] : undefined;
  const availableIn = availableProvincesForItem(item.id, commercialOffers).map(provinceName);
  return (
    <article className="showcase__card">
      <CatalogLink className="showcase__card-main" to={equipmentPath(item.id)} navigate={navigate}>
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
      </CatalogLink>
      <div className="showcase__card-footer">
        <button type="button" data-add-kit={item.id} className="btn btn--outline" disabled={!canAddToKit} onClick={onAddToKit}>
          <Icon name="plus" size={16} /> {isAddedToKit ? 'En tu kit' : item.kind === 'powerStation' ? 'Añadir estación al kit' : 'Añadir al kit'}
        </button>
        {!canAddToKit && <small>Ficha técnica no disponible para comprobar este modelo.</small>}
      </div>
    </article>
  );
}
