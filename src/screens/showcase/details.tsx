import { datasheet, offersFor, type Offer, type ShowcaseItem } from '../../domain/catalog/showcase';
import { provinceName } from '../../domain/geography/provinces';
import { kitsForEquipment, SHOWCASE_EXPLANATIONS, SHOWCASE_FEATURED, type ShowcaseKit } from '../../domain/catalog/showcaseMerchandising';
import { telHref, whatsappHref } from '../../domain/config/installerContact';
import { learnPath } from '../../domain/learn/topics';
import { Button, fmt, Toast, useClipboard } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { CatalogLink, ContactLink, equipmentPath, EquipmentMedia, KINDS, kitPath } from './presentation';

export const money = (offer: Offer) => offer.price === undefined ? 'Precio a consultar' : `${offer.price.toLocaleString('es-CU')} ${offer.currency}`;
const day = (iso: string) => iso.split('-').reverse().join('/');

type Navigate = (path: string) => void;

export function EquipmentDetail({ item, offers, navigate, explain, canAddToKit = false, isAddedToKit = false, onAddToKit, readOnly = false, returnPath }: { item: ShowcaseItem; offers: readonly Offer[]; navigate: Navigate; explain?: boolean; canAddToKit?: boolean; isAddedToKit?: boolean; onAddToKit?: () => void; readOnly?: boolean; returnPath?: string }) {
  const clipboard = useClipboard();
  const { rows, missing } = datasheet(item);
  const name = `${item.brand} ${item.model}`;
  const explanation = SHOWCASE_EXPLANATIONS[item.kind];
  const featured = SHOWCASE_FEATURED.find(({ equipmentId }) => equipmentId === item.id);
  const kits = kitsForEquipment(item.id);
  const currentEquipmentPath = equipmentPath(item.id, explain, readOnly ? returnPath : undefined);
  const intro = (
    <header className="showcase__product">
      <EquipmentMedia item={item} eager />
      <div className="showcase__product-copy">
        <span className="showcase__eyebrow">{KINDS[item.kind].singular}</span>
        <h1>{name}</h1>
        <p>{featured?.description ?? explanation.description}</p>
        {rows.length > 0 && <dl className="showcase__facts">
          {rows.slice(0, 3).map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>}
        <div className="showcase__product-actions">
          <ContactLink message={`Hola, vi el equipo ${name} en Fotovolt Cuba. ¿Me puedes orientar sobre disponibilidad y si encaja con mi vivienda?`}>Consultar este equipo</ContactLink>
          {!readOnly && <>
            <Button icon="plus" variant="outline" disabled={!canAddToKit || !onAddToKit} onClick={onAddToKit}>
              {isAddedToKit ? 'En tu kit' : 'Añadir al kit personalizado'}
            </Button>
            {!canAddToKit && <small className="field__hint">Este modelo todavía no tiene una ficha técnica utilizable para comprobar un kit.</small>}
          </>}
        </div>
      </div>
    </header>
  );
  const how = (
    <section className="block showcase__how" aria-labelledby="equipment-how">
      {explain && <span className="showcase__eyebrow">{name}</span>}
      {explain ? <h1 id="equipment-how">Cómo funciona</h1> : <h2 id="equipment-how">Cómo funciona</h2>}
      <p>{explanation.description}</p>
      <p><strong>Por ejemplo:</strong> {explanation.example}</p>
      <CatalogLink className="source-link" to={learnPath('sistema', currentEquipmentPath)} navigate={navigate}>Aprender cómo se conectan los equipos</CatalogLink>
      {explain && <CatalogLink className="btn btn--quiet" to={equipmentPath(item.id, false, readOnly ? returnPath : undefined)} navigate={navigate}>Ver ficha, fotos y precios</CatalogLink>}
    </section>
  );
  const related = kits.length > 0 && (
    <section className="block showcase__related">
      <span className="showcase__eyebrow"><Icon name="layers" size={18} /> Kits compatibles</span>
      <h2>Kits con este equipo</h2>
      {kits.map((kit) => <CatalogLink className="btn btn--primary" key={kit.id} to={kitPath(kit.id)} navigate={navigate}>Ver el kit: {kit.title} <Icon name="chevron" size={18} /></CatalogLink>)}
    </section>
  );

  return <div className={`stack showcase-detail ${readOnly ? 'showcase-detail--kit-readonly' : ''}`}>
    {readOnly && returnPath && (
      <CatalogLink className="showcase-detail__return" to={returnPath} navigate={navigate}>
        Volver al resultado del kit
      </CatalogLink>
    )}
    {explain ? <>{how}{related}</> : <>{intro}{related}{how}</>}
    {!explain && <>
      {item.provisionalSpecs && <section className="check check--warn">
        <h2>Datos técnicos provisionales</h2>
        <p>Completamos campos ausentes con valores orientativos para poder comparar los equipos durante las pruebas. No constituyen una ficha confirmada del modelo anunciado ni sirven para validar una instalación.</p>
        {!item.sourceUrl && <p>No se encontró una ficha exacta del fabricante para esta publicación. La tensión, química, corrientes y límites del BMS mostrados son hipótesis de trabajo.</p>}
        <p>Antes de comprar o conectar el equipo, confirma la etiqueta/SKU, tensión y fases de salida, límites de carga y descarga, compatibilidad BMS y especificaciones con el fabricante o vendedor.</p>
      </section>}
      {missing.length > 0 && <section className="check check--warn">
        <h2>Ficha incompleta</h2>
        <p>Todavía falta:</p>
        <ul>{missing.map((label) => <li key={label}>{label}</li>)}</ul>
        <ContactLink variant="quiet" message={`Hola, quiero ayudar a completar la ficha de ${name}. Faltan estos datos: ${missing.join(', ')}.`}>Enviar los datos que faltan</ContactLink>
      </section>}
      <section className="block">
        <h2>Características</h2>
        {rows.length > 0 ? <dl className="spec-list">
          {rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
        </dl> : <p className="field__hint">Todavía no hay datos de este equipo.</p>}
        {item.sourceUrl && <a className="source-link" href={item.sourceUrl} target="_blank" rel="noreferrer">Ver ficha técnica del fabricante</a>}
        {item.note && <p className="field__hint">{item.note}</p>}
      </section>
      <EquipmentOffers id={item.id} name={name} offers={offers} />
      <Button icon="share" variant="quiet" onClick={() => clipboard.copy(window.location.href)}>Copiar enlace de este equipo</Button>
      <Toast message={clipboard.message} tone={clipboard.error ? 'error' : 'info'} />
    </>}
  </div>;
}

function EquipmentOffers({ id, name, offers: commercialOffers }: { id: string; name: string; offers: readonly Offer[] }) {
  const offers = offersFor(id, [...commercialOffers]);
  return <section className="block">
    <h2>Precios</h2>
    {offers.length === 0 ? <p className="field__hint">Ningún vendedor ha publicado precio todavía.</p> : <>
      <ul className="offer-list">
        {offers.map((offer) => <li key={offer.id ?? `${offer.seller}-${offer.date}-${offer.price}-${offer.provinces.join('-')}`}>
          <strong>{money(offer)}</strong>
          <span>{offer.seller}{offer.details ? `. ${offer.details}` : ''}</span>
          {offer.provinces.length > 0 && (
            <small>Precio válido para {offer.provinces.map(provinceName).join(', ')}</small>
          )}
          {offer.isTestData && <small>Dato de prueba: la provincia asignada no confirma existencias ni disponibilidad real.</small>}
          <small>{offer.price === undefined
            ? 'Precio no publicado'
            : offer.date ? `Precio del ${day(offer.date)}` : 'Fecha del precio no indicada'}</small>
          {offer.phone && <span className="link-row">
            <a className="source-link" href={whatsappHref(offer.phone, `Hola, vi en Fotovolt Cuba el precio de ${name}. ¿Sigue disponible?`)} target="_blank" rel="noreferrer">WhatsApp</a>
            <a className="source-link" href={telHref(offer.phone)}>Llamar</a>
          </span>}
        </li>)}
      </ul>
      <p className="field__hint">Los precios los informa cada vendedor y pueden haber cambiado. Confírmalos antes de pagar.</p>
    </>}
    <ContactLink variant="quiet" message={`Hola, quiero publicar mi precio de ${name}:`}>Vendo este equipo</ContactLink>
  </section>;
}

export function KitDetail({ kit, navigate }: { kit: ShowcaseKit; navigate: Navigate }) {
  const parts = [
    { ...kit.panel, kind: 'panel' as const, count: kit.panelCount, stat: `${fmt(kit.panel.powerW * kit.panelCount / 1000, 2)} kWp de paneles` },
    { ...kit.inverter, kind: 'inverter' as const, count: 1, stat: `${fmt(kit.inverter.ratedW / 1000)} kW nominales del inversor` },
    { ...kit.battery, kind: 'battery' as const, count: kit.batteryCount, stat: `${fmt(kit.battery.nominalKwh * kit.batteryCount, 2)} kWh nominales` },
  ];
  const models = parts.map(({ count, brand, model }) => `${count} × ${brand} ${model}`).join('; ');
  return <div className="stack showcase-detail">
    <header className="showcase__intro showcase__intro--kit">
      <span className="showcase__eyebrow"><Icon name="layers" size={18} /> Kit de ejemplo · {kit.voltage === 'both' ? '110 y 220 V' : `${kit.voltage} V`}</span>
      <h1>{kit.title}</h1>
      <p>{kit.description}</p>
      <p>No está dimensionado para tu vivienda. Pide una valoración antes de comprar.</p>
    </header>
    <section className="block" aria-labelledby="kit-parts">
      <h2 id="kit-parts">Los equipos del kit</h2>
      <ul className="showcase__parts">
        {parts.map((part) => <li key={part.id}>
          <CatalogLink to={equipmentPath(part.id)} navigate={navigate}>
            <span className="icon-tile"><Icon name={KINDS[part.kind].icon} size={20} /></span>
            <span><strong>{part.count} × {part.brand} {part.model}</strong><small>{part.stat}</small></span>
            <Icon name="chevron" size={18} />
          </CatalogLink>
        </li>)}
      </ul>
    </section>
    <section className="block showcase__how">
      <h2>Qué confirmar antes de comprar</h2>
      <ul>{kit.checks.map((check) => <li key={check}>{check}</li>)}</ul>
      <p>La instalación también requiere protecciones, cableado y estructura dimensionados para el sitio.</p>
    </section>
    <ContactLink message={`Hola, vi el kit de ejemplo «${kit.title}» en Fotovolt Cuba (${models}). ¿Me puedes ayudar a evaluar si me sirve y cotizar la instalación?`}>Consultar este kit por WhatsApp</ContactLink>
  </div>;
}
