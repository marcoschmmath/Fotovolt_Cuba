import { useApp } from '../app/AppContext';
import { ProvinceSelector } from '../ui/ProvinceSelector';
import { Button } from '../ui/components';
import './needs.css';

export function NeedsWizard({ navigate }: { navigate: (path: string) => void }) {
  const { state, patch } = useApp();

  return (
    <div className="needs-page">
      <header className="needs-page__intro">
        <h1>¿En qué provincia necesitas conseguir los equipos?</h1>
        <p>Selecciona la provincia donde comprarás. Así solo compararemos ofertas disponibles en esa zona.</p>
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
          <h2>Ahora vamos a configurar tu casa</h2>
          <p>Los equipos básicos aparecerán seleccionados para empezar. Puedes añadir o quitar cualquiera antes de buscar kits.</p>
        </div>
      ) : (
        <p className="needs-page__province-hint" role="status">Selecciona una provincia para continuar.</p>
      )}

      <div className="needs-page__footer">
        <Button full disabled={!state.province} onClick={() => navigate('/hogar?nuevo=kit')} icon="chevron" trailing>
          Seleccionar equipos
        </Button>
      </div>
    </div>
  );
}
