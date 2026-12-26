import { useApp } from '../app/AppContext';
import { ProvinceSelector } from '../ui/ProvinceSelector';
import { Button } from '../ui/components';
import './needs.css';

export function NeedsWizard({ navigate }: { navigate: (path: string) => void }) {
  const { state, patch } = useApp();

  return (
    <div className="needs-page">
      <header className="needs-page__intro">
        <h1>¿En qué provincia vas a comprar?</h1>
        <p>Solo compararemos ofertas de esa zona.</p>
      </header>

      <section className="needs-page__province" aria-label="Provincia de compra">
        <ProvinceSelector
          id="needs-province"
          value={state.province}
          onChange={(province) => patch({ province })}
          label="Provincia o territorio"
        />
      </section>

      {state.province ? (
        <div className="needs-page__title">
          <h2>¿Qué quieres mantener encendido?</h2>
          <p>Los básicos ya vienen marcados. Añade o quita los que quieras.</p>
        </div>
      ) : (
        <p className="needs-page__province-hint" role="status">Selecciona una provincia para continuar.</p>
      )}

      <div className="needs-page__footer">
        <Button full disabled={!state.province} onClick={() => navigate('/hogar?nuevo=kit')} icon="chevron" trailing>
          Elegir qué mantener encendido
        </Button>
      </div>
    </div>
  );
}
