import { useId } from 'react';
import type { RecommendedKit } from '../../domain/recommender/recommend';
import { Button, fmt, fmtW } from '../../ui/components';
import { Icon } from '../../ui/icons';

interface KitCardProps {
  kit: RecommendedKit;
  title: string;
  feature?: boolean;
  featureLabel?: string;
  onSelect: () => void;
}

function inverterCapacity(watts: number): string {
  return watts >= 1000
    ? fmt(watts / 1000, watts % 1000 === 0 ? 0 : 2) + ' kW'
    : fmtW(watts);
}

function solarCapacity(watts: number): string {
  return watts >= 1000
    ? fmt(watts / 1000, 2) + ' kWp'
    : fmt(watts, 0) + ' W';
}

function shortTierName(title: string): string {
  const normalized = title.toLocaleLowerCase('es');
  if (normalized.includes('24 horas sin red')) return '24 horas sin red';
  if (normalized.includes('casi toda la casa')) return 'Casi toda la casa';
  if (normalized.includes('cobertura completa') || normalized.includes('todo') || normalized.includes('corriente')) return 'Cobertura completa';
  // Cuando un kit cubre varios niveles, conserva primero la etiqueta del
  // nivel más pequeño elegido; no lo rebautices como «Rutina diaria».
  if (normalized.includes('lo esencial') || normalized.includes('imprescindible')) return 'Lo esencial';
  if (normalized.includes('más comodidad') || normalized.includes('mas comodidad')) return 'Más comodidad';
  if (normalized.includes('rutina diaria') || normalized.includes('normal')) return 'Rutina diaria';
  if (normalized.includes('recomendado')) return 'Recomendado';
  return 'Kit orientativo';
}

/** Una tarjeta de catálogo: modelo, estado, tres datos y acceso a la ficha. */
export function KitCard({ kit, title, feature = false, featureLabel = 'Recomendado', onSelect }: KitCardProps) {
  const heading = useId();
  const { inverter, battery, batteryCount, panel, panelCount, price, powerStation } = kit;
  const demo = Boolean(inverter.isDemo || battery.isDemo || panel.isDemo || powerStation?.isDemo);
  const productName = powerStation
    ? 'Estación de energía ' + powerStation.brand + ' ' + powerStation.model
    : 'Kit ' + inverter.brand + ' ' + inverter.model;
  const subtitle = shortTierName(title) + ' · ' + (
    demo
      ? 'Equipo de prueba'
      : kit.status === 'verified'
        ? 'Datos revisados'
        : 'Configuración orientativa'
  );

  const prices = kit.prices ?? (price ? [{ amount: price.amount, currency: price.currency, components: [], sellers: [] }] : []);
  const priceSourceSummary = (option: typeof prices[number]) => {
    const labels = option.components.map((component) => {
      const label = component.equipmentId === kit.panel.id
        ? 'Paneles'
        : powerStation
          ? 'Estación'
          : component.equipmentId === kit.battery.id
            ? 'Batería'
            : 'Inversor';
      return `${label}: ${component.seller}`;
    });
    return labels.length ? labels.join(' · ') : option.sellers.join(', ');
  };

  const specs = powerStation
    ? [
        { key: 'battery', label: 'Capacidad integrada', value: fmt(battery.nominalKwh, 2) + ' kWh' },
        { key: 'inverter', label: 'Salida AC', value: inverterCapacity(inverter.ratedW) },
        { key: 'solar', label: 'Paneles · ' + panelCount, value: solarCapacity(panelCount * panel.powerW) },
      ]
    : [
        { key: 'battery', label: 'Baterías · ' + batteryCount, value: fmt(batteryCount * battery.nominalKwh, 2) + ' kWh' },
        { key: 'inverter', label: 'Inversores · 1', value: inverterCapacity(inverter.ratedW) },
        { key: 'solar', label: 'Paneles · ' + panelCount, value: solarCapacity(panelCount * panel.powerW) },
      ];

  return (
    <article
      className={'rec-kit' + (feature ? ' rec-kit--featured' : '') + (powerStation ? ' rec-kit--power-station' : '')}
      aria-labelledby={heading}
      data-kit-type={powerStation ? 'power-station' : 'solar-kit'}
      data-kit-key={[panel.id, panelCount, battery.id, batteryCount, inverter.id, powerStation?.id ?? ''].join('|')}
      data-model-key={[panel.id, battery.id, inverter.id, powerStation?.id ?? ''].join('|')}
    >
      <div className={'rec-kit__visual' + (powerStation ? ' rec-kit__visual--station' : '')} aria-hidden="true">
        {powerStation ? (
          <>
            <Icon name="power-station" size={39} className="rec-kit__visual-power-station" data-icon="power-station" />
            <div className="rec-kit__visual-parts">
              <Icon name="solar-panel" size={19} data-icon="solar-panel" />
            </div>
          </>
        ) : (
          <>
            <Icon name="solar-panel" size={36} className="rec-kit__visual-panel" />
            <div className="rec-kit__visual-parts">
              <Icon name="battery" size={25} /><Icon name="inverter" size={25} />
            </div>
          </>
        )}
      </div>

      <div className="rec-kit__main">
        <header className="rec-kit__header">
          <div className="rec-kit__product-title">
            <h3 id={heading}>{productName}</h3>
            {feature && <span className="rec-kit__recommended">{featureLabel}</span>}
          </div>
          <p className="rec-kit__subtitle" title={subtitle}>{subtitle}</p>
        </header>

        <dl className="rec-kit__specs">
          {specs.map(({ key, label, value }) => (
            <div className="rec-kit__spec" key={key}>
              <dt>{label}</dt>
              <dd><strong>{value}</strong></dd>
            </div>
          ))}
        </dl>

        <footer className="rec-kit__footer">
          {prices.length > 0 && (
            <div className="rec-kit__price">
              {prices.map((option) => (
                <div key={option.currency}>
                  <p>{option.currency} {fmt(option.amount, Number.isInteger(option.amount) ? 0 : 2)}</p>
                  <small>{priceSourceSummary(option)}</small>
                </div>
              ))}
            </div>
          )}
          <Button
            variant="primary"
            onClick={onSelect}
            aria-label={'Ver detalles de ' + productName}
            aria-describedby={heading}
            icon="chevron"
            trailing
          >
            Ver detalles
          </Button>
        </footer>
      </div>
    </article>
  );
}
