import { useId } from 'react';
import type { RecommendedKit } from '../../domain/recommender/recommend';
import { Button, fmt, fmtW } from '../../ui/components';
import { Icon } from '../../ui/icons';

interface KitCardProps {
  kit: RecommendedKit;
  title: string;
  description: string;
  excluded?: string[];
  feature?: boolean;
  onSelect: () => void;
}

function inverterCapacity(watts: number): string {
  return watts >= 1000
    ? `${fmt(watts / 1000, watts % 1000 === 0 ? 0 : 2)} kW`
    : fmtW(watts);
}

function solarCapacity(watts: number): string {
  return watts >= 1000
    ? `${fmt(watts / 1000, 2)} kWp`
    : `${fmt(watts, 0)} W`;
}

function shortTierName(title: string): string {
  const normalized = title.toLocaleLowerCase('es');
  if (normalized.includes('imprescindible')) return 'Esencial';
  if (normalized.includes('todo') || normalized.includes('corriente')) return 'Ampliado';
  if (normalized.includes('recomendado') && !normalized.includes('imprescindible')) return 'Recomendado';
  return 'Equilibrado';
}

export function KitCard({ kit, title, feature = false, onSelect }: KitCardProps) {
  const heading = useId();
  const { inverter, battery, batteryCount, panel, panelCount, price } = kit;
  const demo = Boolean(inverter.isDemo || battery.isDemo || panel.isDemo);
  const productName = `Kit ${shortTierName(title)} · ${inverter.brand}`;
  const subtitle = demo
    ? '✓ Kit completo · Configuración de prueba'
    : kit.status === 'verified'
      ? '✓ Kit completo · Datos revisados'
      : 'Configuración orientativa · Revisión pendiente';

  const specs = [
    { key: 'battery', label: 'Batería', value: `${fmt(batteryCount * battery.nominalKwh, 2)} kWh` },
    { key: 'inverter', label: 'Inversor', value: inverterCapacity(inverter.ratedW) },
    { key: 'solar', label: 'Solar', value: solarCapacity(panelCount * panel.powerW) },
  ];

  return (
    <article className={`rec-kit${feature ? ' rec-kit--featured' : ''}`} aria-labelledby={heading}>
      <div className="rec-kit__visual" aria-hidden="true">
        <div className="rec-kit__product-shot">
          <div className="rec-kit__array">
            <span /><span /><span />
          </div>
          <div className="rec-kit__hardware">
            <span className="rec-kit__battery"><i /></span>
            <span className="rec-kit__inverter"><i /><i /><i /></span>
          </div>
        </div>
      </div>

      <div className="rec-kit__main">
        <header className="rec-kit__header">
          <div className="rec-kit__product-title">
            <h3 id={heading}>{productName}</h3>
            {feature && <span className="rec-kit__recommended">Recomendado</span>}
          </div>
          <p className="rec-kit__subtitle">
            {subtitle}
            {demo && <span className="rec-kit__demo-tag">DEMO</span>}
          </p>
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
          {price && <p>{price.currency} {fmt(price.amount, Number.isInteger(price.amount) ? 0 : 2)}</p>}
          <Button variant="primary" onClick={onSelect} aria-describedby={heading} icon="arrow-right" trailing>
            Ver detalles
          </Button>
        </footer>
      </div>
    </article>
  );
}
