import type { CommercialKit } from '../../domain/catalog/commercialKits';
import { fmt, fmtW } from '../../ui/components';
import { Icon } from '../../ui/icons';

function power(value: number): string {
  return value >= 1000 ? fmt(value / 1000, 2) + ' kWp' : fmtW(value);
}

/** Tarjeta visualmente separada: muestra el paquete cerrado, no ofrece desmontarlo. */
export function CommercialKitCard({ offer }: { offer: CommercialKit }) {
  const { kit } = offer;
  return (
    <article className="commercial-kit-card" data-commercial-kit-id={offer.id}>
      <div className="commercial-kit-card__mark" aria-hidden="true">
        <Icon name="package" size={28} />
      </div>
      <div className="commercial-kit-card__body">
        <div className="commercial-kit-card__heading">
          <div>
            <span className="commercial-kit-card__eyebrow">KIT COMPLETO DEL VENDEDOR</span>
            <h3>{offer.name}</h3>
          </div>
          <span className="commercial-kit-card__tag">Paquete cerrado</span>
        </div>
        <p className="commercial-kit-card__seller">{offer.seller}</p>
        <p className="commercial-kit-card__description">{offer.description}</p>
        <dl className="commercial-kit-card__parts">
          <div><dt>Inversor</dt><dd>{kit.inverter.brand} {kit.inverter.ratedW / 1000} kW · 1</dd></div>
          <div><dt>Baterías</dt><dd>{kit.battery.brand} · {kit.batteryCount} × {fmt(kit.battery.nominalKwh, 2)} kWh</dd></div>
          <div><dt>Paneles</dt><dd>{kit.panel.brand} · {kit.panelCount} × {power(kit.panel.powerW)}</dd></div>
        </dl>
        <p className="commercial-kit-card__notice">
          <Icon name="lock" size={14} /> Se recomienda y gestiona como un conjunto; sus piezas no se combinan con otros kits.
        </p>
        <span className="commercial-kit-card__sample">Ejemplo de catálogo · No es una oferta vigente</span>
      </div>
    </article>
  );
}
