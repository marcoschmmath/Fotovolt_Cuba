import type { CommercialKit } from '../../domain/catalog/commercialKits';
import { provinceName } from '../../domain/geography/provinces';
import { fmt } from '../../ui/components';

/** Identidad del paquete del vendedor: sus componentes se muestran como contenido, no como piezas intercambiables. */
export function CommercialKitSummary({ offer }: { offer: CommercialKit | null }) {
  if (!offer) return null;
  return (
    <section className="commercial-kit-summary" aria-label="Paquete comercial cerrado">
      <div className="commercial-kit-summary__heading">
        <span>PAQUETE CERRADO DEL VENDEDOR</span>
        <strong>{offer.name}</strong>
      </div>
      <p>{offer.seller}</p>
      <dl>
        <div>
          <dt>Precio total del paquete</dt>
          <dd>{offer.price
            ? `${offer.price.currency} ${fmt(offer.price.amount, Number.isInteger(offer.price.amount) ? 0 : 2)}`
            : 'Precio a consultar'}</dd>
        </div>
        <div>
          <dt>Provincia de la oferta</dt>
          <dd>{offer.provinces.length ? offer.provinces.map(provinceName).join(', ') : 'Sin provincia declarada'}</dd>
        </div>
      </dl>
      <small>Se comprueba el paquete completo. Sus componentes no se sustituyen ni combinan por separado.</small>
      {offer.status === 'sample' && <small>Muestra de catálogo.</small>}
    </section>
  );
}
