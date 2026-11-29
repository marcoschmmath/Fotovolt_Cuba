import { Button } from './components';
import { Icon } from './icons';

/** Acceso destacado al recomendador de kits. */
export function KitPromo({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <section className="kit-promo" aria-label="Kits recomendados">
      <div className="kit-promo__head">
        <span className="kit-promo__icon" aria-hidden="true"><Icon name="spark" size={22} /></span>
        <div>
          <h2>¿No sabes qué comprar?</h2>
          <p>Con el consumo de tu casa te proponemos paneles, batería e inversor.</p>
        </div>
      </div>
      <Button full icon="chevron" trailing onClick={onClick} disabled={disabled}>Recomiéndame un kit</Button>
    </section>
  );
}
