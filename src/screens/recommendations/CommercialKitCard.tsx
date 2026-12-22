import type { CommercialKit } from '../../domain/catalog/commercialKits';
import { provinceName } from '../../domain/geography/provinces';
import { Button, fmt, fmtW } from '../../ui/components';
import { Icon } from '../../ui/icons';

function power(value: number): string {
  return value >= 1000 ? fmt(value / 1000, 2) + ' kWp' : fmtW(value);
}

/** Tarjeta visualmente separada: muestra el paquete cerrado, no ofrece desmontarlo. */
export function CommercialKitCard({ offer, status, blackoutPassed = false, onSelect }: {
  offer: CommercialKit;
  status: 'verified' | 'partial' | 'incompatible';
  blackoutPassed?: boolean;
  onSelect: () => void;
}) {
  const { kit } = offer;
  return (
    <article className="commercial-kit-card" data-commercial-kit-id={offer.id}>
      <div className="commercial-kit-card__mark" aria-hidden="true">
        <Icon name="layers" size={28} />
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
        <div className="commercial-kit-card__price">
          <span>Precio total del paquete</span>
          <strong>{offer.price
            ? `${offer.price.currency} ${fmt(offer.price.amount, Number.isInteger(offer.price.amount) ? 0 : 2)}`
            : 'Precio a consultar'}</strong>
        </div>
        {offer.provinces.length > 0 && (
          <p className="commercial-kit-card__province">Oferta para {offer.provinces.map(provinceName).join(', ')}</p>
        )}
        <p className="commercial-kit-card__evaluation"><strong>{status === "verified" ? "Simulación superada" : "Simulación superada con datos parciales"}</strong> · equipos seleccionados</p>
        {blackoutPassed && <p className="commercial-kit-card__evaluation commercial-kit-card__evaluation--blackout">✓ Prueba de 24 h sin red superada</p>}
        <dl className="commercial-kit-card__parts">
          {kit.powerStation ? (
            <div>
              <dt><Icon name="power-station" size={14} /> Estación de energía</dt>
              <dd>{kit.powerStation.brand} {kit.powerStation.model} · {fmt(kit.powerStation.battery.nominalKwh, 2)} kWh integrados · {fmtW(kit.powerStation.inverter.ratedW)} AC · 1 unidad</dd>
            </div>
          ) : (
            <>
              <div><dt>Inversor</dt><dd>{kit.inverter.brand} {kit.inverter.ratedW / 1000} kW · 1</dd></div>
              <div><dt>Baterías</dt><dd>{kit.battery.brand} · {kit.batteryCount} × {fmt(kit.battery.nominalKwh, 2)} kWh</dd></div>
            </>
          )}
          <div><dt>Paneles</dt><dd>{kit.panel.brand} · {kit.panelCount} × {power(kit.panel.powerW)}</dd></div>
        </dl>
        <p className="commercial-kit-card__notice">
          <Icon name="lock" size={14} /> La oferta completa fue comprobada como una sola configuración; sus piezas no se combinan con otros kits.
        </p>
        {offer.status === 'sample' && <span className="commercial-kit-card__sample">Muestra de catálogo</span>}
        <Button full onClick={onSelect}>Comprobar paquete completo</Button>
      </div>
    </article>
  );
}
