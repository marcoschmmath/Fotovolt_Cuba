import { useState } from 'react';
import { datasheet, offersFor, SHOWCASE, type Offer, type ShowcaseItem, type ShowcaseKind } from '../domain/catalog/showcase';
import { PUBLIC_INSTALLER_CONTACT, telHref, whatsappHref } from '../domain/config/installerContact';
import { Button, Toast, useClipboard } from '../ui/components';
import { Icon, type IconName } from '../ui/icons';

const KINDS: Array<{ kind: ShowcaseKind; label: string; icon: IconName }> = [
  { kind: 'panel', label: 'Paneles', icon: 'sun' },
  { kind: 'battery', label: 'Baterías', icon: 'battery' },
  { kind: 'inverter', label: 'Inversores', icon: 'inverter' },
];

const money = (offer: Offer) => `${offer.price.toLocaleString('es-CU')} ${offer.currency}`;
const day = (iso: string) => iso.split('-').reverse().join('/');

const writeToMe = (message: string) =>
  window.open(whatsappHref(PUBLIC_INSTALLER_CONTACT.phone, message), '_blank', 'noopener,noreferrer');

/** Catálogo público: se consulta sin casa, sin cuenta y sin tocar los datos guardados. */
export function Showcase({ navigate, itemId }: { navigate: (path: string) => void; itemId?: string }) {
  const [kind, setKind] = useState<ShowcaseKind>('panel');
  const [query, setQuery] = useState('');

  const selected = SHOWCASE.find((item) => item.id === itemId);
  if (selected) return <Detail item={selected} />;

  const search = query.trim().toLowerCase();
  const items = SHOWCASE.filter((item) =>
    search ? `${item.brand} ${item.model}`.toLowerCase().includes(search) : item.kind === kind,
  );

  return (
    <div className="stack showcase">
      <header className="screen-head">
        <h1>Equipos solares</h1>
        <p>Compara características y precios antes de comprar.</p>
      </header>

      <input
        className="text-field showcase__search"
        type="search"
        aria-label="Buscar por marca o modelo"
        placeholder="Buscar por marca o modelo"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />

      {!search && (
        <div className="segmented" role="group" aria-label="Tipo de equipo">
          {KINDS.map((option) => (
            <button type="button" key={option.kind} className={kind === option.kind ? 'is-active' : ''} aria-pressed={kind === option.kind} onClick={() => setKind(option.kind)}>
              {option.label}
            </button>
          ))}
        </div>
      )}

      {items.length === 0 ? (
        <p className="field__hint">No hay equipos que coincidan. Prueba con otra marca o modelo.</p>
      ) : (
        <ul className="showcase__list">
          {items.map((item) => {
            const sheet = datasheet(item);
            const offer = offersFor(item.id)[0];
            return (
              <li key={item.id}>
                <button type="button" className="showcase__card" onClick={() => navigate(`/equipos?id=${item.id}`)}>
                  <span className="icon-tile"><Icon name={KINDS.find((k) => k.kind === item.kind)!.icon} size={20} /></span>
                  <span className="showcase__name">
                    <strong>{item.brand}</strong>
                    <span>{item.model}</span>
                    <small>{sheet.rows.slice(0, 2).map((row) => row.value).join(' · ')}</small>
                    <span className="showcase__meta">
                      {offer ? <b>{money(offer)}</b> : <small>Sin precio publicado</small>}
                      {sheet.missing.length > 0 && <span className="showcase__flag">Ficha incompleta</span>}
                    </span>
                  </span>
                  <Icon name="chevron" size={18} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <section className="block">
        <h2>¿Vendes equipos?</h2>
        <p className="field__hint">Publica tus precios aquí. Escríbeme, reviso la ficha técnica y los añado.</p>
        <Button icon="whatsapp" onClick={() => writeToMe('Hola, vendo equipos solares y quiero publicar mis precios en Fotovolt Cuba. Equipos y precios:')}>
          Publicar mis precios
        </Button>
      </section>
    </div>
  );
}

function Detail({ item }: { item: ShowcaseItem }) {
  const clipboard = useClipboard();
  const { rows, missing } = datasheet(item);
  const offers = offersFor(item.id);
  const name = `${item.brand} ${item.model}`;

  return (
    <div className="stack showcase-detail">
      <header className="screen-head">
        <h1>{item.brand}</h1>
        <p>{item.model}</p>
      </header>

      {missing.length > 0 && (
        <section className="check check--warn">
          <h2>Ficha incompleta</h2>
          <p>Todavía falta:</p>
          <ul>{missing.map((label) => <li key={label}>{label}</li>)}</ul>
          <Button icon="whatsapp" onClick={() => writeToMe(`Hola, quiero ayudar a completar la ficha de ${name}. Faltan estos datos: ${missing.join(', ')}.`)}>
            Enviar los datos que faltan
          </Button>
        </section>
      )}

      <section className="block">
        <h2>Características</h2>
        {rows.length > 0 ? (
          <dl className="spec-list">
            {rows.map((row) => (
              <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>
            ))}
          </dl>
        ) : (
          <p className="field__hint">Todavía no hay datos de este equipo.</p>
        )}
        {item.sourceUrl && <a className="source-link" href={item.sourceUrl} target="_blank" rel="noreferrer">Ver ficha técnica del fabricante</a>}
        {item.note && <p className="field__hint">{item.note}</p>}
      </section>

      <section className="block">
        <h2>Precios</h2>
        {offers.length === 0 ? (
          <p className="field__hint">Ningún vendedor ha publicado precio todavía.</p>
        ) : (
          <>
            <ul className="offer-list">
              {offers.map((offer) => (
                <li key={`${offer.seller}-${offer.date}-${offer.price}`}>
                  <strong>{money(offer)}</strong>
                  <span>{offer.seller}{offer.details ? `. ${offer.details}` : ''}</span>
                  <small>Precio del {day(offer.date)}</small>
                  {offer.phone && (
                    <span className="link-row">
                      <a className="source-link" href={whatsappHref(offer.phone, `Hola, vi en Fotovolt Cuba el precio de ${name}. ¿Sigue disponible?`)} target="_blank" rel="noreferrer">WhatsApp</a>
                      <a className="source-link" href={telHref(offer.phone)}>Llamar</a>
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <p className="field__hint">Los precios los informa cada vendedor y pueden haber cambiado. Confírmalos antes de pagar.</p>
          </>
        )}
        <Button variant="quiet" icon="whatsapp" onClick={() => writeToMe(`Hola, quiero publicar mi precio de ${name}:`)}>Vendo este equipo</Button>
      </section>

      <Button icon="share" variant="quiet" onClick={() => clipboard.copy(window.location.href)}>Copiar enlace de este equipo</Button>
      <Button icon="phone" onClick={() => writeToMe(`Hola, quisiera asesoría sobre ${name}.`)}>Consultar al instalador</Button>
      <Toast message={clipboard.message} tone={clipboard.error ? 'error' : 'info'} />
    </div>
  );
}
