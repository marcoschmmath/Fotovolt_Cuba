import { Icon, type IconName } from './icons';

const CHAIN: IconName[] = ['sun', 'battery', 'inverter', 'house'];

/** Acceso a «Aprender»: una sola tarjeta compacta, sin competir con las acciones principales. */
export function LearnPromo({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" className={`learn-promo ${className}`} onClick={onClick}>
      <span className="learn-promo__chain" aria-hidden="true">
        {CHAIN.map((name, index) => (
          <span key={name}><Icon name={name} size={18} />{index < CHAIN.length - 1 && <i />}</span>
        ))}
      </span>
      <span className="learn-promo__text">
        <strong>Aprende lo básico</strong>
        <small>Vatios, kWh, baterías e inversores, con ejemplos de casa</small>
      </span>
      <Icon name="chevron" size={18} />
    </button>
  );
}
